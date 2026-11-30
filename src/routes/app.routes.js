import { Router } from 'express';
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

appRouter.use('/auth', authRouter);
appRouter.use('/hubs', mobileHubRouter);
appRouter.use('/marketplace', marketplaceAppRouter);
appRouter.use('/farmer', farmerAppRouter);
appRouter.use('/cart', cartAppRouter);
appRouter.use('/checkout', checkoutAppRouter);
appRouter.use('/orders', ordersAppRouter);
appRouter.use('/profile', profileRouter);
appRouter.use('/storage', storageRouter);
