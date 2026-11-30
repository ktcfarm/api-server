import { farmersService } from './farmers.service.js';

export class FarmersAdminController {
  async listFarmers(req, res, next) {
    try {
      const data = await farmersService.listFarmers(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getFarmerById(req, res, next) {
    try {
      const data = await farmersService.getFarmerById(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async updateKycStatus(req, res, next) {
    try {
      const data = await farmersService.updateKycStatus(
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

export const farmersAdminController = new FarmersAdminController();
