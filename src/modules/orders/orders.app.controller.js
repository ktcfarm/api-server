import { ordersService } from './orders.service.js';

export class OrdersAppController {
  async previewCheckout(req, res, next) {
    try {
      const data = await ordersService.previewCheckout(req.user, req.body);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async placeOrder(req, res, next) {
    try {
      const data = await ordersService.placeOrder(req.user, req.body);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listOrders(req, res, next) {
    try {
      const data = await ordersService.listBuyerOrders(req.user, req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getOrderDetail(req, res, next) {
    try {
      const data = await ordersService.getBuyerOrderDetail(
        req.user,
        req.params.id
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async cancelOrder(req, res, next) {
    try {
      const data = await ordersService.cancelBuyerOrder(
        req.user,
        req.params.id,
        req.body
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

export const ordersAppController = new OrdersAppController();
