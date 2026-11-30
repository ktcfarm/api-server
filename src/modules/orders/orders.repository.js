import { Prisma } from '@prisma/client';
import { prisma } from '../../core/database/prisma.js';

export const ORDER_INCLUDE = {
  buyer: {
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
      translations: true,
      addressLine: true,
      cityOrTown: true,
      district: true,
      state: true,
      pinCode: true,
      contactPhone: true,
    },
  },
  deliveryAddress: {
    select: {
      id: true,
      label: true,
      contactName: true,
      contactPhone: true,
      addressLine1: true,
      addressLine2: true,
      cityOrTown: true,
      district: true,
      state: true,
      pinCode: true,
      isDefault: true,
      metadata: true,
    },
  },
  items: {
    include: {
      cropVariety: {
        select: {
          id: true,
          slug: true,
          name: true,
          translations: true,
          imageUrl: true,
          unitConversions: true,
          crop: {
            select: {
              id: true,
              name: true,
              translations: true,
              imageUrl: true,
              unitConversions: true,
            },
          },
        },
      },
      harvestLot: {
        select: {
          id: true,
          lotCode: true,
          farmerDisplayName: true,
        },
      },
    },
  },
  charges: true,
};

function resolveItemBaseQty(item) {
  const metaQty = Number(item.metadata?.baseQuantity);
  if (Number.isFinite(metaQty) && metaQty > 0) {
    return new Prisma.Decimal(String(metaQty)).toDecimalPlaces(2);
  }
  const qty = Number(item.quantity || 0);
  const unit = String(item.unit || 'KG').toUpperCase();
  if (unit === 'KG') {
    return new Prisma.Decimal(String(qty)).toDecimalPlaces(2);
  }
  if (unit === 'QUINTAL') {
    return new Prisma.Decimal(String(qty * 100)).toDecimalPlaces(2);
  }
  const conversions =
    item.cropVariety?.unitConversions ||
    item.cropVariety?.crop?.unitConversions ||
    null;
  if (conversions && typeof conversions === 'object') {
    const matchedKey = Object.keys(conversions).find(
      (k) => k.toUpperCase() === unit
    );
    if (matchedKey) {
      const mult = Number(conversions[matchedKey]);
      if (Number.isFinite(mult) && mult > 0) {
        return new Prisma.Decimal(String(qty * mult)).toDecimalPlaces(2);
      }
    }
  }
  if (unit === 'BAG') {
    return new Prisma.Decimal(String(qty * 50)).toDecimalPlaces(2);
  }
  return new Prisma.Decimal(String(qty)).toDecimalPlaces(2);
}

const VALID_ADMIN_TRANSITIONS = {
  PLACED: new Set(['CONFIRMED', 'CANCELLED']),
  CONFIRMED: new Set(['PACKED', 'OUT_FOR_DELIVERY', 'CANCELLED']),
  PACKED: new Set(['OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']),
  OUT_FOR_DELIVERY: new Set(['DELIVERED']),
  DELIVERED: new Set(),
  CANCELLED: new Set(),
  RETURNED: new Set(),
};

const BUYER_CANCELLABLE_STATUSES = new Set(['PLACED', 'CONFIRMED']);

