// One-time: create this module's own bucket.   npm run s3:create
//  - creates S3_BUCKET in AWS_REGION (skips if you already own it)
//  - turns ON "Block all public access" (files are served through CloudFront, never public S3)
//  - enables default encryption (SSE-S3)
// Then run `npm run s3:setup` for the browser-upload CORS + multipart cleanup rule.
import {
  S3Client, CreateBucketCommand, HeadBucketCommand,
  PutPublicAccessBlockCommand, PutBucketEncryptionCommand,
} from '@aws-sdk/client-s3';

const { S3_BUCKET, AWS_REGION } = process.env;
if (!S3_BUCKET || !AWS_REGION) { console.error('Set S3_BUCKET and AWS_REGION in .env'); process.exit(1); }
if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(S3_BUCKET)) {
  console.error('S3_BUCKET must be 3-63 chars: lowercase letters, numbers, dots, hyphens'); process.exit(1);
}

const s3 = new S3Client({ region: AWS_REGION });

let exists = false;
try { await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET })); exists = true; } catch (e) {
  if (e.$metadata?.httpStatusCode === 403) { console.error(`"${S3_BUCKET}" exists but belongs to another account. Pick a different name.`); process.exit(1); }
}

if (exists) {
  console.log(`Bucket "${S3_BUCKET}" already exists in your account - keeping it.`);
} else {
  await s3.send(new CreateBucketCommand({
    Bucket: S3_BUCKET,
    // us-east-1 must NOT send a LocationConstraint
    ...(AWS_REGION === 'us-east-1' ? {} : { CreateBucketConfiguration: { LocationConstraint: AWS_REGION } }),
  }));
  console.log(`Created bucket "${S3_BUCKET}" in ${AWS_REGION}`);
}

await s3.send(new PutPublicAccessBlockCommand({
  Bucket: S3_BUCKET,
  PublicAccessBlockConfiguration: {
    BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true,
  },
}));
await s3.send(new PutBucketEncryptionCommand({
  Bucket: S3_BUCKET,
  ServerSideEncryptionConfiguration: { Rules: [{ ApplyServerSideEncryptionByDefault: { SSEAlgorithm: 'AES256' } }] },
}));
console.log('Public access blocked + encryption on. Next: npm run s3:setup');
