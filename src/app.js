import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './core/config/env.js';
import { ForbiddenError, NotFoundError } from './core/errors/app.error.js';
import { errorMiddleware } from './core/errors/error.middleware.js';
import { requestLogger } from './core/logging/logger.js';
import { apiRateLimiter } from './core/middleware/rate-limit.middleware.js';
import { requestIdMiddleware } from './core/middleware/request-id.middleware.js';
import { apiRouter } from './routes/index.js';

export const app = express();

// Trust 1 proxy hop (Railway edge proxy) so req.ip and express-rate-limit work accurately
app.set('trust proxy', 1);

const parseOrigins = (raw) =>
  (raw || '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

const allowedOrigins = Array.from(
  new Set([
    ...parseOrigins(env.CORS_ADMIN_ORIGINS || 'http://localhost:3000,http://localhost:5173'),
    ...parseOrigins(env.CORS_SHOP_ORIGINS),
  ])
);

app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : origin;
      if (
        !normalizedOrigin ||
        allowedOrigins.includes(normalizedOrigin) ||
        env.NODE_ENV === 'development'
      ) {
        return callback(null, true);
      }
      return callback(new ForbiddenError('Blocked by CORS policy'));
    },
    credentials: true,
  })
);

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(requestIdMiddleware);
app.use(requestLogger);

app.get('/', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'ktc-backend',
    apiBase: '/api/v1',
  });
});

app.get('/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    service: 'ktc-backend',
  });
});

app.use('/api/v1', apiRateLimiter, apiRouter);

app.use((req, _res, next) => {
  next(new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`));
});

app.use(errorMiddleware);
