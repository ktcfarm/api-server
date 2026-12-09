import { Router } from 'express';
import { waitlistRateLimiter } from '../../core/middleware/rate-limit.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { accountDeletionController } from './account-deletion.controller.js';
import { createAccountDeletionRequestSchema } from './account-deletion.validation.js';

const router = Router();

router.post(
  '/',
  waitlistRateLimiter,
  validate(createAccountDeletionRequestSchema),
  accountDeletionController.submitWebRequest.bind(accountDeletionController)
);

export const accountDeletionRouter = router;
