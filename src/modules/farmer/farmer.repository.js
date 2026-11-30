import { prisma } from '../../core/database/prisma.js';

export class FarmerRepository {
  async findFarmerHubContext(userId) {
    const [farmerProfile, farmAddress] = await Promise.all([
      prisma.farmerProfile.findUnique({
        where: { userId },
        relationLoadStrategy: 'join',
        include: {
          assignedHub: {
            select: {
              id: true,
              code: true,
              name: true,
              translations: true,
              addressLine: true,
              cityOrTown: true,
              district: true,
              state: true,
              pinCode: true,
              contactPhone: true,
              latitude: true,
              longitude: true,
              operatingHours: true,
              isActive: true,
            },
          },
        },
      }),
      prisma.address.findFirst({
        where: { userId, label: 'FARM' },
        orderBy: { updatedAt: 'desc' },
      }),
    ]);

    return { farmerProfile, farmAddress };
  }

  async findFirstActiveHub() {
    return prisma.ktsHub.findFirst({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        translations: true,
        addressLine: true,
        cityOrTown: true,
        district: true,
        state: true,
        pinCode: true,
        contactPhone: true,
        latitude: true,
        longitude: true,
        operatingHours: true,
        isActive: true,
      },
    });
  }

  async findActiveProcurementRates({ hubId = null, asOfDate }) {
    return prisma.mandiRate.findMany({
      where: {
        ...(hubId ? { OR: [{ hubId }, { hubId: null }] } : { hubId: null }),
        status: 'PUBLISHED',
        isProcurementActive: true,
        farmerBuyRate: { gt: 0 },
        rateDate: { lte: asOfDate },
        cropVariety: {
          isActive: true,
          crop: {
            isActive: true,
            category: { isActive: true },
          },
        },
      },
      orderBy: [{ rateDate: 'desc' }, { updatedAt: 'desc' }],
      relationLoadStrategy: 'join',
      include: {
        cropVariety: {
          include: {
            crop: {
              include: {
                category: {
                  select: {
                    id: true,
                    slug: true,
                    name: true,
                    translations: true,
                    displayOrder: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  }

  async countBookedSlots({ hubId, startDate, endDate }) {
    return prisma.supplyToken.groupBy({
      by: ['slotDate', 'slotStartTime'],
      where: {
        hubId,
        slotDate: { gte: startDate, lte: endDate },
        status: { in: ['BOOKED', 'ARRIVED', 'WEIGHED'] },
      },
      _count: { _all: true },
    });
  }

  async listSupplyTokens(farmerId, { statuses = null, page = 1, limit = 30 }) {
    const skip = (page - 1) * limit;
    const where = {
      farmerId,
      ...(Array.isArray(statuses) && statuses.length > 0 && {
        status: { in: statuses },
      }),
    };

    const [items, total] = await Promise.all([
      prisma.supplyToken.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ slotDate: 'desc' }, { createdAt: 'desc' }],
        relationLoadStrategy: 'join',
        include: {
          hub: {
            select: {
              id: true,
              code: true,
              name: true,
              translations: true,
              addressLine: true,
              cityOrTown: true,
              district: true,
              state: true,
              pinCode: true,
              contactPhone: true,
              latitude: true,
              longitude: true,
            },
          },
          cropVariety: {
            select: {
              id: true,
              slug: true,
              name: true,
              translations: true,
              imageUrl: true,
              gradeSpecs: true,
              crop: {
                select: {
                  id: true,
                  slug: true,
                  name: true,
                  translations: true,
                  baseUnit: true,
                  imageUrl: true,
                },
              },
            },
          },
          goodsReceiptNote: {
            select: {
              id: true,
              grnNumber: true,
              netBillableWeight: true,
              netPayableAmount: true,
              paymentStatus: true,
              issuedAt: true,
            },
          },
          produceListing: {
            select: {
              id: true,
              photos: true,
            },
          },
        },
      }),
      prisma.supplyToken.count({ where }),
    ]);

    await Promise.all([
      this.hydrateMissingHubCoordinates(items.map((t) => t.hub).filter(Boolean)),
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

  async hydrateMissingHubCoordinates(hubs) {
    const missingIds = Array.from(
      new Set(
        hubs
          .filter((h) => h?.id && (h.latitude == null || h.longitude == null))
          .map((h) => h.id)
      )
    );
    if (missingIds.length === 0) return;

    const rows = await prisma.$queryRaw`
      SELECT
        id,
        ST_Y(location::geometry) AS lat,
        ST_X(location::geometry) AS lng
      FROM "KtsHub"
      WHERE id = ANY(${missingIds}::text[])
        AND location IS NOT NULL
    `;
    const coordMap = new Map(rows.map((r) => [r.id, r]));
    for (const hub of hubs) {
      const coords = coordMap.get(hub.id);
      if (coords) {
        if (hub.latitude == null && coords.lat != null) {
          hub.latitude = coords.lat;
        }
        if (hub.longitude == null && coords.lng != null) {
          hub.longitude = coords.lng;
        }
      }
    }
  }

  async findSupplyTokenByIdForFarmer(id, farmerId) {
    return prisma.supplyToken.findFirst({
      where: {
        OR: [{ id }, { tokenNumber: id }],
        farmerId,
      },
      relationLoadStrategy: 'join',
      include: {
        hub: true,
        cropVariety: { include: { crop: true } },
        goodsReceiptNote: true,
      },
    });
  }

  async createSupplyTokenAtomic({ listingData, tokenData, maxCapacity }) {
    return prisma.$transaction(
      async (tx) => {
        const existingBooked = await tx.supplyToken.count({
          where: {
            hubId: tokenData.hubId,
            slotDate: tokenData.slotDate,
            slotStartTime: tokenData.slotStartTime,
            status: { in: ['BOOKED', 'ARRIVED', 'WEIGHED'] },
          },
        });

        if (existingBooked >= maxCapacity) {
          throw new Error('SLOT_CAPACITY_FULL');
        }

        let produceListingId = null;
        if (listingData) {
          const listing = await tx.produceListing.create({
            data: listingData,
          });
          produceListingId = listing.id;
        }

        return tx.supplyToken.create({
          data: {
            ...tokenData,
            produceListingId,
          },
          relationLoadStrategy: 'join',
          include: {
            hub: {
              select: {
                id: true,
                code: true,
                name: true,
                translations: true,
                addressLine: true,
                cityOrTown: true,
                district: true,
                state: true,
                pinCode: true,
                latitude: true,
                longitude: true,
              },
            },
            cropVariety: {
              select: {
                id: true,
                slug: true,
                name: true,
                translations: true,
                imageUrl: true,
                gradeSpecs: true,
                crop: {
                  select: {
                    id: true,
                    slug: true,
                    name: true,
                    translations: true,
                    baseUnit: true,
                    imageUrl: true,
                  },
                },
              },
            },
            goodsReceiptNote: true,
            produceListing: {
              select: {
                id: true,
                photos: true,
              },
            },
          },
        });
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }

  async updateSupplyToken(id, data) {
    return prisma.supplyToken.update({
      where: { id },
      data,
      relationLoadStrategy: 'join',
      include: {
        hub: {
          select: {
            id: true,
            code: true,
            name: true,
            translations: true,
            addressLine: true,
            cityOrTown: true,
            district: true,
            state: true,
            pinCode: true,
            latitude: true,
            longitude: true,
          },
        },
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
        goodsReceiptNote: true,
      },
    });
  }

  async findFarmerPassbookData(farmerId, { page = 1, limit = 30 }) {
    const skip = (page - 1) * limit;

    const [payouts, total, settledAgg, pendingAgg, defaultBank] =
      await Promise.all([
        prisma.farmerPayout.findMany({
          where: { farmerId },
          skip,
          take: limit,
          orderBy: { createdAt: 'desc' },
          relationLoadStrategy: 'join',
          include: {
            grn: {
              include: {
                hub: {
                  select: {
                    id: true,
                    code: true,
                    name: true,
                    cityOrTown: true,
                    district: true,
                  },
                },
                supplyToken: {
                  select: {
                    id: true,
                    tokenNumber: true,
                  },
                },
                cropVariety: {
                  select: {
                    id: true,
                    name: true,
                    translations: true,
                    crop: {
                      select: {
                        id: true,
                        name: true,
                        translations: true,
                      },
                    },
                  },
                },
              },
            },
          },
        }),
        prisma.farmerPayout.count({ where: { farmerId } }),
        prisma.farmerPayout.aggregate({
          where: { farmerId, status: 'SUCCESS' },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        prisma.farmerPayout.aggregate({
          where: {
            farmerId,
            status: { in: ['INITIATED', 'PROCESSING'] },
          },
          _sum: { amount: true },
          _count: { _all: true },
        }),
        prisma.bankAccount.findFirst({
          where: { userId: farmerId },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
        }),
      ]);

    return {
      payouts,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      settledTotal: Number(settledAgg._sum.amount || 0),
      settledCount: settledAgg._count._all || 0,
      pendingTotal: Number(pendingAgg._sum.amount || 0),
      pendingCount: pendingAgg._count._all || 0,
      defaultBank,
    };
  }

  async findHubStaffFacilitator(hubId) {
    if (!hubId) return null;
    const assignments = await prisma.hubStaffAssignment.findMany({
      where: {
        hubId,
        isActive: true,
        role: { in: ['HUB_MANAGER', 'STORE_OPERATOR'] },
      },
      relationLoadStrategy: 'join',
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
          },
        },
      },
      take: 5,
    });
    const manager = assignments.find((a) => a.role === 'HUB_MANAGER');
    return manager || assignments[0] || null;
  }
}

export const farmerRepository = new FarmerRepository();
