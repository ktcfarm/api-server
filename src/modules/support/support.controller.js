import { supportService } from './support.service.js';

export class SupportController {
  async createMyTicket(req, res, next) {
    try {
      const data = await supportService.createTicket(req.user, req.body);
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listMyTickets(req, res, next) {
    try {
      const data = await supportService.listMyTickets(req.user, req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listAdminTickets(req, res, next) {
    try {
      const data = await supportService.listAdminTickets(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async updateAdminTicket(req, res, next) {
    try {
      const data = await supportService.updateAdminTicket(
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

export const supportController = new SupportController();
