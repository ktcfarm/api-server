import { prisma } from '../../core/database/prisma.js';

const FARMER_ADMIN_INCLUDE = {
  assignedHub: {
    select: {
      id: true,
      code: true,
      name: true,
      cityOrTown: true,
      district: true,
      state: true,
    },
  },
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      avatarKey: true,
      status: true,
      createdAt: true,
      documents: {
        where: { docType: 'AADHAAR' },
        orderBy: { updatedAt: 'desc' },
        take: 1,
      },
      bankAccounts: {
        orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        take: 3,
      },
      addresses: {
        where: { label: 'FARM' },
        orderBy: { updatedAt: 'desc' },
        take: 1,
      },
    },
  },
};

export class FarmersRepository {
  async listFarmers(filters = {}) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const where = {};
    if (filters.kycStatus) {
      where.kycStatus = filters.kycStatus;
    }
    if (filters.onboardingStep) {
      where.onboardingStep = filters.onboardingStep;
    }
    if (filters.assignedHubId) {
      where.assignedHubId = filters.assignedHubId;
    } else if (Array.isArray(filters.scopedHubIds)) {
      where.assignedHubId = { in: filters.scopedHubIds };
    }
    if (filters.search) {
      const q = String(filters.search).trim();
      where.OR = [
        { village: { contains: q, mode: 'insensitive' } },
        { district: { contains: q, mode: 'insensitive' } },
        { state: { contains: q, mode: 'insensitive' } },
        { pinCode: { contains: q, mode: 'insensitive' } },
        { user: { name: { contains: q, mode: 'insensitive' } } },
        { user: { phone: { contains: q, mode: 'insensitive' } } },
        { user: { email: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.farmerProfile.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ kycStatus: 'asc' }, { updatedAt: 'desc' }],
        relationLoadStrategy: 'join',
        include: FARMER_ADMIN_INCLUDE,
      }),
      prisma.farmerProfile.count({ where }),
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

  async findFarmerById(id) {
    return prisma.farmerProfile.findFirst({
      where: {
        OR: [{ id }, { userId: id }],
      },
      relationLoadStrategy: 'join',
      include: FARMER_ADMIN_INCLUDE,
    });
  }

  async updateKycStatus({
    farmerProfileId,
    userId,
    nextStatus,
    rejectionReason,
    assignedHubId,
    reviewerId,
    reviewerRole,
    oldStatus,
  }) {
    return prisma.$transaction(
      async (tx) => {
        const updatedProfile = await tx.farmerProfile.update({
          where: { id: farmerProfileId },
          data: {
            kycStatus: nextStatus,
            ...(nextStatus === 'VERIFIED' && {
              onboardingStep: 'COMPLETED',
            }),
            kycRejectionReason:
              nextStatus === 'REJECTED' ? rejectionReason : null,
            kycReviewedById: reviewerId,
            kycReviewedAt: new Date(),
            ...(assignedHubId !== undefined && {
              assignedHubId: assignedHubId || null,
            }),
          },
          relationLoadStrategy: 'join',
          include: FARMER_ADMIN_INCLUDE,
        });

        await tx.userDocument.updateMany({
          where: { userId, docType: 'AADHAAR' },
          data: {
            status: nextStatus,
            verifiedByUserId: reviewerId,
            verifiedAt: new Date(),
            rejectionReason:
              nextStatus === 'REJECTED' ? rejectionReason : null,
          },
        });

        if (nextStatus === 'VERIFIED') {
          await tx.bankAccount.updateMany({
            where: { userId, isDefault: true },
            data: { isVerified: true },
          });
        }

        await tx.auditLog.create({
          data: {
            actorUserId: reviewerId,
            actorRole: reviewerRole,
            action:
              nextStatus === 'VERIFIED'
                ? 'FARMER_KYC_VERIFIED'
                : 'FARMER_KYC_REJECTED',
            entityType: 'FarmerProfile',
            entityId: farmerProfileId,
            oldValue: { kycStatus: oldStatus },
            newValue: {
              kycStatus: nextStatus,
              assignedHubId: updatedProfile.assignedHubId,
              rejectionReason:
                nextStatus === 'REJECTED' ? rejectionReason : null,
            },
          },
        });

        await tx.notification.create({
          data: {
            userId,
            type: 'GENERAL',
            title:
              nextStatus === 'VERIFIED'
                ? 'Farmer e-KYC Approved'
                : 'Farmer e-KYC Requires Update',
            body:
              nextStatus === 'VERIFIED'
                ? 'Your KTC farmer profile is now verified for instant supply token booking and mandi settlements.'
                : `Your e-KYC review needs attention: ${rejectionReason}`,
            data: {
              kycStatus: nextStatus,
              assignedHubId: updatedProfile.assignedHubId,
            },
          },
        });

        return updatedProfile;
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }
}

export const farmersRepository = new FarmersRepository();
