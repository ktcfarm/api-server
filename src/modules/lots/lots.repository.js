import { prisma } from '../../core/database/prisma.js';

const LOT_INCLUDE = {
  hub: {
    select: {
      id: true,
      code: true,
      name: true,
      translations: true,
      cityOrTown: true,
      district: true,
      state: true,
      latitude: true,
      longitude: true,
      isActive: true,
    },
  },
  cropVariety: {
    select: {
      id: true,
      slug: true,
      name: true,
      translations: true,
      gradeSpecs: true,
      imageUrl: true,
      crop: {
        select: {
          id: true,
          slug: true,
          name: true,
          translations: true,
          baseUnit: true,
        },
      },
    },
  },
  farmer: {
    select: {
      id: true,
      name: true,
      phone: true,
      avatarKey: true,
      farmerProfile: {
        select: {
          village: true,
          tehsilOrBlock: true,
          district: true,
          state: true,
          kycStatus: true,
        },
      },
    },
  },
  approvedBy: {
    select: {
      id: true,
      name: true,
    },
  },
};

export class LotsRepository {
  async findById(id, tx = null) {
    return (tx || prisma).harvestLot.findUnique({
      where: { id },
      relationLoadStrategy: 'join',
      include: LOT_INCLUDE,
    });
  }

  async findByLotCode(lotCode, tx = null) {
    return (tx || prisma).harvestLot.findUnique({
      where: { lotCode },
    });
  }

  async create(data, tx = null) {
    return (tx || prisma).harvestLot.create({
      data: {
        lotCode: data.lotCode,
        cropVarietyId: data.cropVarietyId,
        hubId: data.hubId,
        farmerId: data.farmerId ?? null,
        grnId: data.grnId ?? null,
        farmerDisplayName: data.farmerDisplayName ?? null,
        gradeCode: data.gradeCode || 'GRADE_A',
        unit: data.unit || 'KG',
        availableQty: data.availableQty ?? 0,
        reservedQty: data.reservedQty ?? 0,
        pricePerUnit: data.pricePerUnit,
        strikePricePerUnit: data.strikePricePerUnit ?? null,
        moisturePercent: data.moisturePercent ?? null,
        harvestedAt: data.harvestedAt || new Date(),
        isVerifiedLot: data.isVerifiedLot ?? false,
        approvalStatus: data.approvalStatus || 'PENDING',
        approvedById: data.approvedById ?? null,
        approvedAt: data.approvedAt ?? null,
        metadata: data.metadata ?? null,
      },
      relationLoadStrategy: 'join',
      include: LOT_INCLUDE,
    });
  }

  async update(id, data, tx = null) {
    return (tx || prisma).harvestLot.update({
      where: { id },
      data,
      relationLoadStrategy: 'join',
      include: LOT_INCLUDE,
    });
  }

  async listLots(filters = {}) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const where = {};
    if (filters.cropVarietyId) {
      where.cropVarietyId = filters.cropVarietyId;
    }
    if (filters.hubId) {
      where.hubId = filters.hubId;
    } else if (Array.isArray(filters.scopedHubIds)) {
      where.hubId = { in: filters.scopedHubIds };
    }
    if (filters.approvalStatus) {
      where.approvalStatus = filters.approvalStatus;
    }
    if (filters.search) {
      const q = String(filters.search).trim();
      where.OR = [
        { lotCode: { contains: q, mode: 'insensitive' } },
        { farmerDisplayName: { contains: q, mode: 'insensitive' } },
        { cropVariety: { name: { contains: q, mode: 'insensitive' } } },
        { hub: { name: { contains: q, mode: 'insensitive' } } },
        { hub: { code: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.harvestLot.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ createdAt: 'desc' }],
        relationLoadStrategy: 'join',
        include: LOT_INCLUDE,
      }),
      prisma.harvestLot.count({ where }),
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

  async findApprovedLotsByVariety(cropVarietyId) {
    return prisma.harvestLot.findMany({
      where: {
        cropVarietyId,
        approvalStatus: 'APPROVED',
        availableQty: { gt: 0 },
        hub: { isActive: true },
      },
      orderBy: [{ isVerifiedLot: 'desc' }, { harvestedAt: 'desc' }, { pricePerUnit: 'asc' }],
      relationLoadStrategy: 'join',
      include: {
        hub: {
          select: {
            id: true,
            code: true,
            name: true,
            translations: true,
            cityOrTown: true,
            district: true,
            state: true,
            latitude: true,
            longitude: true,
          },
        },
        farmer: {
          select: {
            id: true,
            name: true,
            phone: true,
            avatarKey: true,
            farmerProfile: {
              select: {
                village: true,
                district: true,
                state: true,
                kycStatus: true,
              },
            },
          },
        },
      },
    });
  }
}

export const lotsRepository = new LotsRepository();
