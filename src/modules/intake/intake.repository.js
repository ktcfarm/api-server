import { prisma } from '../../core/database/prisma.js';

const TOKEN_INCLUDE = {
  hub: {
    select: {
      id: true,
      code: true,
      name: true,
      translations: true,
      cityOrTown: true,
      district: true,
      state: true,
    },
  },
  farmer: {
    select: {
      id: true,
      name: true,
      phone: true,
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
  cropVariety: {
    select: {
      id: true,
      slug: true,
      name: true,
      translations: true,
      unitConversions: true,
      gradeSpecs: true,
      crop: {
        select: {
          id: true,
          slug: true,
          name: true,
          translations: true,
          baseUnit: true,
          unitConversions: true,
          metadata: true,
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
};

const GRN_INCLUDE = {
  hub: {
    select: {
      id: true,
      code: true,
      name: true,
      cityOrTown: true,
      district: true,
    },
  },
  farmer: {
    select: {
      id: true,
      name: true,
      phone: true,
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
  supplyToken: {
    select: {
      id: true,
      tokenNumber: true,
      vehicleType: true,
      vehicleNumber: true,
      slotDate: true,
      slotStartTime: true,
    },
  },
  operator: {
    select: {
      id: true,
      name: true,
    },
  },
  farmerPayouts: {
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: {
      id: true,
      payoutNumber: true,
      status: true,
      amount: true,
      utrOrTransactionRef: true,
    },
  },
};

export class IntakeRepository {
  async listTokens(filters = {}) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const where = {};
    if (filters.hubId) {
      where.hubId = filters.hubId;
    } else if (Array.isArray(filters.scopedHubIds)) {
      where.hubId = { in: filters.scopedHubIds };
    }
    if (filters.status && filters.status !== 'ALL') {
      if (filters.status === 'COMPLETED') {
        where.status = 'GRN_ISSUED';
      } else if (filters.status === 'NO_SHOW') {
        where.status = 'EXPIRED';
      } else {
        where.status = filters.status;
      }
    }
    if (filters.slotDate) {
      where.slotDate = new Date(`${filters.slotDate}T00:00:00.000Z`);
    }
    if (filters.search) {
      const q = String(filters.search).trim();
      where.OR = [
        { tokenNumber: { contains: q, mode: 'insensitive' } },
        { vehicleNumber: { contains: q, mode: 'insensitive' } },
        { farmer: { name: { contains: q, mode: 'insensitive' } } },
        { farmer: { phone: { contains: q, mode: 'insensitive' } } },
        { cropVariety: { name: { contains: q, mode: 'insensitive' } } },
        { cropVariety: { crop: { name: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.supplyToken.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ slotDate: 'desc' }, { createdAt: 'desc' }],
        relationLoadStrategy: 'join',
        include: TOKEN_INCLUDE,
      }),
      prisma.supplyToken.count({ where }),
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

  async listGrns(filters = {}) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const where = {};
    if (filters.hubId) {
      where.hubId = filters.hubId;
    } else if (Array.isArray(filters.scopedHubIds)) {
      where.hubId = { in: filters.scopedHubIds };
    }
    if (filters.paymentStatus && filters.paymentStatus !== 'ALL') {
      where.paymentStatus = filters.paymentStatus;
    }
    if (filters.search) {
      const q = String(filters.search).trim();
      where.OR = [
        { grnNumber: { contains: q, mode: 'insensitive' } },
        { supplyToken: { tokenNumber: { contains: q, mode: 'insensitive' } } },
        { farmer: { name: { contains: q, mode: 'insensitive' } } },
        { farmer: { phone: { contains: q, mode: 'insensitive' } } },
        { cropVariety: { name: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      prisma.goodsReceiptNote.findMany({
        where,
        skip,
        take: limit,
        orderBy: { issuedAt: 'desc' },
        relationLoadStrategy: 'join',
        include: GRN_INCLUDE,
      }),
      prisma.goodsReceiptNote.count({ where }),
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

  async findTokenForGrn(tokenId) {
    return prisma.supplyToken.findUnique({
      where: { id: tokenId },
      relationLoadStrategy: 'join',
      include: {
        ...TOKEN_INCLUDE,
        farmer: {
          select: {
            id: true,
            name: true,
            phone: true,
            farmerProfile: {
              select: {
                village: true,
                district: true,
                state: true,
                kycStatus: true,
              },
            },
            bankAccounts: {
              orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
              take: 3,
            },
          },
        },
      },
    });
  }

  async findReferenceSellRate({ hubId, cropVarietyId, gradeCode }) {
    const rates = await prisma.mandiRate.findMany({
      where: {
        cropVarietyId,
        status: 'PUBLISHED',
        OR: [{ hubId }, { hubId: null }],
      },
      orderBy: [{ rateDate: 'desc' }, { updatedAt: 'desc' }],
      take: 10,
    });

    const target = String(gradeCode || 'GRADE_A').toUpperCase();
    return (
      rates.find(
        (r) =>
          r.hubId === hubId &&
          String(r.gradeCode || r.grade || '').toUpperCase() === target
      ) ||
      rates.find(
        (r) =>
          r.hubId === null &&
          String(r.gradeCode || r.grade || '').toUpperCase() === target
      ) ||
      rates.find((r) => r.hubId === hubId) ||
      rates[0] ||
      null
    );
  }

  async issueGrnAtomic({
    tokenId,
    hubId,
    farmerId,
    cropVarietyId,
    assignedGrade,
    gradeCode,
    grnData,
    inventorySellPricePerKg,
    harvestLotData,
    payoutData,
    notificationData,
    auditData,
  }) {
    return prisma.$transaction(
      async (tx) => {
        const freshToken = await tx.supplyToken.findUnique({
          where: { id: tokenId },
          include: { goodsReceiptNote: { select: { id: true, grnNumber: true } } },
        });
        if (!freshToken) {
          throw new Error('TOKEN_NOT_FOUND');
        }
        if (
          freshToken.status === 'GRN_ISSUED' ||
          freshToken.status === 'COMPLETED' ||
          freshToken.goodsReceiptNote
        ) {
          throw new Error('TOKEN_ALREADY_COMPLETED');
        }

        const grn = await tx.goodsReceiptNote.create({
          data: grnData,
        });

        await tx.supplyToken.update({
          where: { id: tokenId },
          data: { status: 'GRN_ISSUED' },
        });

        if (freshToken.produceListingId) {
          await tx.produceListing.update({
            where: { id: freshToken.produceListingId },
            data: { status: 'COMPLETED' },
          });
        }

        const inventory = await tx.hubInventory.upsert({
          where: {
            hubId_cropVarietyId_grade: {
              hubId,
              cropVarietyId,
              grade: assignedGrade,
            },
          },
          update: {
            availableQty: { increment: grnData.netBillableWeight },
            baseSellingPricePerUnit: inventorySellPricePerKg,
          },
          create: {
            hubId,
            cropVarietyId,
            grade: assignedGrade,
            unit: 'KG',
            availableQty: grnData.netBillableWeight,
            reservedQty: 0,
            baseSellingPricePerUnit: inventorySellPricePerKg,
          },
        });

        await tx.inventoryLedger.create({
          data: {
            hubId,
            cropVarietyId,
            grade: assignedGrade,
            transactionType: 'GRN_IN',
            quantity: grnData.netBillableWeight,
            unit: 'KG',
            balanceAfter: inventory.availableQty,
            grnId: grn.id,
            operatorUserId: grnData.operatorUserId,
            notes: `Inbound procurement GRN ${grn.grnNumber} (${gradeCode})`,
          },
        });

        const harvestLot = await tx.harvestLot.create({
          data: {
            ...harvestLotData,
            grnId: grn.id,
          },
        });

        const payout = await tx.farmerPayout.create({
          data: {
            ...payoutData,
            grnId: grn.id,
          },
        });

        await tx.notification.create({
          data: notificationData(grn.grnNumber),
        });

        await tx.auditLog.create({
          data: {
            ...auditData,
            entityId: grn.id,
            newValue: {
              ...(auditData.newValue || {}),
              grnNumber: grn.grnNumber,
              payoutNumber: payout.payoutNumber,
              lotCode: harvestLot.lotCode,
            },
          },
        });

        return {
          grn,
          harvestLot,
          payout,
          inventory,
        };
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }
}

export const intakeRepository = new IntakeRepository();
