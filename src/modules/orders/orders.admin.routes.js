import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { authorize } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { ordersAdminController } from './orders.admin.controller.js';
import {
  listAdminOrdersSchema,
  orderIdParamsSchema,
  updateOrderStatusSchema,
} from './orders.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/',
  authorize(ACTIONS.ORDER.VIEW, 'ORDER', (req) => ({
    hubId: req.query.hubId || null,
  })),
  validate(listAdminOrdersSchema),
  ordersAdminController.listOrders.bind(ordersAdminController)
);

router.get(
  '/:id',
  validate(orderIdParamsSchema),
  ordersAdminController.getOrderDetail.bind(ordersAdminController)
);

router.patch(
  '/:id/status',
  validate(updateOrderStatusSchema),
  ordersAdminController.updateOrderStatus.bind(ordersAdminController)
);

export const ordersAdminRouter = router;
