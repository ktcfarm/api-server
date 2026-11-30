import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { cartAppController } from './cart.app.controller.js';
import {
  addCartItemSchema,
  cartItemParamsSchema,
  getCartSchema,
  updateCartItemSchema,
} from './cart.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/',
  validate(getCartSchema),
  cartAppController.getCart.bind(cartAppController)
);

router.post(
  '/items',
  validate(addCartItemSchema),
  cartAppController.addItem.bind(cartAppController)
);

router.patch(
  '/items/:itemId',
  validate(updateCartItemSchema),
  cartAppController.updateItem.bind(cartAppController)
);

router.delete(
  '/items/:itemId',
  validate(cartItemParamsSchema),
  cartAppController.removeItem.bind(cartAppController)
);

router.delete('/', cartAppController.clearCart.bind(cartAppController));

export const cartAppRouter = router;
