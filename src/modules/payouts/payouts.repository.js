import { prisma } from '../../core/database/prisma.js';

const PAYOUT_INCLUDE = {
  farmer: {
    select: {
      id: true,
      name: true,
      phone: true,
    },
  },
  bankAccount: {
    select: {
      id: true,
      accountHolderName: true,
      bankName: true,
      accountNumber: true,
      ifscCode: true,
      upiVpa: true,
      payoutChannel: true,
      isVerified: true,
    },
  },
  approvedBy: {
    select: {
      id: true,
      name: true,
    },
  },
  grn: {
    select: {
      id: true,
      grnNumber: true,
      hubId: true,
      netBillableWeight: true,
      netPayableAmount: true,
      paymentStatus: true,
      issuedAt: true,
      hub: {
        select: {
          id: true,
          code: true,
          name: true,
          district: true,
        },
      },
      cropVariety: {
        select: {
          id: true,
          name: true,
          crop: {
            select: {
              id: true,
              name: true,
            },
          },
        },
      },
      supplyToken: {
        select: {
          id: true,
          tokenNumber: true,
        },
      },
    },
  },
};

export class PayoutsRepository {
  async listPayouts(filters = {}) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const where = {};
    if (filters.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }
    if (filters.hubId) {
      where.grn = { hubId: filters.hubId };
    } else if (Array.isArray(filters.scopedHubIds)) {
      where.grn = { hubId: { in: filters.scopedHubIds } };
    }
    const searchQuery = String(filters.search || '').trim();
    if (searchQuery) {
      where.OR = [
        { payoutNumber: { contains: searchQuery, mode: 'insensitive' } },
        { utrOrTransactionRef: { contains: searchQuery, mode: 'insensitive' } },
        { farmer: { name: { contains: searchQuery, mode: 'insensitive' } } },
        { farmer: { phone: { contains: searchQuery, mode: 'insensitive' } } },
        { grn: { grnNumber: { contains: searchQuery, mode: 'insensitive' } } },
      ];
    }

    const baseHubScope = filters.hubId
      ? { grn: { hubId: filters.hubId } }
      : Array.isArray(filters.scopedHubIds)
        ? { grn: { hubId: { in: filters.scopedHubIds } } }
        : {};

