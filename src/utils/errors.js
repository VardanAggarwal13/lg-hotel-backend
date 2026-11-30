export class AppError extends Error {
  constructor(status, message, code, details) {
    super(message);
    this.status = status;
    this.code = code || 'ERROR';
    this.details = details;
  }
}
export const badRequest = (m, d) => new AppError(400, m, 'BAD_REQUEST', d);
export const unauthorized = (m = 'Unauthorized') => new AppError(401, m, 'UNAUTHORIZED');
export const forbidden = (m = 'Forbidden') => new AppError(403, m, 'FORBIDDEN');
export const notFound = (m = 'Not found') => new AppError(404, m, 'NOT_FOUND');
export const conflict = (m, d) => new AppError(409, m, 'CONFLICT', d);
