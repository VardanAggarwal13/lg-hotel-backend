import test from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  CORS_ORIGINS: 'https://localguru.movodream.com', MONGO_URL: 'mongodb://x', AWS_REGION: 'ap-south-1',
  S3_BUCKET: 'b', CLOUDFRONT_BASE_URL: 'https://cdn.example.com',
  AUTH_PROFILE_URLS: 'https://api.example.com/p,https://stage.example.com/p',
});
const { requireToken, _clearTokenCache } = await import('../src/middleware/requireToken.js');

const jwt = (claims) => ['h', Buffer.from(JSON.stringify(claims)).toString('base64url'), 's'].join('.');
const good = jwt({ sub: 'u1', role: 'Admin', exp: Math.floor(Date.now() / 1000) + 3600 });
const run = async (header) => {
  const req = { headers: header ? { authorization: header } : {} };
  let err; await requireToken(req, {}, (e) => { err = e; });
  return { err, req };
};
const mockFetch = (statuses) => { globalThis.fetch = async (url) => { const s = statuses[new URL(url).host]; if (s === 'throw') throw new Error('down'); return { status: s }; }; };

test('no token -> 401', async () => { _clearTokenCache(); assert.equal((await run()).err.status, 401); });
test('not a JWT -> 401', async () => { assert.equal((await run('Bearer hello')).err.status, 401); });
test('expired token -> 401 without calling the auth API', async () => {
  let called = false; globalThis.fetch = async () => { called = true; return { status: 200 }; };
  const r = await run('Bearer ' + jwt({ sub: 'u', exp: 1 }));
  assert.equal(r.err.status, 401); assert.equal(called, false);
});
test('accepted by one API -> allowed, user id from token', async () => {
  _clearTokenCache(); mockFetch({ 'api.example.com': 401, 'stage.example.com': 200 });
  const r = await run('Bearer ' + good); assert.equal(r.err, undefined); assert.equal(r.req.user.id, 'u1');
});
test('rejected by all APIs -> 401', async () => {
  _clearTokenCache(); mockFetch({ 'api.example.com': 401, 'stage.example.com': 401 });
  assert.equal((await run('Bearer ' + good)).err.status, 401);
});
test('auth API down and nobody accepts -> 503 (not 401)', async () => {
  _clearTokenCache(); mockFetch({ 'api.example.com': 'throw', 'stage.example.com': 401 });
  assert.equal((await run('Bearer ' + good)).err.status, 503);
});
test('valid result is cached (no second call)', async () => {
  _clearTokenCache(); let n = 0; globalThis.fetch = async () => { n++; return { status: 200 }; };
  await run('Bearer ' + good); await run('Bearer ' + good); assert.equal(n, 2); // 2 APIs asked once, not 4
});
