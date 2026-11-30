import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ordersAppController } from './orders.app.controller.js';
import {
  cancelOrderSchema,
  checkoutPreviewSchema,
  listBuyerOrdersSchema,
  orderIdParamsSchema,
  placeOrderSchema,
} from './orders.validation.js';

export const checkoutAppRouter = Router();
checkoutAppRouter.use(authMiddleware);
checkoutAppRouter.post(
  '/preview',
  validate(checkoutPreviewSchema),
  ordersAppController.previewCheckout.bind(ordersAppController)
);

export const ordersAppRouter = Router();
ordersAppRouter.use(authMiddleware);
ordersAppRouter.get(
  '/',
  validate(listBuyerOrdersSchema),
  ordersAppController.listOrders.bind(ordersAppController)
);
ordersAppRouter.get(
  '/:id',
  validate(orderIdParamsSchema),
  ordersAppController.getOrderDetail.bind(ordersAppController)
);
ordersAppRouter.post(
  '/',
  validate(placeOrderSchema),
  ordersAppController.placeOrder.bind(ordersAppController)
);
ordersAppRouter.post(
  '/:id/cancel',
  validate(cancelOrderSchema),
  ordersAppController.cancelOrder.bind(ordersAppController)
);
