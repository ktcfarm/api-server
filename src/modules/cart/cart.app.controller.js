import { cartService } from './cart.service.js';

export class CartAppController {
  async getCart(req, res, next) {
    try {
      const data = await cartService.getCart(req.user, req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async addItem(req, res, next) {
    try {
      const data = await cartService.addItem(req.user, req.body);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async updateItem(req, res, next) {
    try {
      const data = await cartService.updateItem(
        req.user,
        req.params.itemId,
        req.body
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async removeItem(req, res, next) {
    try {
      const data = await cartService.removeItem(req.user, req.params.itemId);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async clearCart(req, res, next) {
    try {
      const data = await cartService.clearCart(req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

export const cartAppController = new CartAppController();
