import pino from 'pino';
import { env } from '../config/env.js';
import {
  getRequestQueryCount,
  runWithRequestMetrics,
} from '../database/prisma.js';

const isDev = env.NODE_ENV === 'development';

export const logger = pino({
  level: env.LOG_LEVEL || (isDev ? 'debug' : 'info'),
  transport: isDev
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      }
    : undefined,
});

export const requestLogger = (req, res, next) => {
  runWithRequestMetrics(() => {
    const startTime = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - startTime;
      const url = req.originalUrl || req.url;
      const queryCount = isDev ? getRequestQueryCount() : null;
      const logData = {
        requestId: req.requestId,
        method: req.method,
        path: url,
        statusCode: res.statusCode,
        duration: `${duration}ms`,
        ...(queryCount !== null && { queryCount }),
      };

      const message =
        queryCount !== null
          ? `[API] ${req.method} ${url} -> ${res.statusCode} (${duration}ms) [queries: ${queryCount}]`
          : `${req.method} ${url} ${res.statusCode} in ${duration}ms`;

      if (res.statusCode >= 500) {
        logger.error(logData, message);
      } else if (res.statusCode >= 400) {
        logger.warn(logData, message);
      } else {
        logger.info(logData, message);
      }
    });

    next();
  });
};
