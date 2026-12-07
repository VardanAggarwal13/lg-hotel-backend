import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { validate } from '../middleware/validate.js';
import { requireToken } from '../middleware/requireToken.js';
import { codeParam, savePayload } from '../validators/hotel.js';
import * as u from '../validators/upload.js';
import * as hotel from '../controllers/hotelController.js';
import * as upload from '../controllers/uploadController.js';

const r = Router();
const checkCode = validate(codeParam, 'params');
r.param('hotelCode', (req, res, next) => checkCode({ params: { hotelCode: req.params.hotelCode } }, res, next));

// READ: open to everyone (Android app, admin site). No token, no Origin header.
r.get('/:hotelCode', h(hotel.get));

// WRITE (add / edit / delete): a valid login token is required.
r.put('/:hotelCode', requireToken, validate(savePayload), h(hotel.save));
r.delete('/:hotelCode', requireToken, h(hotel.remove));

// Direct-to-S3 media uploads (bytes never touch this server) - part of adding / editing, so token required.
r.post('/:hotelCode/uploads/init', requireToken, validate(u.initUpload), h(upload.init));
r.post('/:hotelCode/uploads/parts', requireToken, validate(u.partsUpload), h(upload.parts));
r.get('/:hotelCode/uploads/parts-uploaded', requireToken, validate(u.listPartsQuery, 'query'), h(upload.uploaded));
r.post('/:hotelCode/uploads/complete', requireToken, validate(u.completeUpload), h(upload.complete));
r.post('/:hotelCode/uploads/abort', requireToken, validate(u.abortUpload), h(upload.abort));

export default r;
