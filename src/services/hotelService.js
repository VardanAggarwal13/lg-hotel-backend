import { DeleteObjectsCommand } from '@aws-sdk/client-s3';
import { HotelManagement } from '../models/HotelManagement.js';
import { s3 } from '../config/s3.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { badRequest, conflict } from '../utils/errors.js';
import { toKey, toUrl, isOwnKey } from '../utils/mediaKeys.js';
import { headObject } from './uploadService.js';

// Sections whose items carry a media_path (reels + the three image sections).
const MEDIA_SECTIONS = ['reels', 'experiences_activities', 'dining_options', 'banquets_conferences'];

const collectKeys = (hm, code) => {
  const keys = new Set();
  MEDIA_SECTIONS.forEach((s) => (hm?.[s] || []).forEach((r) => isOwnKey(r.media_path, code) && keys.add(r.media_path)));
  (hm?.sub_pois || []).forEach((p) => (p.photo_list || []).forEach((ph) => isOwnKey(ph.url, code) && keys.add(ph.url)));
  return keys;
};

const withUrl = (list) => (list || []).map((x) => ({ ...x, url: toUrl(x.media_path) }));

/**
 * Add CDN URLs for the UI (stored data keeps bare keys only). The keys come
 * back in the same order as the Hotel Management page sections, and old
 * documents saved before a section existed get its empty default.
 */
function present(doc) {
  const hm = doc.hotel_management || {};
  // Key order mirrors the save payload: hotel_code, hotel_name, city_code, city_name, status, hotel_management, …
  // Records saved before "status" existed were all final saves, so they read as completed.
  const { hotel_code, hotel_name, city_code, city_name, status, hotel_management: _hm, ...rest } = doc;
  return {
    hotel_code, hotel_name, city_code, city_name,
    status: status ?? 'completed',
    hotel_management: {
      lg_insights: hm.lg_insights ?? '',
      reels: withUrl(hm.reels),
      experiences_activities: withUrl(hm.experiences_activities),
      dining_options: withUrl(hm.dining_options),
      dining_insights: hm.dining_insights ?? '',
      kitchen_hours: { opening: hm.kitchen_hours?.opening ?? '', closing: hm.kitchen_hours?.closing ?? '' },
      in_room_menu_intelligence: hm.in_room_menu_intelligence ?? '',
      banquets_conferences: withUrl(hm.banquets_conferences).map((b) => ({ ...b, features: b.features ?? [] })),
      overall_safety: hm.overall_safety ?? null,
      safety_insights: hm.safety_insights ?? '',
      vibe_noise_intelligence: hm.vibe_noise_intelligence ?? null,
      sub_pois: (hm.sub_pois || []).map((p) => ({
        ...p,
        photo_list: (p.photo_list || []).map((ph) => ({ ...ph, url: toUrl(ph.url) })),
      })),
    },
    ...rest,
  };
}

export async function getByHotelCode(hotelCode) {
  const doc = await HotelManagement.findOne({ hotel_code: hotelCode }).select('-_id').lean();
  return doc ? present(doc) : null;
}

export async function save(hotelCode, payload, user) {
  if (payload.hotel_code !== hotelCode) throw badRequest('hotel_code in body does not match URL');
  const hm = payload.hotel_management;

  // Normalise media references to bare keys and enforce hotel ownership.
  hm.reels = hm.reels.map((r, i) => ({
    ...r, media_path: toKey(r.media_path), position: i + 1, is_uploaded: true, type: 'video', subtype: 'reel',
  }));
  for (const s of ['experiences_activities', 'dining_options', 'banquets_conferences']) {
    hm[s] = hm[s].map((x, i) => ({ ...x, media_path: toKey(x.media_path), position: i + 1 }));
  }
  hm.sub_pois = hm.sub_pois.map((p, i) => ({
    ...p, order: i + 1, photo_list: p.photo_list.map((ph) => ({ ...ph, url: toKey(ph.url) })),
  }));
  for (const s of MEDIA_SECTIONS) {
    for (const r of hm[s]) {
      if (!isOwnKey(r.media_path, hotelCode)) throw badRequest(`Invalid ${s} media_path: ${r.media_path}`);
    }
  }
  for (const p of hm.sub_pois) {
    for (const ph of p.photo_list) {
      if (!/^https?:\/\//i.test(ph.url) && !isOwnKey(ph.url, hotelCode)) throw badRequest(`Invalid photo url: ${ph.url}`);
    }
  }

  const previous = await HotelManagement.findOne({ hotel_code: hotelCode })
    .select('hotel_management').lean();
  const oldKeys = collectKeys(previous?.hotel_management, hotelCode);
  const newKeys = collectKeys(hm, hotelCode);

  // Only newly-referenced keys need an existence check (one cheap HEAD each).
  const fresh = [...newKeys].filter((k) => !oldKeys.has(k));
  const missing = [];
  for (let i = 0; i < fresh.length; i += 10) {
    const res = await Promise.all(fresh.slice(i, i + 10).map(async (k) => ((await headObject(k)) ? null : k)));
    missing.push(...res.filter(Boolean));
  }
  if (missing.length) throw badRequest('Some media files were not found in storage', { missing });

  const userId = String(user?.sub ?? user?.id ?? user?.user_id ?? user?.username ?? 'unknown');
  // When the page sends the version it loaded, only save if nobody saved in between.
  const guard = Number.isInteger(payload.base_version) ? { version: payload.base_version } : {};
  const stale = () => conflict('Someone else saved changes to this hotel while you were editing. Reload the page to see their changes, then apply yours again.');
  let doc;
  try {
    doc = await HotelManagement.findOneAndUpdate(
    { hotel_code: hotelCode, ...guard },
    {
      $set: { hotel_name: payload.hotel_name, city_code: payload.city_code, city_name: payload.city_name, status: payload.status, hotel_management: hm, updated_by: userId },
      $setOnInsert: { hotel_code: hotelCode, created_by: userId },
      $inc: { version: 1 },
    },
    // Only a first save (no version, or 0) may create the record. A page that loaded version N > 0
    // is editing something that existed; if it is gone or changed, that is a conflict, not a re-create.
    { upsert: !(payload.base_version > 0), new: true, runValidators: true, setDefaultsOnInsert: true, projection: { _id: 0 } },
  ).lean();
    if (!doc) throw stale();
  } catch (e) {
    if (e.code === 11000) throw stale(); // guard didn't match an existing record, or two first-saves raced
    throw e;
  }

  // Fire-and-forget cleanup of media no longer referenced (saves storage cost).
  const orphans = [...oldKeys].filter((k) => !newKeys.has(k));
  if (orphans.length) deleteKeys(orphans).catch((err) => logger.error({ err, orphans }, 'orphan cleanup failed'));

  return present(doc);
}

export async function remove(hotelCode) {
  const doc = await HotelManagement.findOneAndDelete({ hotel_code: hotelCode }).lean();
  if (!doc) return false;
  const keys = [...collectKeys(doc.hotel_management, hotelCode)];
  if (keys.length) deleteKeys(keys).catch((err) => logger.error({ err, keys }, 'media cleanup failed'));
  return true;
}

async function deleteKeys(keys) {
  for (let i = 0; i < keys.length; i += 1000) {
    await s3.send(new DeleteObjectsCommand({
      Bucket: env.S3_BUCKET,
      Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
    }));
  }
}
