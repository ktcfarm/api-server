import { ordersService } from './orders.service.js';

export class OrdersAdminController {
  async listOrders(req, res, next) {
    try {
      const data = await ordersService.listAdminOrders(req.user, req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getOrderDetail(req, res, next) {
    try {
      const data = await ordersService.getAdminOrderDetail(
        req.user,
        req.params.id
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async updateOrderStatus(req, res, next) {
    try {
      const data = await ordersService.updateAdminOrderStatus(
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

export const ordersAdminController = new OrdersAdminController();
