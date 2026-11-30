import { prisma } from '../../core/database/prisma.js';

export class MarketplaceRepository {
  async findActivePublishedRatesForVarieties({
    varietyIds = [],
    hubId = null,
    asOfDate,
  }) {
    if (!Array.isArray(varietyIds) || varietyIds.length === 0) {
      return [];
    }

    return prisma.mandiRate.findMany({
      where: {
        cropVarietyId: { in: varietyIds },
        ...(hubId ? { OR: [{ hubId }, { hubId: null }] } : { hubId: null }),
        status: 'PUBLISHED',
        isProcurementActive: true,
        rateDate: { lte: asOfDate },
      },
      orderBy: [{ rateDate: 'desc' }, { updatedAt: 'desc' }],
      select: {
        id: true,
        hubId: true,
        cropVarietyId: true,
        gradeCode: true,
        rateDate: true,
        consumerSellRate: true,
        bulkTiers: true,
        unit: true,
        trend: true,
        apmcDelta: true,
      },
    });
  }

  async findTopPublishedTickerRates({
    hubId = null,
    asOfDate,
    take = 40,
  }) {
    return prisma.mandiRate.findMany({
      where: {
        ...(hubId ? { OR: [{ hubId }, { hubId: null }] } : { hubId: null }),
        status: 'PUBLISHED',
        isProcurementActive: true,
        rateDate: { lte: asOfDate },
        cropVariety: {
          isActive: true,
          crop: {
            isActive: true,
            category: { isActive: true },
          },
        },
      },
      take,
      orderBy: [{ rateDate: 'desc' }, { publishedAt: 'desc' }, { updatedAt: 'desc' }],
      relationLoadStrategy: 'join',
      select: {
        id: true,
        hubId: true,
        cropVarietyId: true,
        gradeCode: true,
        rateDate: true,
        consumerSellRate: true,
        unit: true,
        trend: true,
        apmcDelta: true,
        cropVariety: {
          select: {
            id: true,
            slug: true,
            name: true,
            translations: true,
            imageUrl: true,
            crop: {
              select: {
                id: true,
                name: true,
                translations: true,
                imageUrl: true,
              },
            },
          },
        },
      },
    });
  }

  async findHubInventoriesForVarieties({ varietyIds = [], hubId = null }) {
    if (!hubId || !Array.isArray(varietyIds) || varietyIds.length === 0) {
      return [];
    }

    return prisma.hubInventory.findMany({
      where: {
        hubId,
        cropVarietyId: { in: varietyIds },
      },
      select: {
        cropVarietyId: true,
        grade: true,
        unit: true,
        availableQty: true,
      },
    });
  }
}

export const marketplaceRepository = new MarketplaceRepository();