    const [items, total, pendingAgg, settledAgg] = await Promise.all([
      prisma.farmerPayout.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        relationLoadStrategy: 'join',
        include: PAYOUT_INCLUDE,
      }),
      prisma.farmerPayout.count({ where }),
      prisma.farmerPayout.aggregate({
        where: { ...baseHubScope, status: { in: ['INITIATED', 'PROCESSING'] } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      prisma.farmerPayout.aggregate({
        where: { ...baseHubScope, status: 'SUCCESS' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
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
        totalPendingEscrow: Number(pendingAgg._sum.amount || 0),
        pendingCount: pendingAgg._count._all || 0,
        totalSettledAmount: Number(settledAgg._sum.amount || 0),
        settledCount: settledAgg._count._all || 0,
      },
    };
  }

  async findById(id) {
    return prisma.farmerPayout.findUnique({
      where: { id },
      relationLoadStrategy: 'join',
      include: PAYOUT_INCLUDE,
    });
  }

  async settlePayoutAtomic({
    payoutId,
    grnId,
    farmerId,
    settledAmount,
    remainderPayoutNumber,
    utrOrTransactionRef,
    paymentMethod,
    receiptKey,
    receiptUrl,
    notes,
    reviewerId,
    reviewerRole,
    payoutNumber,
    grnNumber,
    oldStatus,
  }) {
    const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

    return prisma.$transaction(
      async (tx) => {
        const fresh = await tx.farmerPayout.findUnique({
          where: { id: payoutId },
          select: {
            id: true,
            status: true,
            amount: true,
            allocatedWeight: true,
            bankAccountId: true,
            payoutType: true,
            metadata: true,
            grn: {
              select: {
                netPayableAmount: true,
                totalPaidAmount: true,
              },
            },
          },
        });
        if (!fresh) throw new Error('PAYOUT_NOT_FOUND');
        if (fresh.status === 'SUCCESS') throw new Error('PAYOUT_ALREADY_SETTLED');

        const originalAmount = round2(fresh.amount);
        const requestedAmount =
          settledAmount != null ? round2(settledAmount) : originalAmount;

        if (
          !Number.isFinite(requestedAmount) ||
          requestedAmount <= 0 ||
          requestedAmount > originalAmount + 0.01
        ) {
          throw new Error('INVALID_SETTLE_AMOUNT');
        }

        const actualAmount = Math.min(requestedAmount, originalAmount);
        const remainingAmount = round2(originalAmount - actualAmount);
        const isPartial = remainingAmount > 0.01;

        const existingMetadata =
          fresh.metadata &&
          typeof fresh.metadata === 'object' &&
          !Array.isArray(fresh.metadata)
            ? fresh.metadata
            : {};

        const mergedMetadata = {
          ...existingMetadata,
          ...(receiptKey ? { receiptKey } : {}),
          ...(receiptUrl ? { receiptUrl } : {}),
          ...(notes !== undefined ? { notes } : {}),
          settledAmount: actualAmount,
          originalAmount,
          isPartialSettlement: isPartial,
        };

        const effectiveRef =
          utrOrTransactionRef ||
          (paymentMethod === 'CASH' ? 'CASH-COUNTER' : null);

        let settledWeight = fresh.allocatedWeight;
        let remainingWeight = null;
        if (isPartial && fresh.allocatedWeight != null && originalAmount > 0) {
          const totalWeight = Number(fresh.allocatedWeight);
          settledWeight = round2((totalWeight * actualAmount) / originalAmount);
          remainingWeight = Math.max(0, round2(totalWeight - settledWeight));
        }

        const updatedPayout = await tx.farmerPayout.update({
          where: { id: payoutId },
          data: {
            amount: actualAmount,
            ...(settledWeight !== undefined && { allocatedWeight: settledWeight }),
            status: 'SUCCESS',
            utrOrTransactionRef: effectiveRef,
            paymentMethod,
            approvedByUserId: reviewerId,
            metadata: mergedMetadata,
            ...(notes !== undefined && { notes }),
          },
          relationLoadStrategy: 'join',
          include: PAYOUT_INCLUDE,
        });

        let remainderPayout = null;
        if (isPartial) {
          remainderPayout = await tx.farmerPayout.create({
            data: {
              payoutNumber: remainderPayoutNumber,
              farmerId,
              grnId,
              bankAccountId: fresh.bankAccountId || null,
              amount: remainingAmount,
              ...(remainingWeight !== null && { allocatedWeight: remainingWeight }),
              payoutType: 'FIFO_SETTLEMENT',
              status: 'INITIATED',
              paymentMethod,
              notes: `Remaining balance after partial settlement of ${payoutNumber}`,
              metadata: {
                splitFromPayoutId: payoutId,
                splitFromPayoutNumber: payoutNumber,
              },
            },
          });
        }

        const currentTotalPaid = Number(fresh.grn?.totalPaidAmount || 0);
        const netPayable = Number(fresh.grn?.netPayableAmount || 0);
        const nextTotalPaid = round2(currentTotalPaid + actualAmount);
        const nextGrnStatus =
          nextTotalPaid + 0.01 >= netPayable ? 'PAID' : 'PARTIALLY_PAID';

        await tx.goodsReceiptNote.update({
          where: { id: grnId },
          data: {
            totalPaidAmount: nextTotalPaid,
            paymentStatus: nextGrnStatus,
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId: reviewerId,
            actorRole: reviewerRole,
            action: isPartial
              ? 'FARMER_PAYOUT_PARTIALLY_SETTLED'
              : 'FARMER_PAYOUT_SETTLED',
            entityType: 'FarmerPayout',
            entityId: payoutId,
            oldValue: { status: oldStatus, amount: originalAmount },
            newValue: {
              payoutNumber,
              grnNumber,
              status: 'SUCCESS',
              utrOrTransactionRef: effectiveRef,
              paymentMethod,
              settledAmount: actualAmount,
              remainingAmount,
              remainderPayoutNumber: remainderPayout?.payoutNumber || null,
              grnPaymentStatus: nextGrnStatus,
              ...(receiptKey ? { receiptKey } : {}),
            },
          },
        });

        await tx.notification.create({
          data: {
            userId: farmerId,
            type: 'PAYOUT_UPDATE',
            title: isPartial
              ? 'Partial Mandi Payout Credited'
              : 'Mandi Payout Credited',
            body: isPartial
              ? `₹${actualAmount.toFixed(0)} paid for GRN ${grnNumber} (${effectiveRef}). Remaining balance ₹${remainingAmount.toFixed(0)} is queued as ${remainderPayout.payoutNumber}.`
              : `₹${actualAmount.toFixed(0)} for GRN ${grnNumber} has been settled (${effectiveRef}).`,
            data: {
              payoutNumber,
              grnNumber,
              utrOrTransactionRef: effectiveRef,
              amount: actualAmount,
              remainingAmount,
              remainderPayoutNumber: remainderPayout?.payoutNumber || null,
              isPartial,
            },
          },
        });

        return {
          updatedPayout,
          remainderPayout,
          actualAmount,
          remainingAmount,
          grnPaymentStatus: nextGrnStatus,
        };
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }
}

export const payoutsRepository = new PayoutsRepository();