export class OrdersRepository {
  async findDeliveryAddressForUser(userId, addressId = null) {
    if (addressId) {
      return prisma.address.findFirst({
        where: {
          id: addressId,
          userId,
          label: { not: 'FARM' },
        },
      });
    }

    return prisma.address.findFirst({
      where: {
        userId,
        label: { not: 'FARM' },
      },
      orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async findActiveOutboundChargeDefinitions() {
    return prisma.chargeDefinition.findMany({
      where: {
        stage: 'OUTBOUND_ORDER',
        isActive: true,
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async createOrderAtomic({
    orderNumber,
    buyerId,
    hubId,
    fulfillmentType,
    deliveryAddressId,
    subtotalAmount,
    chargesAmount,
    totalAmount,
    paymentMethod,
    metadata,
    orderItemsData,
    chargeSnapshots,
    cartId,
  }) {
    return prisma.$transaction(
      async (tx) => {
        const createdOrder = await tx.order.create({
          data: {
            orderNumber,
            buyerId,
            hubId,
            status: 'PLACED',
            fulfillmentType,
            deliveryAddressId: deliveryAddressId || null,
            subtotalAmount,
            chargesAmount,
            totalAmount,
            paymentMethod,
            paymentStatus: 'PENDING',
            metadata: metadata ?? Prisma.JsonNull,
            items: {
              create: orderItemsData.map((item) => ({
                cropVarietyId: item.cropVarietyId,
                harvestLotId: item.harvestLotId || null,
                grade: item.grade,
                quantity: item.quantity,
                unit: item.unit,
                unitPrice: item.unitPrice,
                subtotal: item.subtotal,
                metadata: {
                  ...(item.metadata || {}),
                  baseQuantity: item.baseQuantity,
                },
              })),
            },
            ...(chargeSnapshots.length > 0 && {
              charges: {
                create: chargeSnapshots.map((snap) => ({
                  chargeDefinitionId: snap.chargeDefinitionId,
                  nameSnapshot: snap.nameSnapshot,
                  direction: snap.direction,
                  visibility: snap.visibility,
                  calculationType: snap.calculationType,
                  rateApplied: snap.rateApplied,
                  calculatedAmount: snap.calculatedAmount,
                  addedByUserId: snap.addedByUserId || null,
                  addedByRole: snap.addedByRole || null,
                })),
              },
            }),
          },
          relationLoadStrategy: 'join',
          include: ORDER_INCLUDE,
        });

        for (const item of orderItemsData) {
          const inventory = await tx.hubInventory.findUnique({
            where: {
              hubId_cropVarietyId_grade: {
                hubId,
                cropVarietyId: item.cropVarietyId,
                grade: item.grade,
              },
            },
          });

          const baseQtyDec = new Prisma.Decimal(String(item.baseQuantity));
          if (
            inventory &&
            new Prisma.Decimal(inventory.availableQty).gte(baseQtyDec)
          ) {
            const nextAvailable = new Prisma.Decimal(inventory.availableQty)
              .minus(baseQtyDec)
              .toDecimalPlaces(2);
            const nextReserved = new Prisma.Decimal(inventory.reservedQty)
              .plus(baseQtyDec)
              .toDecimalPlaces(2);

            await tx.hubInventory.update({
              where: { id: inventory.id },
              data: {
                availableQty: nextAvailable,
                reservedQty: nextReserved,
              },
            });

            await tx.inventoryLedger.create({
              data: {
                hubId,
                cropVarietyId: item.cropVarietyId,
                grade: item.grade,
                transactionType: 'ORDER_RESERVE',
                quantity: baseQtyDec.negated(),
                unit: inventory.unit,
                balanceAfter: nextAvailable,
                orderId: createdOrder.id,
                operatorUserId: buyerId,
                notes: `Reserved for order ${orderNumber}`,
              },
            });
          }
        }

        if (cartId) {
          await tx.cartItem.deleteMany({
            where: { cartId },
          });
        }

        return createdOrder;
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }

  async listBuyerOrders(buyerId, { bucket = 'ALL', search = '', page = 1, limit = 20 }) {
    const skip = (page - 1) * limit;
    const where = { buyerId };

    if (bucket === 'ACTIVE') {
      where.status = {
        in: ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY'],
      };
    } else if (bucket === 'DELIVERED') {
      where.status = 'DELIVERED';
    } else if (bucket === 'CANCELLED') {
      where.status = { in: ['CANCELLED', 'RETURNED'] };
    }

    const q = String(search || '').trim();
    if (q) {
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { hub: { name: { contains: q, mode: 'insensitive' } } },
        {
          items: {
            some: {
              OR: [
                { cropVariety: { name: { contains: q, mode: 'insensitive' } } },
                {
                  cropVariety: {
                    crop: { name: { contains: q, mode: 'insensitive' } },
                  },
                },
              ],
            },
          },
        },
      ];
    }

    const [
      items,
      total,
      totalAll,
      activeAgg,
      deliveredCount,
      cancelledCount,
    ] = await Promise.all([
      prisma.order.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        relationLoadStrategy: 'join',
        include: ORDER_INCLUDE,
      }),
      prisma.order.count({ where }),
      prisma.order.count({ where: { buyerId } }),
      prisma.order.aggregate({
        where: {
          buyerId,
          status: { in: ['PLACED', 'CONFIRMED', 'PACKED', 'OUT_FOR_DELIVERY'] },
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      prisma.order.count({ where: { buyerId, status: 'DELIVERED' } }),
      prisma.order.count({
        where: { buyerId, status: { in: ['CANCELLED', 'RETURNED'] } },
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
        totalCount: totalAll,
        activeCount: activeAgg._count._all || 0,
        deliveredCount,
        cancelledCount,
        escrowHoldAmount: Number(activeAgg._sum.totalAmount || 0),
      },
    };
  }

  async findOrderByIdOrNumber(idOrNumber, { buyerId = null } = {}) {
    const where = {
      OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
      ...(buyerId ? { buyerId } : {}),
    };

    return prisma.order.findFirst({
      where,
      relationLoadStrategy: 'join',
      include: ORDER_INCLUDE,
    });
  }

  async listAdminOrders(filters = {}) {
    const page = Number(filters.page) || 1;
    const limit = Number(filters.limit) || 20;
    const skip = (page - 1) * limit;

    const baseHubWhere = {};
    if (filters.hubId) {
      baseHubWhere.hubId = filters.hubId;
    } else if (Array.isArray(filters.scopedHubIds)) {
      baseHubWhere.hubId = { in: filters.scopedHubIds };
    }

    const where = { ...baseHubWhere };
    if (filters.status && filters.status !== 'ALL') {
      where.status = filters.status;
    }

    if (filters.dateFrom || filters.dateTo) {
      where.createdAt = {};
      if (filters.dateFrom) {
        where.createdAt.gte = new Date(`${filters.dateFrom}T00:00:00.000Z`);
      }
      if (filters.dateTo) {
        where.createdAt.lte = new Date(`${filters.dateTo}T23:59:59.999Z`);
      }
    }

    const q = String(filters.search || '').trim();
    if (q) {
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { buyer: { name: { contains: q, mode: 'insensitive' } } },
        { buyer: { phone: { contains: q, mode: 'insensitive' } } },
        {
          items: {
            some: {
              OR: [
                { cropVariety: { name: { contains: q, mode: 'insensitive' } } },
                {
                  cropVariety: {
                    crop: { name: { contains: q, mode: 'insensitive' } },
                  },
                },
              ],
            },
          },
        },
      ];
    }

    const [items, total, groupedCounts] = await Promise.all([
      prisma.order.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        relationLoadStrategy: 'join',
        include: ORDER_INCLUDE,
      }),
      prisma.order.count({ where }),
      prisma.order.groupBy({
        by: ['status'],
        where: baseHubWhere,
        _count: { _all: true },
      }),
    ]);

    const statusCounts = {
      PLACED: 0,
      CONFIRMED: 0,
      PACKED: 0,
      OUT_FOR_DELIVERY: 0,
      DELIVERED: 0,
      CANCELLED: 0,
      RETURNED: 0,
    };
    let totalAll = 0;
    for (const row of groupedCounts) {
      const cnt = row._count._all || 0;
      statusCounts[row.status] = cnt;
      totalAll += cnt;
    }

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
      summary: {
        totalCount: totalAll,
        placedCount: statusCounts.PLACED,
        confirmedCount: statusCounts.CONFIRMED,
        packedCount: statusCounts.PACKED,
        outForDeliveryCount: statusCounts.OUT_FOR_DELIVERY,
        activeCount:
          statusCounts.PLACED +
          statusCounts.CONFIRMED +
          statusCounts.PACKED +
          statusCounts.OUT_FOR_DELIVERY,
        deliveredCount: statusCounts.DELIVERED,
        cancelledCount: statusCounts.CANCELLED,
      },
    };
  }

  async transitionOrderStatusAtomic({
    orderId,
    targetStatus,
    mode = 'ADMIN',
    actorUserId,
    actorRole,
    cancelReason = null,
    dispatchInfo = null,
    markPaymentCollected = false,
  }) {
    return prisma.$transaction(
      async (tx) => {
        const fresh = await tx.order.findUnique({
          where: { id: orderId },
          include: {
            items: {
              include: {
                cropVariety: {
                  select: {
                    id: true,
                    unitConversions: true,
                    crop: { select: { unitConversions: true } },
                  },
                },
              },
            },
          },
        });

        if (!fresh) {
          throw new Error('ORDER_NOT_FOUND');
        }

        if (
          targetStatus === 'CANCELLED' &&
          (fresh.status === 'CANCELLED' || fresh.status === 'DELIVERED')
        ) {
          throw new Error('ORDER_TERMINAL_CANCEL_CONFLICT');
        }

        if (mode === 'BUYER') {
          if (!BUYER_CANCELLABLE_STATUSES.has(fresh.status)) {
            throw new Error('BUYER_CANNOT_CANCEL_STATE');
          }
        } else {
          const allowed = VALID_ADMIN_TRANSITIONS[fresh.status];
          if (!allowed || !allowed.has(targetStatus)) {
            throw new Error('INVALID_STATE_TRANSITION');
          }
          if (
            targetStatus === 'DELIVERED' &&
            fresh.status === 'PACKED' &&
            fresh.fulfillmentType !== 'SELF_PICKUP'
          ) {
            throw new Error('INVALID_STATE_TRANSITION');
          }
        }

        const existingMeta =
          fresh.metadata &&
          typeof fresh.metadata === 'object' &&
          !Array.isArray(fresh.metadata)
            ? fresh.metadata
            : {};

        const nowIso = new Date().toISOString();
        const nextMeta = {
          ...existingMeta,
          timeline: {
            ...(existingMeta.timeline && typeof existingMeta.timeline === 'object'
              ? existingMeta.timeline
              : {}),
            [targetStatus]: nowIso,
          },
        };

        if (dispatchInfo) {
          const cleanDispatch = Object.fromEntries(
            Object.entries(dispatchInfo).filter(
              ([, val]) => val !== undefined && val !== null && val !== ''
            )
          );
          if (Object.keys(cleanDispatch).length > 0) {
            nextMeta.dispatchInfo = {
              ...(existingMeta.dispatchInfo &&
              typeof existingMeta.dispatchInfo === 'object'
                ? existingMeta.dispatchInfo
                : {}),
              ...cleanDispatch,
            };
          }
        }

        const alreadyDispatched = existingMeta.inventoryDispatched === true;
        const alreadyReleased = existingMeta.inventoryReleased === true;

        // Guarded dispatch inventory deduction: runs ONCE across PACKED -> OUT_FOR_DELIVERY -> DELIVERED
        const shouldDeductDispatch =
          (targetStatus === 'OUT_FOR_DELIVERY' || targetStatus === 'DELIVERED') &&
          !alreadyDispatched;

        if (shouldDeductDispatch) {
          for (const item of fresh.items) {
            const inventory = await tx.hubInventory.findUnique({
              where: {
                hubId_cropVarietyId_grade: {
                  hubId: fresh.hubId,
                  cropVarietyId: item.cropVarietyId,
                  grade: item.grade,
                },
              },
            });
            if (!inventory) continue;

            const baseQtyDec = resolveItemBaseQty(item);
            const currentReserved = new Prisma.Decimal(inventory.reservedQty);
            const releaseReserved = Prisma.Decimal.min(currentReserved, baseQtyDec);
            const nextReserved = currentReserved
              .minus(releaseReserved)
              .toDecimalPlaces(2);

            await tx.hubInventory.update({
              where: { id: inventory.id },
              data: { reservedQty: nextReserved },
            });

            await tx.inventoryLedger.create({
              data: {
                hubId: fresh.hubId,
                cropVarietyId: item.cropVarietyId,
                grade: item.grade,
                transactionType: 'ORDER_DISPATCH',
                quantity: baseQtyDec.negated(),
                unit: inventory.unit,
                balanceAfter: inventory.availableQty,
                orderId: fresh.id,
                operatorUserId: actorUserId,
                notes: `Dispatched order ${fresh.orderNumber} (${targetStatus})`,
              },
            });
          }
          nextMeta.inventoryDispatched = true;
          nextMeta.dispatchedAt = nowIso;
        }

        // Release reserved inventory back to availableQty on cancellation
        if (targetStatus === 'CANCELLED' && !alreadyReleased) {
          for (const item of fresh.items) {
            const inventory = await tx.hubInventory.findUnique({
              where: {
                hubId_cropVarietyId_grade: {
                  hubId: fresh.hubId,
                  cropVarietyId: item.cropVarietyId,
                  grade: item.grade,
                },
              },
            });
            if (!inventory) continue;

            const baseQtyDec = resolveItemBaseQty(item);
            const currentReserved = new Prisma.Decimal(inventory.reservedQty);
            const releaseReserved = Prisma.Decimal.min(currentReserved, baseQtyDec);
            const nextReserved = currentReserved
              .minus(releaseReserved)
              .toDecimalPlaces(2);
            const nextAvailable = new Prisma.Decimal(inventory.availableQty)
              .plus(baseQtyDec)
              .toDecimalPlaces(2);

            await tx.hubInventory.update({
              where: { id: inventory.id },
              data: {
                availableQty: nextAvailable,
                reservedQty: nextReserved,
              },
            });

            await tx.inventoryLedger.create({
              data: {
                hubId: fresh.hubId,
                cropVarietyId: item.cropVarietyId,
                grade: item.grade,
                transactionType: 'ORDER_CANCEL_RELEASE',
                quantity: baseQtyDec,
                unit: inventory.unit,
                balanceAfter: nextAvailable,
                orderId: fresh.id,
                operatorUserId: actorUserId,
                notes: `Released reservation on order ${fresh.orderNumber} cancellation`,
              },
            });
          }
          nextMeta.inventoryReleased = true;
        }

        const updateData = {
          status: targetStatus,
          metadata: nextMeta,
        };

        if (targetStatus === 'CANCELLED') {
          updateData.cancelledAt = new Date();
          updateData.cancelReason =
            cancelReason ||
            (mode === 'BUYER' ? 'Cancelled by buyer' : 'Cancelled by hub desk');
        }

        if (targetStatus === 'DELIVERED') {
          updateData.deliveredAt = new Date();
          if (markPaymentCollected || fresh.paymentMethod === 'CASH') {
            updateData.paymentStatus = 'COLLECTED';
          }
        }

        const updated = await tx.order.update({
          where: { id: fresh.id },
          data: updateData,
          relationLoadStrategy: 'join',
          include: ORDER_INCLUDE,
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            actorRole,
            action: `ORDER_STATUS_${targetStatus}`,
            entityType: 'Order',
            entityId: fresh.id,
            oldValue: { status: fresh.status },
            newValue: {
              status: targetStatus,
              orderNumber: fresh.orderNumber,
              ...(cancelReason && { cancelReason }),
              ...(nextMeta.dispatchInfo && { dispatchInfo: nextMeta.dispatchInfo }),
            },
          },
        });

        const statusMessages = {
          CONFIRMED: `Your wholesale order ${fresh.orderNumber} is confirmed and queued for packing.`,
          PACKED: `Your order ${fresh.orderNumber} has been packed at KTC Hub and is ready for dispatch.`,
          OUT_FOR_DELIVERY: `Your order ${fresh.orderNumber} is out for delivery${nextMeta.dispatchInfo?.vehicleNumber ? ` (${nextMeta.dispatchInfo.vehicleNumber})` : ''}.`,
          DELIVERED: `Order ${fresh.orderNumber} has been delivered. Thank you for trading on KTC Exchange.`,
          CANCELLED: `Order ${fresh.orderNumber} was cancelled${updateData.cancelReason ? `: ${updateData.cancelReason}` : '.'}`,
        };

        await tx.notification.create({
          data: {
            userId: fresh.buyerId,
            type: 'ORDER_UPDATE',
            title: `Order ${fresh.orderNumber} ${targetStatus.replaceAll('_', ' ')}`,
            body:
              statusMessages[targetStatus] ||
              `Order ${fresh.orderNumber} moved to ${targetStatus}.`,
            data: {
              orderId: fresh.id,
              orderNumber: fresh.orderNumber,
              status: targetStatus,
            },
          },
        });

        return updated;
      },
      { maxWait: 10000, timeout: 30000 }
    );
  }
}

export const ordersRepository = new OrdersRepository();
