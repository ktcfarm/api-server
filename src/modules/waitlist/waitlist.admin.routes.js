import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { requireRoles } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { waitlistController } from './waitlist.controller.js';
import { listWaitlistEntriesSchema } from './waitlist.validation.js';

const router = Router();

router.use(authMiddleware);
router.use(requireRoles('ADMIN', 'SUPER_ADMIN'));

router.get(
  '/',
  validate(listWaitlistEntriesSchema),
  waitlistController.list.bind(waitlistController)
);

export const waitlistAdminRouter = router;
