import { prisma } from '../../core/database/prisma.js';

export class WaitlistRepository {
  /**
   * Inserts or updates a waitlist entry keyed by (phone, role) so duplicate
   * submissions update the city/consent smoothly instead of failing.
   */
  async upsertEntry({ role, phone, city, consent, source }) {
    return prisma.waitlistEntry.upsert({
      where: {
        phone_role: { phone, role },
      },
      update: {
        city,
        consent,
        source,
      },
      create: {
        role,
        phone,
        city,
        consent,
        source,
      },
    });
  }

  async listEntries({ page, limit, role, search }) {
    const where = {
      ...(role ? { role } : {}),
      ...(search
        ? {
            OR: [
              { phone: { contains: search, mode: 'insensitive' } },
              { city: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      prisma.waitlistEntry.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.waitlistEntry.count({ where }),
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

export const waitlistRepository = new WaitlistRepository();
