import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4100),
  CORS_ORIGINS: z.string().min(1, 'list the allowed site origins'),
  MONGO_URL: z.string().min(1),
  MONGO_DB: z.string().default('hotel_management'),
  AWS_REGION: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  // Every media URL returned by the API is built from this, so it must be a real http(s) URL.
  CLOUDFRONT_BASE_URL: z.string().url('must be a full URL like https://dxxxx.cloudfront.net'),
  PRESIGN_TTL: z.coerce.number().min(60).max(43200).default(3600),
  // Tycho API endpoints that answer 200 for a valid login token and 401 otherwise.
  // Writes are allowed when ANY of them accepts the token (production + staging share this backend).
  AUTH_PROFILE_URLS: z.string().default('https://api.movodream.com/api/v1/admin/profile,https://api-stage.movodream.com/api/v1/admin/profile'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:\n', parsed.error.issues.map((i) => ` - ${i.path.join('.') || 'env'}: ${i.message}`).join('\n'));
  process.exit(1);
}
const e = parsed.data;

export const env = {
  ...e,
  isProd: e.NODE_ENV === 'production',
  corsOrigins: e.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  cdnBase: e.CLOUDFRONT_BASE_URL.trim().replace(/\/+$/, ''),
  authProfileUrls: e.AUTH_PROFILE_URLS.split(',').map((s) => s.trim()).filter(Boolean),
};
