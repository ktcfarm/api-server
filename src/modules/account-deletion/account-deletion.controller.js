import { accountDeletionService } from './account-deletion.service.js';

export class AccountDeletionController {
  async submitWebRequest(req, res, next) {
    try {
      const entry = await accountDeletionService.submitWebRequest(req.body);
      res.status(201).json({
        success: true,
        message:
          'If an account matches those details, our privacy team will verify ownership and complete deletion within 7 business days.',
        data: {
          requestId: entry.id,
          status: entry.status,
          createdAt: entry.createdAt,
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async listRequests(req, res, next) {
    try {
      const result = await accountDeletionService.listRequests(req.query);
      res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      next(error);
    }
  }
}

export const accountDeletionController = new AccountDeletionController();
