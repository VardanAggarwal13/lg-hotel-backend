import * as hotels from '../services/hotelService.js';
import { notFound } from '../utils/errors.js';

export async function get(req, res) {
  const data = await hotels.getByHotelCode(req.params.hotelCode);
  res.set('Cache-Control', 'private, no-cache'); // revalidated via ETag; a 304 costs almost nothing
  res.json({ success: true, data }); // data is null when nothing is saved yet
}

export async function save(req, res) {
  const data = await hotels.save(req.params.hotelCode, req.body, req.user);
  res.json({ success: true, message: 'Hotel details saved', data });
}

export async function remove(req, res) {
  if (!(await hotels.remove(req.params.hotelCode))) throw notFound('No saved details for this hotel');
  res.json({ success: true, message: 'Hotel details deleted' });
}
