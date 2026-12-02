import crypto from 'node:crypto';
import { ForbiddenError, NotFoundError } from '../../core/errors/app.error.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { globalPolicyGuard } from '../../core/rbac/policy.guard.js';
import { supportRepository } from './support.repository.js';

const CATEGORY_DEFAULT_SUBJECTS = {
  PAYOUT_ESCROW: 'Payout & Escrow Issue',
  WEIGHBRIDGE_GRN: 'Weighbridge & GRN Inquiry',
  ORDER_DELIVERY: 'Order & Delivery Support',
  KYC_ACCOUNT: 'KYC & Account Assistance',
  OTHER: 'General Support Request',
};

function generateTicketNumber() {
  const ymd = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomInt(1000, 9999);
  return `TKT-${ymd}-${rand}`;
}

export class SupportService {
  async createTicket(user, payload) {
    const resolvedHubId =
      payload.hubId || (await supportRepository.findUserAssignedHubId(user.id));

    const subject =
      payload.subject && payload.subject.trim().length > 0
        ? payload.subject.trim()
        : CATEGORY_DEFAULT_SUBJECTS[payload.category] || 'Support Request';

    return supportRepository.create({
      ticketNumber: generateTicketNumber(),
      userId: user.id,
      hubId: resolvedHubId || null,
      category: payload.category || 'OTHER',
      referenceCode: payload.referenceCode?.trim() || null,
      subject,
      description: payload.description.trim(),
      status: 'OPEN',
    });
  }

  async listMyTickets(user, query) {
    return supportRepository.listForUser(user.id, {
      page: query.page,
      limit: query.limit,
      status: query.status || null,
    });
  }

  async listAdminTickets(query, actor) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.DISPUTE.VIEW,
      resource: 'SUPPORT_TICKET',
      hubId: query.hubId || null,
    });

    const roles = Array.isArray(actor?.roles) ? actor.roles : [];
    const effectiveRole =
      actor?.activeRole ||
      (roles.includes('SUPER_ADMIN')
        ? 'SUPER_ADMIN'
        : roles.includes('ADMIN')
          ? 'ADMIN'
          : roles[0]);

    let allowedHubIds = null;
    if (effectiveRole === 'HUB_MANAGER' || effectiveRole === 'STORE_OPERATOR') {
      allowedHubIds = (actor.staffAssignments || [])
        .filter((s) => s.isActive)
        .map((s) => s.hubId);
      if (query.hubId && !allowedHubIds.includes(query.hubId)) {
        throw new ForbiddenError(
          ACTIONS.DISPUTE.VIEW,
          'SUPPORT_TICKET',
          'You do not have access to this hub.'
        );
      }
    }

    return supportRepository.listForAdmin({
      page: query.page,
      limit: query.limit,
      status: query.status || null,
      category: query.category || null,
      hubId: query.hubId || null,
      allowedHubIds,
      search: query.search || null,
    });
  }

  async updateAdminTicket(ticketId, body, actor) {
    const existing = await supportRepository.findById(ticketId);
    if (!existing) {
      throw new NotFoundError('Support ticket not found.');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.DISPUTE.RESOLVE,
      resource: 'SUPPORT_TICKET',
      hubId: existing.hubId || null,
    });

    return supportRepository.updateTicketWithNotification({
      ticketId,
      existingTicket: existing,
      status: body.status,
      adminNotes: body.adminNotes,
      actorId: actor.id,
    });
  }
}

export const supportService = new SupportService();
