import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';

const originOf = (url) => { try { return new URL(url).origin; } catch { return ''; } };

/**
 * Only the configured admin sites may call the API. Browsers always send an
 * Origin (or at least a Referer) on cross-site fetches; anything else is refused.
 */
export function originGuard(req, _res, next) {
  const origin = req.headers.origin || originOf(req.headers.referer || '');
  if (!origin || !env.corsOrigins.includes(origin)) return next(forbidden('Origin not allowed'));
  req.user = { id: origin }; // audit trail: which site made the change
  next();
}
