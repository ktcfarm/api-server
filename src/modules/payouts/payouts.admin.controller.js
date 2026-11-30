import { payoutsService } from './payouts.service.js';

export class PayoutsAdminController {
  async listPayouts(req, res, next) {
    try {
      const data = await payoutsService.listPayouts(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async settlePayout(req, res, next) {
    try {
      const data = await payoutsService.settlePayout(
        req.params.id,
        req.body,
        req.user
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

export const payoutsAdminController = new PayoutsAdminController();
