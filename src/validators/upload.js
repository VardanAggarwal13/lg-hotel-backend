import { z } from 'zod';

export const initUpload = z.object({
  kind: z.enum(['reel', 'photo', 'experience', 'dining', 'banquet']),
  fileName: z.string().max(255).default(''),
  contentType: z.string().min(1),
  size: z.number().int().positive(), // no upper bound for reels (S3 limit: 5 TiB)
});
export const partsUpload = z.object({
  key: z.string().min(1), uploadId: z.string().min(1),
  partNumbers: z.array(z.number().int().min(1).max(10000)).min(1).max(200),
});
export const completeUpload = z.object({
  key: z.string().min(1),
  uploadId: z.string().min(1).optional(), // omitted for single-PUT uploads
  parts: z.array(z.object({ PartNumber: z.number().int().min(1).max(10000), ETag: z.string().min(1) })).max(10000).optional(),
});
export const abortUpload = z.object({ key: z.string().min(1), uploadId: z.string().min(1) });
export const listPartsQuery = z.object({ key: z.string().min(1), uploadId: z.string().min(1) });
