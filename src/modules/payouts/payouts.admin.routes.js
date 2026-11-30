import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { authorize } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { payoutsAdminController } from './payouts.admin.controller.js';
import {
  listPayoutsSchema,
  settlePayoutSchema,
} from './payouts.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/',
  authorize(ACTIONS.PAYOUT.VIEW, 'PAYOUT', (req) => ({
    hubId: req.query.hubId || null,
  })),
  validate(listPayoutsSchema),
  payoutsAdminController.listPayouts.bind(payoutsAdminController)
);

router.patch(
  '/:id/settle',
  authorize(ACTIONS.PAYOUT.EXECUTE, 'PAYOUT'),
  validate(settlePayoutSchema),
  payoutsAdminController.settlePayout.bind(payoutsAdminController)
);

export const payoutsAdminRouter = router;
