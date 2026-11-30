// One-time: put a private CloudFront CDN in front of S3_BUCKET.   npm run cf:create
// Safe to re-run: it reuses what it already created (found by the tag in COMMENT).
//
// Cost / efficiency choices:
//  - PriceClass_200 (NA, EU, Asia incl. India, ME, Africa) - cheaper than "all edges"
//  - cache policy: 30-day TTL, no query strings / cookies / headers in the cache key
//    (best hit ratio => fewest S3 reads); files have unique names so they never go stale
//  - GET/HEAD only, HTTPS only, HTTP/2 + HTTP/3, compression on, no access logs, no Origin Shield
//  - Origin Access Control: bucket stays private, only this distribution can read it
import {
  CloudFrontClient, CreateDistributionCommand, ListDistributionsCommand,
  CreateOriginAccessControlCommand, ListOriginAccessControlsCommand,
  CreateCachePolicyCommand, ListCachePoliciesCommand,
} from '@aws-sdk/client-cloudfront';
import { S3Client, PutBucketPolicyCommand } from '@aws-sdk/client-s3';

const { S3_BUCKET, AWS_REGION } = process.env;
if (!S3_BUCKET || !AWS_REGION) { console.error('Set S3_BUCKET and AWS_REGION in .env'); process.exit(1); }

const COMMENT = `hotel-management media (${S3_BUCKET})`;
const NAME = `hotel-mgmt-${S3_BUCKET}`.slice(0, 64);
const DAY = 86400;
const cf = new CloudFrontClient({ region: 'us-east-1' }); // CloudFront is global
const s3 = new S3Client({ region: AWS_REGION });
const originDomain = `${S3_BUCKET}.s3.${AWS_REGION}.amazonaws.com`;

// ---- Origin Access Control ----
let oac = (await cf.send(new ListOriginAccessControlsCommand({}))).OriginAccessControlList?.Items?.find((o) => o.Name === NAME);
if (!oac) {
  oac = (await cf.send(new CreateOriginAccessControlCommand({ OriginAccessControlConfig: {
    Name: NAME, Description: COMMENT, SigningProtocol: 'sigv4', SigningBehavior: 'always', OriginAccessControlOriginType: 's3',
  } }))).OriginAccessControl;
  console.log('Created origin access control');
}

// ---- Cache policy ----
let policy = (await cf.send(new ListCachePoliciesCommand({ Type: 'custom' }))).CachePolicyList?.Items?.map((i) => i.CachePolicy).find((p) => p.CachePolicyConfig.Name === NAME);
if (!policy) {
  policy = (await cf.send(new CreateCachePolicyCommand({ CachePolicyConfig: {
    Name: NAME, Comment: COMMENT, MinTTL: 1, DefaultTTL: 30 * DAY, MaxTTL: 30 * DAY,
    ParametersInCacheKeyAndForwardedToOrigin: {
      EnableAcceptEncodingGzip: true, EnableAcceptEncodingBrotli: true,
      HeadersConfig: { HeaderBehavior: 'none' }, CookiesConfig: { CookieBehavior: 'none' }, QueryStringsConfig: { QueryStringBehavior: 'none' },
    },
  } }))).CachePolicy;
  console.log('Created cache policy (30-day TTL)');
}

// ---- Distribution ----
let dist = (await cf.send(new ListDistributionsCommand({}))).DistributionList?.Items?.find((d) => d.Comment === COMMENT);
if (!dist) {
  dist = (await cf.send(new CreateDistributionCommand({ DistributionConfig: {
    CallerReference: `${NAME}-${Date.now()}`,
    Comment: COMMENT, Enabled: true, PriceClass: 'PriceClass_200', HttpVersion: 'http2and3', IsIPV6Enabled: true,
    Origins: { Quantity: 1, Items: [{
      Id: 's3-media', DomainName: originDomain, OriginAccessControlId: oac.Id,
      S3OriginConfig: { OriginAccessIdentity: '' },
    }] },
    DefaultCacheBehavior: {
      TargetOriginId: 's3-media', ViewerProtocolPolicy: 'redirect-to-https', Compress: true, CachePolicyId: policy.Id,
      AllowedMethods: { Quantity: 2, Items: ['GET', 'HEAD'], CachedMethods: { Quantity: 2, Items: ['GET', 'HEAD'] } },
    },
  } }))).Distribution;
  console.log('Created distribution');
} else console.log('Distribution already exists - reusing');

// ---- Bucket policy: only this distribution may read ----
const accountId = dist.ARN.split(':')[4];
const arn = `arn:aws:cloudfront::${accountId}:distribution/${dist.Id}`;
await s3.send(new PutBucketPolicyCommand({ Bucket: S3_BUCKET, Policy: JSON.stringify({
  Version: '2012-10-17',
  Statement: [{
    Sid: 'AllowCloudFrontRead', Effect: 'Allow', Principal: { Service: 'cloudfront.amazonaws.com' },
    Action: 's3:GetObject', Resource: `arn:aws:s3:::${S3_BUCKET}/*`,
    Condition: { StringEquals: { 'AWS:SourceArn': arn } },
  }],
}) }));
console.log('Bucket policy applied (CloudFront-only read)');
console.log(`\nCLOUDFRONT_BASE_URL=https://${dist.DomainName}`);
console.log(`Distribution ${dist.Id} status: ${dist.Status} (takes ~5-10 min to finish deploying)`);
