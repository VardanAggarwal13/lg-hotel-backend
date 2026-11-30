import { env } from '../config/env.js';

export const HOTEL_CODE_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const hotelPrefix = (code) => `hotels/${code}/`;

/** Turn a CDN/S3 URL into a bare key; leave foreign absolute URLs untouched. */
export function toKey(value) {
  const v = String(value || '').trim();
  if (!/^https?:\/\//i.test(v)) return v.replace(/^\/+/, '');
  try {
    const u = new URL(v);
    const cdnHost = env.cdnBase ? new URL(env.cdnBase).host : null;
    const s3Host = `${env.S3_BUCKET}.s3.${env.AWS_REGION}.amazonaws.com`;
    if (u.host === cdnHost || u.host === s3Host || u.host === `${env.S3_BUCKET}.s3.amazonaws.com`) return decodeURIComponent(u.pathname.replace(/^\/+/, ''));
  } catch { /* fall through */ }
  return v;
}

export const toUrl = (key) => (!key || /^https?:\/\//i.test(key) ? key : `${env.cdnBase}/${key}`);
export const isOwnKey = (key, code) => typeof key === 'string' && key.startsWith(hotelPrefix(code)) && !key.includes('..');
