import { Router } from 'express';
import { waitlistRateLimiter } from '../../core/middleware/rate-limit.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { waitlistController } from './waitlist.controller.js';
import { createWaitlistEntrySchema } from './waitlist.validation.js';

const router = Router();

router.post(
  '/',
  waitlistRateLimiter,
  validate(createWaitlistEntrySchema),
  waitlistController.join.bind(waitlistController)
);

export const waitlistRouter = router;
