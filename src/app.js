import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import { randomUUID } from 'node:crypto';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { dbReady } from './config/db.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import hotelManagementRoutes from './routes/hotelManagement.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind ALB / nginx

  app.use(pinoHttp({
    logger,
    genReqId: (req) => req.headers['x-request-id'] || randomUUID(),
    autoLogging: false, // no per-request 'request completed' lines; errors and startup are still logged
  }));
  app.use(helmet());
  app.use(cors({
    origin: env.corsOrigins.length ? env.corsOrigins : false,
    methods: ['GET', 'PUT', 'POST', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 86400,
  }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' })); // payloads are metadata only; media goes straight to S3

  app.get('/health', (_req, res) => (dbReady()
    ? res.json({ status: 'ok' })
    : res.status(503).json({ status: 'degraded', db: 'down' })));

  app.use('/api/v1/hotel-management',
    rateLimit({
      windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false,
      handler: (req, res) => res.status(429).json({ success: false, code: 'RATE_LIMITED', message: 'Too many requests. Please wait a few seconds and try again.', requestId: req.id }),
    }),
    hotelManagementRoutes); // GET is open; every write route checks the login token (see routes)

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
