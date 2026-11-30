import { lotsService } from './lots.service.js';

export class LotsAdminController {
  async listLots(req, res, next) {
    try {
      const data = await lotsService.listLots(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async createLot(req, res, next) {
    try {
      const data = await lotsService.createLot(req.body, req.user);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async updateLot(req, res, next) {
    try {
      const data = await lotsService.updateLot(req.params.id, req.body, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async updateLotStatus(req, res, next) {
    try {
      const data = await lotsService.updateLotStatus(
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

export const lotsAdminController = new LotsAdminController();
