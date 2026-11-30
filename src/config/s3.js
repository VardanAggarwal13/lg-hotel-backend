import { S3Client } from '@aws-sdk/client-s3';
import { env } from './env.js';

// Credentials resolve from the default provider chain (IAM role on AWS, or
// AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY locally).
export const s3 = new S3Client({
  region: env.AWS_REGION,
  maxAttempts: 3,
  // fail fast: a hung storage call must not hold a request open
  requestHandler: { connectionTimeout: 3000, requestTimeout: 20000 },
});
