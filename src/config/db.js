import mongoose from 'mongoose';
import { env } from './env.js';
import { logger } from './logger.js';

export async function connectDb() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGO_URL, {
    dbName: env.MONGO_DB,
    maxPoolSize: 20,
    minPoolSize: 2,
    serverSelectionTimeoutMS: 8000,
    socketTimeoutMS: 45000,
    autoIndex: !env.isProd, // build indexes via migration/first deploy in prod
  });
  logger.info('MongoDB connected');
  // autoIndex is off in production: make sure the unique hotel_code index exists (idempotent).
  const { HotelManagement } = await import('../models/HotelManagement.js');
  await HotelManagement.createIndexes();
}
export const disconnectDb = () => mongoose.disconnect();
export const dbReady = () => mongoose.connection.readyState === 1;
