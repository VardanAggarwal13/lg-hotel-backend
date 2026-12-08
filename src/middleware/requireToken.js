import { createHash } from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { unauthorized, AppError } from '../utils/errors.js';

/**
 * Writes (save, delete, uploads) need the same login token the admin site and the
 * Tycho API use. We do not hold the signing key; instead we ask the Tycho API
 * whether it accepts the token (GET /api/v1/admin/profile: 200 = valid, 401 = not).
 * Both the production and staging APIs are asked, because staging and production
 * admin sites share this one backend. Reading hotel data needs no token.
 */
const CACHE_TTL_MS = 60_000; // a token that was accepted stays trusted this long
const REJECT_TTL_MS = 15_000; // a token that was refused is not re-checked this long
const CACHE_MAX = 500;
const cache = new Map(); // sha256(token) -> { until, user } (user = null means "refused")
const inflight = new Map(); // sha256(token) -> Promise: simultaneous requests share ONE check

const sha = (s) => createHash('sha256').update(s).digest('hex');

function decode(token) {
  const parts = token.split('.');
  if (parts.length !== 3 || token.length > 4096) return null;
  try { return JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')); } catch { return null; }
}

/** 'ok' | 'no' | 'err' for one Tycho API. */
async function askTycho(url, token) {
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (res.status === 200) return 'ok';
    if (res.status === 401 || res.status === 403) return 'no';
    return 'err';
  } catch (err) {
    logger.warn({ err: err.message, url }, 'token check could not reach the auth API');
    return 'err';
  }
}

export async function requireToken(req, _res, next) {
  try {
    const m = /^Bearer\s+(\S+)$/i.exec(req.headers.authorization || '');
    if (!m) throw unauthorized('A login token is required. Send it as "Authorization: Bearer <token>".');
    const token = m[1];

    const claims = decode(token);
    if (!claims) throw unauthorized('The login token is not valid.');
    if (claims.exp && claims.exp * 1000 < Date.now()) throw unauthorized('The login token has expired. Please log in again.');

    const key = sha(token);
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) {
      if (!hit.user) throw unauthorized('The login token is not valid or has expired. Please log in again.');
      req.user = hit.user;
      return next();
    }

    // A big upload fires several calls at once: let them share a single check.
    let check = inflight.get(key);
    if (!check) {
      check = verify(key, token, claims).finally(() => inflight.delete(key));
      inflight.set(key, check);
    }
    const outcome = await check;
    if (outcome === 'unavailable') {
      throw new AppError(503, 'Login could not be checked right now. Please try again in a moment.', 'AUTH_UNAVAILABLE');
    }
    if (!outcome) throw unauthorized('The login token is not valid or has expired. Please log in again.');
    req.user = outcome;
    return next();
  } catch (e) {
    next(e);
  }
}

/** Asks the auth APIs once. Returns the user, null (refused) or 'unavailable' (could not be checked). */
async function verify(key, token, claims) {
  const results = await Promise.all(env.authProfileUrls.map((u) => askTycho(u, token)));
  if (results.includes('ok')) {
    const user = { id: String(claims.sub || claims.email || 'unknown'), role: claims.role || '' };
    remember(key, user, CACHE_TTL_MS);
    return user;
  }
  if (results.includes('err')) return 'unavailable'; // outages are never remembered
  remember(key, null, REJECT_TTL_MS);
  return null;
}

function remember(key, user, ttl) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { until: Date.now() + ttl, user });
}

export const _clearTokenCache = () => { cache.clear(); inflight.clear(); }; // tests only
