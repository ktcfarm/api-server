import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { authorize } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { farmersAdminController } from './farmers.admin.controller.js';
import {
  farmerIdParamsSchema,
  listFarmersSchema,
  updateFarmerKycStatusSchema,
} from './farmers.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/',
  authorize(ACTIONS.FARMER_KYC.VIEW, 'FARMER_KYC', (req) => ({
    hubId: req.query.assignedHubId || null,
  })),
  validate(listFarmersSchema),
  farmersAdminController.listFarmers.bind(farmersAdminController)
);

router.get(
  '/:id',
  validate(farmerIdParamsSchema),
  farmersAdminController.getFarmerById.bind(farmersAdminController)
);

router.patch(
  '/:id/kyc',
  authorize(ACTIONS.FARMER_KYC.APPROVE, 'FARMER_KYC'),
  validate(updateFarmerKycStatusSchema),
  farmersAdminController.updateKycStatus.bind(farmersAdminController)
);

export const farmersAdminRouter = router;
