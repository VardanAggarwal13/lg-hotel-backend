import { logger } from '../config/logger.js';

export const notFoundHandler = (req, res) => res.status(404).json({ success: false, code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} not found` });

const NET = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EPIPE']);

/**
 * Turn any thrown error into { status, code, message } with a reason the user
 * can act on. Raw internals (stack traces, AWS / Mongo text) are only logged.
 */
function classify(err) {
  if (err.status && err.code && typeof err.code === 'string' && err.expose !== false && err.constructor?.name === 'AppError') {
    return { status: err.status, code: err.code, message: err.message, details: err.details };
  }
  // body-parser: bad JSON / too large
  if (err.type === 'entity.parse.failed') return { status: 400, code: 'BAD_JSON', message: 'The request body is not valid JSON.' };
  if (err.type === 'entity.too.large') return { status: 413, code: 'PAYLOAD_TOO_LARGE', message: 'The data being saved is too large. Remove some items and try again.' };
  // Mongo
  if (err.code === 11000) return { status: 409, code: 'CONFLICT', message: 'This hotel was just saved by someone else. Please reload the page and try again.' };
  if (err.name === 'ValidationError') return { status: 400, code: 'BAD_REQUEST', message: 'Some values are invalid: ' + Object.values(err.errors || {}).map((e) => e.message).join('; ') };
  if (err.name === 'CastError') return { status: 400, code: 'BAD_REQUEST', message: 'A value has the wrong format.' };
  if (/^Mongo(Network|ServerSelection|NotConnected|Timeout)/.test(err.name) || err.name === 'MongooseServerSelectionError') {
    return { status: 503, code: 'DB_UNAVAILABLE', message: 'The database is temporarily unavailable. Please try again in a moment.' };
  }
  // AWS S3 / network
  const http = err.$metadata?.httpStatusCode;
  if (err.name === 'AccessDenied' || err.name === 'InvalidAccessKeyId' || err.name === 'SignatureDoesNotMatch' || err.name === 'NoSuchBucket' || err.name === 'CredentialsProviderError') {
    return { status: 502, code: 'STORAGE_CONFIG', message: 'Media storage is not configured correctly. Please contact the technical team.' };
  }
  if (err.name === 'TimeoutError' || err.name === 'RequestTimeout' || NET.has(err.code) || NET.has(err.cause?.code) || http === 503 || err.name === 'SlowDown') {
    return { status: 503, code: 'STORAGE_UNAVAILABLE', message: 'Media storage is temporarily unavailable. Please try again in a moment.' };
  }
  if (http >= 500) return { status: 502, code: 'STORAGE_ERROR', message: 'Media storage returned an error. Please try again.' };
  return { status: err.status && err.status < 500 ? err.status : 500, code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again; if it keeps happening, share the reference below with the technical team.' };
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  const out = classify(err);
  (req.log || logger)[out.status >= 500 ? 'error' : 'warn']({ err, code: out.code }, 'request failed');
  if (out.status === 503) res.set('Retry-After', '5');
  res.status(out.status).json({
    success: false,
    code: out.code,
    message: out.message,
    ...(out.details ? { details: out.details } : {}),
    requestId: req.id,
  });
}
