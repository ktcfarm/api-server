import { ZodError } from 'zod';
import { logger } from '../logging/logger.js';
import { AppError } from './app.error.js';

export function errorMiddleware(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.name,
        message: err.message,
        details: err.details,
      },
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      error: {
        code: 'ValidationError',
        message: 'Invalid request payload',
        details: err.errors.map((e) => ({
          field: e.path.join('.'),
          message: e.message,
        })),
      },
    });
  }

  const statusCode = err.status || err.statusCode || 500;
  const message = statusCode === 500 ? 'Internal Server Error' : err.message;

  if (statusCode >= 500) {
    logger.error(
      {
        err,
        requestId: req?.requestId,
        method: req?.method,
        path: req?.originalUrl || req?.url,
      },
      'Unhandled server error'
    );
  }

  return res.status(statusCode).json({
    success: false,
    error: {
      code: 'InternalServerError',
      message,
    },
  });
}
