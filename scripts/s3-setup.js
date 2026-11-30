// One-time bucket setup:  npm run s3:setup
//  1. CORS so the browser can PUT parts directly and READ the ETag header
//     (without ExposeHeaders: ETag, multipart completion is impossible).
//  2. Lifecycle rule that aborts abandoned multipart uploads after 1 day,
//     so half-uploaded reels never keep billing for storage.
import { S3Client, PutBucketCorsCommand, PutBucketLifecycleConfigurationCommand } from '@aws-sdk/client-s3';

const { S3_BUCKET, AWS_REGION, CORS_ORIGINS = '' } = process.env;
if (!S3_BUCKET || !AWS_REGION) { console.error('Set S3_BUCKET and AWS_REGION'); process.exit(1); }
const origins = CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean);
if (!origins.length) { console.error('Set CORS_ORIGINS (admin site origins)'); process.exit(1); }

const s3 = new S3Client({ region: AWS_REGION });

await s3.send(new PutBucketCorsCommand({
  Bucket: S3_BUCKET,
  CORSConfiguration: {
    CORSRules: [{
      AllowedOrigins: origins,
      AllowedMethods: ['PUT', 'GET', 'HEAD'],
      AllowedHeaders: ['*'],
      ExposeHeaders: ['ETag'],
      MaxAgeSeconds: 3600,
    }],
  },
}));

await s3.send(new PutBucketLifecycleConfigurationCommand({
  Bucket: S3_BUCKET,
  LifecycleConfiguration: {
    Rules: [{
      ID: 'abort-incomplete-multipart',
      Status: 'Enabled',
      Filter: { Prefix: 'hotels/' },
      AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
    }],
  },
}));
console.log('CORS + lifecycle applied to', S3_BUCKET);
