import * as up from '../services/uploadService.js';

const guard = (req) => up.assertOwnKey(req.body.key, req.params.hotelCode);

export async function init(req, res) {
  res.status(201).json({ success: true, data: await up.initUpload(req.params.hotelCode, req.body) });
}
export async function parts(req, res) {
  guard(req);
  res.json({ success: true, data: await up.presignParts(req.body) });
}
export async function uploaded(req, res) {
  up.assertOwnKey(req.query.key, req.params.hotelCode);
  res.json({ success: true, data: await up.listUploadedParts(req.query) });
}
export async function complete(req, res) {
  guard(req);
  res.json({ success: true, data: await up.completeUpload(req.body) });
}
export async function abort(req, res) {
  guard(req);
  await up.abortUpload(req.body);
  res.json({ success: true });
}
