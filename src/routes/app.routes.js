import { Router } from 'express';
import { env } from '../core/config/env.js';
import { optionalAuthMiddleware } from '../core/middleware/auth.middleware.js';
import { validate } from '../core/middleware/validate.middleware.js';
import { authRouter } from '../modules/auth/auth.routes.js';
import { hubsController } from '../modules/hubs/hubs.controller.js';
import {
  getHubParamsSchema,
  listHubsSchema,
  nearbyHubsSchema,
} from '../modules/hubs/hubs.validation.js';
import { profileRouter } from '../modules/profile/profile.routes.js';
import { storageRouter } from '../modules/storage/storage.routes.js';
import { supportAppRouter } from '../modules/support/support.app.routes.js';
import { marketplaceAppRouter } from '../modules/marketplace/marketplace.app.routes.js';
import { farmerAppRouter } from '../modules/farmer/farmer.app.routes.js';
import { cartAppRouter } from '../modules/cart/cart.app.routes.js';
import {
  checkoutAppRouter,
  ordersAppRouter,
} from '../modules/orders/orders.app.routes.js';

export const appRouter = Router();

const mobileHubRouter = Router();

mobileHubRouter.get(
  '/nearby',
  optionalAuthMiddleware,
  validate(nearbyHubsSchema),
  hubsController.getNearbyHubs.bind(hubsController)
);

mobileHubRouter.get(
  '/',
  validate(listHubsSchema),
  hubsController.listHubs.bind(hubsController)
);

mobileHubRouter.get(
  '/:id',
  validate(getHubParamsSchema),
  hubsController.getHubById.bind(hubsController)
);

appRouter.get('/config', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      minAndroidVersion: env.APP_MIN_ANDROID_VERSION,
      latestAndroidVersion: env.APP_LATEST_ANDROID_VERSION,
      maintenanceMode: env.APP_MAINTENANCE_MODE,
      maintenanceMessage: env.APP_MAINTENANCE_MESSAGE,
      playStoreUrl: env.APP_PLAY_STORE_URL,
      privacyPolicyUrl: env.LEGAL_PRIVACY_POLICY_URL,
      termsUrl: env.LEGAL_TERMS_URL,
      accountDeletionUrl: env.LEGAL_ACCOUNT_DELETION_URL,
    },
  });
});

appRouter.use('/auth', authRouter);
appRouter.use('/hubs', mobileHubRouter);
appRouter.use('/marketplace', marketplaceAppRouter);
appRouter.use('/farmer', farmerAppRouter);
appRouter.use('/cart', cartAppRouter);
appRouter.use('/checkout', checkoutAppRouter);
appRouter.use('/orders', ordersAppRouter);
appRouter.use('/profile', profileRouter);
appRouter.use('/storage', storageRouter);
appRouter.use('/support', supportAppRouter);
