import { z } from 'zod';
import { HOTEL_CODE_RE } from '../utils/mediaKeys.js';

export const codeParam = z.object({ hotelCode: z.string().regex(HOTEL_CODE_RE, 'Invalid hotel code') });

const str = (max) => z.string().max(max).default('');
// Free long-text notes have no character limit (the request body size limit still applies).
const longText = z.string().default('');

const reel = z.object({
  uid: z.string().min(1).max(100),
  type: z.string().default('video'),
  subtype: z.string().default('reel'),
  media_path: z.string().min(1, 'Reel is not uploaded yet'),
  position: z.coerce.number().int().min(1).optional(),
  title: str(200),
  description: str(2000),
  is_uploaded: z.boolean().optional(),
}).strip();

const imageBase = {
  uid: z.string().min(1).max(100),
  position: z.coerce.number().int().min(1).optional(),
  name: str(120),
  media_path: z.string().min(1, 'Image is not uploaded yet'),
};
const experience = z.object({ ...imageBase }).strip();
const diningOption = z.object({ ...imageBase, dining_type: str(60) }).strip();
// Extra highlights shown under a banquet (e.g. 'Capacity up to 50', 'High-Speed WiFi'): an icon key + a short text.
// icon 'other' lets the admin type their own heading (title) next to the value (label).
const banquetFeature = z.object({ icon: str(40), title: z.string().trim().max(60).default(''), label: z.string().trim().max(100).default('') })
  .strip()
  .refine((f) => f.title || f.label, { message: 'Feature needs a heading or a value' });
const banquet = z.object({ ...imageBase, banquet_type: str(60), features: z.array(banquetFeature).max(20).default([]) }).strip();

// Kitchen opening / closing time as 24h "HH:MM" (either may be left empty).
const clock = z.string().regex(/^$|^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 07:30').default('');
const kitchenHours = z.object({ opening: clock, closing: clock }).strip().default({ opening: '', closing: '' });

const photo = z.object({
  url: z.string().min(1, 'Photo is not uploaded yet'),
  caption: str(300),
  description: str(2000),
}).strip();

const subPoi = z.object({
  id: z.coerce.string().min(1).max(100),
  mainPOI: str(300),
  subPoiName: str(200),
  description: str(2000),
  photo_list: z.array(photo).max(200).default([]),
  poiName: str(300),
  order: z.coerce.number().int().optional(),
}).strip();

export const savePayload = z.object({
  hotel_code: z.string().regex(HOTEL_CODE_RE),
  hotel_name: str(300),
  city_code: str(50),
  city_name: str(200),
  // draft = saved part-way (page stays open); completed = final save. Omitted = completed (older callers).
  status: z.enum(['draft', 'completed']).default('completed'),
  // version of the record this edit started from (0 = nothing saved yet); detects overlapping edits
  base_version: z.number().int().min(0).optional(),
  hotel_management: z.object({
    // Same order as the Hotel Management page.
    lg_insights: longText,
    reels: z.array(reel).max(100).default([]),
    experiences_activities: z.array(experience).max(500).default([]),
    dining_options: z.array(diningOption).max(500).default([]),
    dining_insights: longText,
    kitchen_hours: kitchenHours,
    in_room_menu_intelligence: longText,
    banquets_conferences: z.array(banquet).max(500).default([]),
    overall_safety: z.number().min(0, 'Overall safety cannot be negative').nullable().default(null),
    safety_insights: longText,
    vibe_noise_intelligence: z.number().min(1, 'Vibe & Noise Intelligence must be between 1 and 10').max(10, 'Vibe & Noise Intelligence must be between 1 and 10').nullable().default(null),
    sub_pois: z.array(subPoi).max(200).default([]),
  }),
}).strip();
