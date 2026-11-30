import { Router } from 'express';
import {
  authMiddleware,
  optionalAuthMiddleware,
} from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { farmerAppController } from './farmer.app.controller.js';
import {
  createSupplyTokenSchema,
  getFarmerRatesSchema,
  getFarmerSlotsSchema,
  getPassbookSchema,
  listFarmerTokensSchema,
  rescheduleTokenSchema,
  tokenIdParamsSchema,
} from './farmer.validation.js';

const router = Router();

router.get(
  '/mandi-rates',
  optionalAuthMiddleware,
  validate(getFarmerRatesSchema),
  farmerAppController.getMandiRates.bind(farmerAppController)
);

router.use(authMiddleware);

router.get(
  '/slots',
  validate(getFarmerSlotsSchema),
  farmerAppController.getSlots.bind(farmerAppController)
);

router.get(
  '/tokens',
  validate(listFarmerTokensSchema),
  farmerAppController.listTokens.bind(farmerAppController)
);

router.get(
  '/tokens/:id',
  validate(tokenIdParamsSchema),
  farmerAppController.getTokenById.bind(farmerAppController)
);

router.post(
  '/tokens',
  validate(createSupplyTokenSchema),
  farmerAppController.createToken.bind(farmerAppController)
);

router.patch(
  '/tokens/:id/reschedule',
  validate(rescheduleTokenSchema),
  farmerAppController.rescheduleToken.bind(farmerAppController)
);

router.patch(
  '/tokens/:id/cancel',
  validate(tokenIdParamsSchema),
  farmerAppController.cancelToken.bind(farmerAppController)
);

router.get(
  '/passbook',
  validate(getPassbookSchema),
  farmerAppController.getPassbook.bind(farmerAppController)
);

router.get(
  '/support-hub',
  farmerAppController.getSupportHub.bind(farmerAppController)
);

export const farmerAppRouter = router;
