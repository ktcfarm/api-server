import { intakeService } from './intake.service.js';

export class IntakeAdminController {
  async listTokens(req, res, next) {
    try {
      const data = await intakeService.listTokens(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listGrns(req, res, next) {
    try {
      const data = await intakeService.listGrns(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async createGrn(req, res, next) {
    try {
      const data = await intakeService.createGrn(
        req.params.tokenId,
        req.body,
        req.user
      );
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

export const intakeAdminController = new IntakeAdminController();
