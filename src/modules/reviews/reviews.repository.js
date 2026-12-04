import { prisma } from '../../core/database/prisma.js';

const REVIEW_INCLUDE = {
  buyer: {
    select: {
      id: true,
      name: true,
      buyerProfile: {
        select: {
          businessName: true,
          businessType: true,
          city: true,
        },
      },
    },
  },
  cropVariety: {
    select: {
      id: true,
      name: true,
      slug: true,
    },
  },
  harvestLot: {
    select: {
      id: true,
      lotCode: true,
      gradeCode: true,
    },
  },
  order: {
    select: {
      id: true,
      orderNumber: true,
    },
  },
};

export class ReviewsRepository {
  async findById(id) {
    return prisma.productReview.findUnique({
      where: { id },
      relationLoadStrategy: 'join',
      include: REVIEW_INCLUDE,
    });
  }

  async create(data) {
    return prisma.productReview.create({
      data: {
        cropVarietyId: data.cropVarietyId,
        harvestLotId: data.harvestLotId ?? null,
        buyerId: data.buyerId,
        orderId: data.orderId ?? null,
        orderItemId: data.orderItemId ?? null,
        rating: data.rating,
        title: data.title ?? null,
        comment: data.comment,
        highlights: Array.isArray(data.highlights) ? data.highlights : [],
        auditMetrics: data.auditMetrics ?? null,
        photoUrls: Array.isArray(data.photoUrls) ? data.photoUrls : [],
        isVerifiedBuyer: Boolean(data.isVerifiedBuyer),
        isRepeatBuyer: Boolean(data.isRepeatBuyer),
        publishPublic: data.publishPublic !== false,
        moderationStatus: data.moderationStatus || 'PENDING',
        metadata: data.metadata ?? null,
      },
      relationLoadStrategy: 'join',
      include: REVIEW_INCLUDE,
    });
  }

  async moderate(id, data) {
    return prisma.productReview.update({
      where: { id },
      data: {
        moderationStatus: data.moderationStatus,
        moderationNotes: data.moderationNotes ?? null,
        moderatedById: data.moderatedById,
        moderatedAt: new Date(),
      },
      relationLoadStrategy: 'join',
      include: REVIEW_INCLUDE,
    });
  }

  async saveReportMetadata(id, { metadata, nextModerationStatus }) {
    return prisma.productReview.update({
      where: { id },
      data: {
        metadata,
        ...(nextModerationStatus ? { moderationStatus: nextModerationStatus } : {}),
      },
      select: {
        id: true,
        moderationStatus: true,
        metadata: true,
      },
    });
  }

  async listAdminReviews(filters = {}) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const where = {};
    if (filters.cropVarietyId) {
      where.cropVarietyId = filters.cropVarietyId;
    }
    if (filters.moderationStatus) {
      where.moderationStatus = filters.moderationStatus;
    }
    if (filters.rating) {
      where.rating = Number(filters.rating);
    }
    if (filters.search) {
      const q = String(filters.search).trim();
      where.OR = [
        { comment: { contains: q, mode: 'insensitive' } },
        { buyer: { name: { contains: q, mode: 'insensitive' } } },
        { cropVariety: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.productReview.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }],
        relationLoadStrategy: 'join',
        include: REVIEW_INCLUDE,
      }),
      prisma.productReview.count({ where }),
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

  async findApprovedReviewsForVariety(cropVarietyId, take = 50) {
    return prisma.productReview.findMany({
      where: {
        cropVarietyId,
        publishPublic: true,
        moderationStatus: 'APPROVED',
      },
      orderBy: [{ isVerifiedBuyer: 'desc' }, { createdAt: 'desc' }],
      take,
      relationLoadStrategy: 'join',
      include: {
        buyer: {
          select: {
            id: true,
            name: true,
            buyerProfile: {
              select: {
                businessName: true,
                businessType: true,
                city: true,
              },
            },
          },
        },
        harvestLot: {
          select: {
            id: true,
            lotCode: true,
            gradeCode: true,
          },
        },
        order: {
          select: {
            id: true,
            orderNumber: true,
          },
        },
      },
    });
  }

  async countDeliveredBuyerOrdersForVariety(buyerId, cropVarietyId) {
    return prisma.order.count({
      where: {
        buyerId,
        status: 'DELIVERED',
        items: {
          some: { cropVarietyId },
        },
      },
    });
  }

  async findVerifiedOrderForBuyer(buyerId, orderId, cropVarietyId) {
    return prisma.order.findFirst({
      where: {
        id: orderId,
        buyerId,
        items: {
          some: { cropVarietyId },
        },
      },
      relationLoadStrategy: 'join',
      include: {
        items: {
          where: { cropVarietyId },
          take: 1,
        },
      },
    });
  }
}

export const reviewsRepository = new ReviewsRepository();
