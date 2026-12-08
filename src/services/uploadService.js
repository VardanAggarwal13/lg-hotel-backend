import { randomUUID } from 'node:crypto';
import {
  CreateMultipartUploadCommand, UploadPartCommand, CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand, ListPartsCommand, HeadObjectCommand, PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3 } from '../config/s3.js';
import { env } from '../config/env.js';
import { badRequest } from '../utils/errors.js';
import { hotelPrefix, toUrl } from '../utils/mediaKeys.js';

const MB = 1024 * 1024;
const SINGLE_PUT_MAX = 64 * MB; // <= this: one presigned PUT (fewest requests = cheapest)
const MIN_PART = 16 * MB; // larger parts => fewer billed requests
const MAX_PARTS = 9000; // S3 hard limit is 10,000
const CACHE = 'public, max-age=2592000, immutable'; // 30 days; keys are uuid => never overwritten

// Reels: ANY video/* type is accepted (mp4, mov, webm, mkv, avi, 3gp, ...).
// Whether a given file PLAYS depends on its codec and the player, not on this upload step.
const VIDEO_EXT = {
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm', 'video/x-m4v': 'm4v',
  'video/x-matroska': 'mkv', 'video/x-msvideo': 'avi', 'video/avi': 'avi', 'video/x-ms-wmv': 'wmv', 'video/x-flv': 'flv',
  'video/3gpp': '3gp', 'video/3gpp2': '3g2', 'video/mpeg': 'mpg', 'video/ogg': 'ogv', 'video/mp2t': 'ts',
};

// Images: ANY image/* type is accepted (jpg, png, webp, avif, gif, heic, svg, ...).
// Common types get their usual extension; others use their subtype as the extension.
const IMAGE_EXT = {
  'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/pjpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'image/avif': 'avif', 'image/gif': 'gif', 'image/heic': 'heic', 'image/heif': 'heif',
  'image/bmp': 'bmp', 'image/tiff': 'tiff', 'image/svg+xml': 'svg', 'image/x-icon': 'ico', 'image/vnd.microsoft.icon': 'ico',
};
/** Returns { type, ext } for any `<family>/*` content type (family: image | video), else null. */
function mediaInfo(family, contentType, known) {
  const type = String(contentType || '').toLowerCase().split(';')[0].trim();
  if (!new RegExp(`^${family}/[a-z0-9][a-z0-9.+-]*$`).test(type)) return null;
  const ext = known[type] || type.slice(family.length + 1).replace(/^x-/, '').replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin';
  return { type, ext };
}
function resolveType(kind, contentType) {
  return kind === 'reel'
    ? mediaInfo('video', contentType, VIDEO_EXT)
    : mediaInfo('image', contentType, IMAGE_EXT);
}
const FOLDER = { reel: 'reels', photo: 'sub-pois', experience: 'experiences', dining: 'dining', banquet: 'banquets' };

export function assertOwnKey(key, hotelCode) {
  if (!key.startsWith(hotelPrefix(hotelCode)) || key.includes('..')) throw badRequest('Key does not belong to this hotel');
}

export async function initUpload(hotelCode, { kind, contentType: requestedType, size }) {
  const resolved = resolveType(kind, requestedType);
  if (!resolved) {
    throw badRequest(kind === 'reel'
      ? `Only video files can be uploaded as reels (got "${requestedType}")`
      : `Only image files can be uploaded here (got "${requestedType}")`);
  }
  const { type: contentType, ext } = resolved;

  const key = `${hotelPrefix(hotelCode)}${FOLDER[kind]}/${randomUUID()}.${ext}`;
  const common = { bucket: env.S3_BUCKET, contentType, url: toUrl(key) };

  if (size <= SINGLE_PUT_MAX) {
    const uploadUrl = await getSignedUrl(
      s3,
      new PutObjectCommand({ Bucket: env.S3_BUCKET, Key: key, ContentType: contentType, CacheControl: CACHE }),
      { expiresIn: env.PRESIGN_TTL },
    );
    return { mode: 'single', key, uploadUrl, headers: { 'Content-Type': contentType, 'Cache-Control': CACHE }, ...common };
  }

  // No upper size limit: multipart supports up to 5 TiB per object.
  const partSize = Math.max(MIN_PART, Math.ceil(size / MAX_PARTS / MB) * MB);
  const { UploadId } = await s3.send(new CreateMultipartUploadCommand({
    Bucket: env.S3_BUCKET, Key: key, ContentType: contentType, CacheControl: CACHE,
  }));
  return { mode: 'multipart', key, uploadId: UploadId, partSize, totalParts: Math.ceil(size / partSize), ...common };
}

export async function presignParts({ key, uploadId, partNumbers }) {
  const urls = await Promise.all([...new Set(partNumbers)].map(async (n) => ({
    partNumber: n,
    url: await getSignedUrl(
      s3,
      new UploadPartCommand({ Bucket: env.S3_BUCKET, Key: key, UploadId: uploadId, PartNumber: n }),
      { expiresIn: env.PRESIGN_TTL },
    ),
  })));
  return { urls };
}

/** Parts already stored — lets the browser resume an interrupted huge upload. */
export async function listUploadedParts({ key, uploadId }) {
  const parts = [];
  let marker;
  do {
    const r = await s3.send(new ListPartsCommand({ Bucket: env.S3_BUCKET, Key: key, UploadId: uploadId, PartNumberMarker: marker, MaxParts: 1000 }));
    (r.Parts || []).forEach((p) => parts.push({ PartNumber: p.PartNumber, ETag: p.ETag, Size: p.Size }));
    marker = r.IsTruncated ? r.NextPartNumberMarker : undefined;
  } while (marker);
  return { parts };
}

export async function completeUpload({ key, uploadId, parts }) {
  if (uploadId) {
    if (!parts?.length) throw badRequest('parts are required for multipart completion');
    const sorted = [...parts].sort((a, b) => a.PartNumber - b.PartNumber);
    await s3.send(new CompleteMultipartUploadCommand({
      Bucket: env.S3_BUCKET, Key: key, UploadId: uploadId, MultipartUpload: { Parts: sorted },
    }));
  }
  const head = await headObject(key);
  if (!head) throw badRequest('Uploaded object not found in storage');
  return { key, media_path: key, url: toUrl(key), size: head.ContentLength, contentType: head.ContentType };
}

export async function abortUpload({ key, uploadId }) {
  await s3.send(new AbortMultipartUploadCommand({ Bucket: env.S3_BUCKET, Key: key, UploadId: uploadId }));
}

export async function headObject(key) {
  try {
    return await s3.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key: key }));
  } catch (e) {
    if (e.$metadata?.httpStatusCode === 404 || e.name === 'NotFound') return null;
    throw e;
  }
}
