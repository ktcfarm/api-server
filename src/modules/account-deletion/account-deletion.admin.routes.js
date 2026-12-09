import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { requireRoles } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { accountDeletionController } from './account-deletion.controller.js';
import { listAccountDeletionRequestsSchema } from './account-deletion.validation.js';

const router = Router();

router.use(authMiddleware);
router.use(requireRoles('ADMIN', 'SUPER_ADMIN'));

router.get(
  '/',
  validate(listAccountDeletionRequestsSchema),
  accountDeletionController.listRequests.bind(accountDeletionController)
);

export const accountDeletionAdminRouter = router;
