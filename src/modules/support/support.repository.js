import { prisma } from '../../core/database/prisma.js';

const TICKET_INCLUDE = {
  user: {
    select: {
      id: true,
      name: true,
      phone: true,
      email: true,
    },
  },
  hub: {
    select: {
      id: true,
      code: true,
      name: true,
      cityOrTown: true,
    },
  },
  resolvedBy: {
    select: {
      id: true,
      name: true,
    },
  },
};

export class SupportRepository {
  async create(data) {
    return prisma.supportTicket.create({
      data,
      relationLoadStrategy: 'join',
      include: TICKET_INCLUDE,
    });
  }

  async findById(id) {
    return prisma.supportTicket.findUnique({
      where: { id },
      relationLoadStrategy: 'join',
      include: TICKET_INCLUDE,
    });
  }

  async findUserAssignedHubId(userId) {
    const profile = await prisma.farmerProfile.findUnique({
      where: { userId },
      select: { assignedHubId: true },
    });
    return profile?.assignedHubId || null;
  }

  async listForUser(userId, { page = 1, limit = 20, status = null } = {}) {
    const skip = (page - 1) * limit;
    const where = {
      userId,
      ...(status ? { status } : {}),
    };

    const [items, total] = await Promise.all([
      prisma.supportTicket.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }],
        relationLoadStrategy: 'join',
        include: TICKET_INCLUDE,
      }),
      prisma.supportTicket.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async listForAdmin({
    page = 1,
    limit = 20,
    status = null,
    category = null,
    hubId = null,
    allowedHubIds = null,
    search = null,
  } = {}) {
    const skip = (page - 1) * limit;

    const hubFilter =
      hubId != null
        ? { hubId }
        : Array.isArray(allowedHubIds)
          ? { hubId: { in: allowedHubIds } }
          : {};

    const where = {
      ...hubFilter,
      ...(status ? { status } : {}),
      ...(category ? { category } : {}),
      ...(search
        ? {
            OR: [
              { ticketNumber: { contains: search, mode: 'insensitive' } },
              { subject: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
              { referenceCode: { contains: search, mode: 'insensitive' } },
              { user: { name: { contains: search, mode: 'insensitive' } } },
              { user: { phone: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const summaryBaseWhere = { ...hubFilter };

    const [items, total, openCount, inProgressCount, resolvedCount, totalCount] =
      await Promise.all([
        prisma.supportTicket.findMany({
          where,
          skip,
          take: limit,
          orderBy: [{ createdAt: 'desc' }],
          relationLoadStrategy: 'join',
          include: TICKET_INCLUDE,
        }),
        prisma.supportTicket.count({ where }),
        prisma.supportTicket.count({ where: { ...summaryBaseWhere, status: 'OPEN' } }),
        prisma.supportTicket.count({
          where: { ...summaryBaseWhere, status: 'IN_PROGRESS' },
        }),
        prisma.supportTicket.count({
          where: { ...summaryBaseWhere, status: 'RESOLVED' },
        }),
        prisma.supportTicket.count({ where: summaryBaseWhere }),
      ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      summary: {
        openCount,
        inProgressCount,
        resolvedCount,
        totalCount,
      },
    };
  }

  async updateTicketWithNotification({
    ticketId,
    existingTicket,
    status,
    adminNotes,
    actorId,
  }) {
    return prisma.$transaction(
      async (tx) => {
        const isResolvedOrClosed = status === 'RESOLVED' || status === 'CLOSED';
        const updated = await tx.supportTicket.update({
          where: { id: ticketId },
          data: {
            status,
            ...(adminNotes !== undefined ? { adminNotes } : {}),
            ...(isResolvedOrClosed ? { resolvedByUserId: actorId } : {}),
          },
          relationLoadStrategy: 'join',
          include: TICKET_INCLUDE,
        });

        if (status === 'RESOLVED' && existingTicket.status !== 'RESOLVED') {
          await tx.notification.create({
            data: {
              userId: existingTicket.userId,
              type: 'GENERAL',
              title: `Ticket ${existingTicket.ticketNumber} Resolved`,
              body: adminNotes
                ? `Your support issue has been resolved: ${adminNotes}`
                : `Your support ticket ${existingTicket.ticketNumber} has been marked resolved by KTC Support.`,
              data: {
                ticketId: existingTicket.id,
                ticketNumber: existingTicket.ticketNumber,
                status: 'RESOLVED',
              },
            },
          });
        }

        await tx.auditLog.create({
          data: {
            actorUserId: actorId,
            action: 'SUPPORT_TICKET_UPDATED',
            entityType: 'SUPPORT_TICKET',
            entityId: ticketId,
            oldValue: {
              status: existingTicket.status,
              adminNotes: existingTicket.adminNotes,
            },
            newValue: {
              status,
              adminNotes: updated.adminNotes,
            },
          },
        });

        return updated;
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }
}

export const supportRepository = new SupportRepository();
