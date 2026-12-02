import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { authorize } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { supportController } from './support.controller.js';
import {
  listAdminSupportTicketsSchema,
  updateAdminSupportTicketSchema,
} from './support.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/tickets',
  authorize(ACTIONS.DISPUTE.VIEW, 'SUPPORT_TICKET', (req) => ({
    hubId: req.query.hubId || null,
  })),
  validate(listAdminSupportTicketsSchema),
  supportController.listAdminTickets.bind(supportController)
);

router.patch(
  '/tickets/:id',
  validate(updateAdminSupportTicketSchema),
  supportController.updateAdminTicket.bind(supportController)
);

export const supportAdminRouter = router;
