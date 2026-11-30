import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { authorize } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { intakeAdminController } from './intake.admin.controller.js';
import {
  createGrnSchema,
  listGrnsSchema,
  listIntakeTokensSchema,
} from './intake.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/tokens',
  authorize(ACTIONS.GRN.VIEW, 'GRN', (req) => ({
    hubId: req.query.hubId || null,
  })),
  validate(listIntakeTokensSchema),
  intakeAdminController.listTokens.bind(intakeAdminController)
);

router.get(
  '/grns',
  authorize(ACTIONS.GRN.VIEW, 'GRN', (req) => ({
    hubId: req.query.hubId || null,
  })),
  validate(listGrnsSchema),
  intakeAdminController.listGrns.bind(intakeAdminController)
);

router.post(
  '/tokens/:tokenId/grn',
  validate(createGrnSchema),
  intakeAdminController.createGrn.bind(intakeAdminController)
);

export const intakeAdminRouter = router;
