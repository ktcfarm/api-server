import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { supportController } from './support.controller.js';
import {
  createSupportTicketSchema,
  listMySupportTicketsSchema,
} from './support.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/tickets',
  validate(listMySupportTicketsSchema),
  supportController.listMyTickets.bind(supportController)
);

router.post(
  '/tickets',
  validate(createSupportTicketSchema),
  supportController.createMyTicket.bind(supportController)
);

export const supportAppRouter = router;
