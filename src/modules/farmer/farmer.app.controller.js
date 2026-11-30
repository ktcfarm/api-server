import { farmerService } from './farmer.service.js';

export class FarmerAppController {
  async getMandiRates(req, res, next) {
    try {
      const data = await farmerService.getMandiRates(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getSlots(req, res, next) {
    try {
      const data = await farmerService.getSlots(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listTokens(req, res, next) {
    try {
      const data = await farmerService.listTokens(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getTokenById(req, res, next) {
    try {
      const data = await farmerService.getTokenById(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async createToken(req, res, next) {
    try {
      const data = await farmerService.createSupplyToken(req.body, req.user);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async rescheduleToken(req, res, next) {
    try {
      const data = await farmerService.rescheduleToken(
        req.params.id,
        req.body,
        req.user
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async cancelToken(req, res, next) {
    try {
      const data = await farmerService.cancelToken(req.params.id, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getPassbook(req, res, next) {
    try {
      const data = await farmerService.getPassbook(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getSupportHub(req, res, next) {
    try {
      const data = await farmerService.getSupportHub(req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

export const farmerAppController = new FarmerAppController();
