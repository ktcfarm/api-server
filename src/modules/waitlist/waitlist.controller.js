import { waitlistService } from './waitlist.service.js';

export class WaitlistController {
  async join(req, res, next) {
    try {
      const entry = await waitlistService.joinWaitlist(req.body);
      res.status(201).json({
        success: true,
        data: {
          id: entry.id,
          role: entry.role.toLowerCase(),
          city: entry.city,
          createdAt: entry.createdAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async list(req, res, next) {
    try {
      const result = await waitlistService.listWaitlist(req.query);
      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const waitlistController = new WaitlistController();
