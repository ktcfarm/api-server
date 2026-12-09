import { prisma } from '../../core/database/prisma.js';
import { extractIdentifierCandidates } from '../auth/auth.utils.js';

export class AccountDeletionRepository {
  async createWebRequest({ identifier, reason }) {
    const candidates = extractIdentifierCandidates(identifier);
    const matchingUser = await prisma.user.findFirst({
      where: {
        status: 'ACTIVE',
        OR: [{ email: { in: candidates } }, { phone: { in: candidates } }],
      },
      select: { id: true },
    });

    return prisma.accountDeletionRequest.create({
      data: {
        userId: matchingUser?.id || null,
        identifier,
        reason: reason || null,
        source: 'web',
        status: 'PENDING',
      },
    });
  }

  async listRequests({ page, limit, status }) {
    const where = status ? { status } : {};
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      prisma.accountDeletionRequest.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.accountDeletionRequest.count({ where }),
    ]);

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }
}

export const accountDeletionRepository = new AccountDeletionRepository();
