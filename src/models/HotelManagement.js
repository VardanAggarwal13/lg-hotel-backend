import mongoose from 'mongoose';

const reelSchema = new mongoose.Schema({
  uid: { type: String, required: true },
  type: { type: String, default: 'video' },
  subtype: { type: String, default: 'reel' },
  media_path: { type: String, required: true }, // bare S3 key, never a CDN URL
  position: { type: Number, default: 1 },
  title: { type: String, default: '', maxlength: 200 },
  description: { type: String, default: '', maxlength: 2000 },
  is_uploaded: { type: Boolean, default: true },
}, { _id: false });

const photoSchema = new mongoose.Schema({
  url: { type: String, required: true }, // S3 key (or external absolute URL)
  caption: { type: String, default: '', maxlength: 300 },
  description: { type: String, default: '', maxlength: 2000 },
}, { _id: false });

// Image sections (Experiences, Dining, Banquets): same base item, dining / banquet add a type.
const imageFields = {
  uid: { type: String, required: true },
  position: { type: Number, default: 1 },
  name: { type: String, default: '', maxlength: 120 },
  media_path: { type: String, required: true }, // bare S3 key, never a CDN URL
};
const experienceSchema = new mongoose.Schema({ ...imageFields }, { _id: false });
const diningSchema = new mongoose.Schema({
  ...imageFields, dining_type: { type: String, default: '', maxlength: 60 },
}, { _id: false });
const featureSchema = new mongoose.Schema({
  icon: { type: String, default: '', maxlength: 40 },
  title: { type: String, default: '', maxlength: 60 },
  label: { type: String, default: '', maxlength: 100 },
}, { _id: false });
const banquetSchema = new mongoose.Schema({
  ...imageFields, banquet_type: { type: String, default: '', maxlength: 60 },
  features: { type: [featureSchema], default: [] },
}, { _id: false });

const subPoiSchema = new mongoose.Schema({
  id: { type: String, required: true },
  mainPOI: { type: String, default: '' },
  subPoiName: { type: String, default: '', maxlength: 200 },
  description: { type: String, default: '', maxlength: 2000 },
  photo_list: { type: [photoSchema], default: [] },
  poiName: { type: String, default: '' },
  order: { type: Number, default: 1 },
}, { _id: false });

const schema = new mongoose.Schema({
  hotel_code: { type: String, required: true, unique: true, trim: true },
  hotel_name: { type: String, default: '', trim: true },
  city_code: { type: String, default: '', index: true },
  city_name: { type: String, default: '' },
  status: { type: String, enum: ['draft', 'completed'], default: 'completed' },
  hotel_management: {
    // Same order as the Hotel Management page.
    lg_insights: { type: String, default: '' },
    reels: { type: [reelSchema], default: [] },
    experiences_activities: { type: [experienceSchema], default: [] },
    dining_options: { type: [diningSchema], default: [] },
    dining_insights: { type: String, default: '' },
    kitchen_hours: {
      opening: { type: String, default: '' },
      closing: { type: String, default: '' },
    },
    in_room_menu_intelligence: { type: String, default: '' },
    banquets_conferences: { type: [banquetSchema], default: [] },
    overall_safety: { type: Number, default: null, min: 0 },
    safety_insights: { type: String, default: '' },
    vibe_noise_intelligence: { type: Number, default: null, min: 1, max: 10 },
    sub_pois: { type: [subPoiSchema], default: [] },
  },
  version: { type: Number, default: 0 },
  created_by: { type: String },
  updated_by: { type: String },
}, { timestamps: true, versionKey: false, collection: 'hotel_managements' });

export const HotelManagement = mongoose.model('HotelManagement', schema);
