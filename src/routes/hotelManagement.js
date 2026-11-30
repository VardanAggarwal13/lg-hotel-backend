import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { codeParam, savePayload } from '../validators/hotel.js';
import * as u from '../validators/upload.js';
import * as hotel from '../controllers/hotelController.js';
import * as upload from '../controllers/uploadController.js';

const r = Router();
const checkCode = validate(codeParam, 'params');
r.param('hotelCode', (req, res, next) => checkCode({ params: { hotelCode: req.params.hotelCode } }, res, next));

r.get('/:hotelCode', h(hotel.get));
r.put('/:hotelCode', validate(savePayload), h(hotel.save));
r.delete('/:hotelCode', h(hotel.remove));

// Direct-to-S3 media uploads (bytes never touch this server)
r.post('/:hotelCode/uploads/init', validate(u.initUpload), h(upload.init));
r.post('/:hotelCode/uploads/parts', validate(u.partsUpload), h(upload.parts));
r.get('/:hotelCode/uploads/parts-uploaded', validate(u.listPartsQuery, 'query'), h(upload.uploaded));
r.post('/:hotelCode/uploads/complete', validate(u.completeUpload), h(upload.complete));
r.post('/:hotelCode/uploads/abort', validate(u.abortUpload), h(upload.abort));

export default r;
