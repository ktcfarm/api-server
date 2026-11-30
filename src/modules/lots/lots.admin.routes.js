import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { authorize } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { lotsAdminController } from './lots.admin.controller.js';
import {
  createLotSchema,
  listLotsSchema,
  updateLotSchema,
  updateLotStatusSchema,
} from './lots.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/',
  authorize(ACTIONS.HARVEST_LOT.VIEW, 'HARVEST_LOT', (req) => ({
    hubId: req.query.hubId || null,
  })),
  validate(listLotsSchema),
  lotsAdminController.listLots.bind(lotsAdminController)
);

router.post(
  '/',
  authorize(ACTIONS.HARVEST_LOT.CREATE, 'HARVEST_LOT', (req) => ({
    hubId: req.body?.hubId || null,
  })),
  validate(createLotSchema),
  lotsAdminController.createLot.bind(lotsAdminController)
);

router.patch(
  '/:id',
  validate(updateLotSchema),
  lotsAdminController.updateLot.bind(lotsAdminController)
);

router.patch(
  '/:id/status',
  authorize(ACTIONS.HARVEST_LOT.APPROVE, 'HARVEST_LOT'),
  validate(updateLotStatusSchema),
  lotsAdminController.updateLotStatus.bind(lotsAdminController)
);

export const lotsAdminRouter = router;
