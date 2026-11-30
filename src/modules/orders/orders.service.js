import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../core/errors/app.error.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { globalPolicyGuard } from '../../core/rbac/policy.guard.js';
import { storageProvider } from '../../core/storage/storage.factory.js';
import { globalChargeEngine } from '../../core/strategies/charges/charge-engine.js';
import { cartService } from '../cart/cart.service.js';
import { ordersRepository } from './orders.repository.js';

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomInt(100000, 999999);
  return `ORD-${datePart}-${randomPart}`;
}

function isAdminUser(user) {
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const effective = user?.activeRole || roles[0];
  return effective === 'SUPER_ADMIN' || effective === 'ADMIN';
}

function getAssignedHubIds(user) {
  return (user?.staffAssignments || [])
    .filter(
      (s) =>
        s.isActive &&
        (s.role === 'HUB_MANAGER' || s.role === 'STORE_OPERATOR')
    )
    .map((s) => s.hubId);
}

async function resolvePublicMediaUrl(keyOrUrl) {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return null;
  if (keyOrUrl.startsWith('http://') || keyOrUrl.startsWith('https://')) {
    return keyOrUrl;
  }
  try {
    return await storageProvider.getAccessUrl({
      key: keyOrUrl,
      bucketType: 'PUBLIC',
      expiresInSeconds: 3600,
    });
  } catch {
    return null;
  }
}

function formatAddressSummary(address) {
  if (!address) return null;
  const meta =
    address.metadata && typeof address.metadata === 'object'
      ? address.metadata
      : {};
  return {
    id: address.id,
    label: address.label,
    title: meta.title || address.label,
    contactName: address.contactName,
    contactPhone: address.contactPhone,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2,
    cityOrTown: address.cityOrTown,
    district: address.district,
    state: address.state,
    pinCode: address.pinCode,
    bayShort: meta.bayShort || meta.facilityType || address.label,
    isDefault: address.isDefault ?? false,
  };
}

function actionForTargetStatus(status) {
  if (status === 'CANCELLED') return ACTIONS.ORDER.CANCEL;
  if (status === 'DELIVERED') return ACTIONS.ORDER.DELIVER;
  return ACTIONS.ORDER.DISPATCH;
}

async function formatOrderResponse(order) {
  const meta =
    order.metadata && typeof order.metadata === 'object' ? order.metadata : {};

  const items = await Promise.all(
    (order.items || []).map(async (item) => {
      const varietyImage =
        (await resolvePublicMediaUrl(item.cropVariety?.imageUrl)) ||
        (await resolvePublicMediaUrl(item.cropVariety?.crop?.imageUrl)) ||
        null;

      return {
        id: item.id,
        cropVarietyId: item.cropVarietyId,
        harvestLotId: item.harvestLotId || null,
        lotCode: item.harvestLot?.lotCode || null,
        farmerName: item.harvestLot?.farmerDisplayName || null,
        cropName: item.cropVariety?.crop?.name || 'Produce',
        varietyName: item.cropVariety?.name || 'Lot',
        grade: item.grade,
        gradeCode: item.metadata?.gradeCode || item.grade,
        quantity: new Prisma.Decimal(item.quantity).toNumber(),
        baseQuantity: Number(item.metadata?.baseQuantity || item.quantity || 0),
        unit: item.unit,
        unitPrice: new Prisma.Decimal(item.unitPrice).toFixed(2),
        subtotal: new Prisma.Decimal(item.subtotal).toFixed(2),
        lineSavings: Number(item.metadata?.lineSavings || 0),
        imageUrl: varietyImage,
        variety: item.cropVariety
          ? {
              ...item.cropVariety,
              imageUrl: varietyImage,
            }
          : null,
      };
    })
  );

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    fulfillmentType: order.fulfillmentType,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    subtotalAmount: new Prisma.Decimal(order.subtotalAmount).toFixed(2),
    chargesAmount: new Prisma.Decimal(order.chargesAmount).toFixed(2),
    totalAmount: new Prisma.Decimal(order.totalAmount).toFixed(2),
    totalSavings: Number(meta.totalSavings || 0),
    dispatchWindow: meta.dispatchWindow || null,
    notes: meta.notes || null,
    dispatchInfo: meta.dispatchInfo || null,
    timeline: meta.timeline || {},
    inventoryDispatched: meta.inventoryDispatched === true,
    cancelReason: order.cancelReason || null,
    cancelledAt: order.cancelledAt || null,
    deliveredAt: order.deliveredAt || null,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    buyer: order.buyer || null,
    hub: order.hub || null,
    deliveryAddress: formatAddressSummary(order.deliveryAddress),
    items,
    charges: (order.charges || [])
      .filter((c) => c.visibility === 'PUBLIC')
      .map((c) => ({
        id: c.id,
        name: c.nameSnapshot,
        direction: c.direction,
        amount: new Prisma.Decimal(c.calculatedAmount).toFixed(2),
      })),
  };
}

export class OrdersService {
  async buildCheckoutComputation(
    user,
    body,
    { requireDeliveryAddress = false } = {}
  ) {
    const [cart, deliveryAddress, chargeDefs] = await Promise.all([
      cartService.getCart(user, { hubId: body.hubId || undefined }),
      body.fulfillmentType === 'KTC_DELIVERY'
        ? ordersRepository.findDeliveryAddressForUser(
            user.id,
            body.addressId || null
          )
        : Promise.resolve(null),
      ordersRepository.findActiveOutboundChargeDefinitions(),
    ]);

    if (!cart || cart.items.length === 0) {
      throw new BadRequestError('Your wholesale cart is empty.');
    }

    if (cart.hasUnpricedItems) {
      throw new BadRequestError(
        'One or more items in your cart do not have an active published rate.'
      );
    }

    if (body.fulfillmentType === 'KTC_DELIVERY') {
      if (body.addressId && !deliveryAddress) {
        throw new NotFoundError('Selected delivery address was not found.');
      }
      if (requireDeliveryAddress && !deliveryAddress) {
        throw new BadRequestError(
          'Please select or add a delivery address for KTC Delivery.'
        );
      }
    }

    const buyerEligibleDefs = chargeDefs.filter(
      (def) =>
        !Array.isArray(def.allowedRoles) ||
        def.allowedRoles.length === 0 ||
        def.allowedRoles.includes('BUYER')
    );

    const chargeResult = globalChargeEngine.processOutboundOrderCharges(
      buyerEligibleDefs,
      {
        baseAmount: cart.subtotalAmount,
        quantity: cart.totalBaseQty,
      },
      { userId: user.id, role: 'BUYER' }
    );

    return {
      cart,
      deliveryAddress,
      chargeResult,
    };
  }

  async previewCheckout(user, body) {
    const { cart, deliveryAddress, chargeResult } =
      await this.buildCheckoutComputation(user, body, {
        requireDeliveryAddress: false,
      });

    return {
      hub: cart.hub,
      fulfillmentType: body.fulfillmentType,
      paymentMethod: body.paymentMethod,
      deliveryAddress: formatAddressSummary(deliveryAddress),
      items: cart.items,
      itemCount: cart.itemCount,
      totalBaseQty: cart.totalBaseQty,
      totalSavings: cart.totalSavings,
      subtotalAmount: cart.subtotalAmount,
      charges: chargeResult.publicInvoiceCharges.map((c) => ({
        chargeDefinitionId: c.chargeDefinitionId,
        name: c.nameSnapshot,
        direction: c.direction,
        amount: c.calculatedAmount,
      })),
      chargesAmount: chargeResult.publicChargesTotal,
      totalAmount: chargeResult.totalOrderAmount,
    };
  }

  async placeOrder(user, body) {
    const { cart, deliveryAddress, chargeResult } =
      await this.buildCheckoutComputation(user, body, {
        requireDeliveryAddress: true,
      });

    if (!cart.hub?.id) {
      throw new BadRequestError('Unable to resolve fulfillment KTC hub.');
    }

    const orderNumber = generateOrderNumber();

    const orderItemsData = cart.items.map((item) => ({
      cropVarietyId: item.cropVarietyId,
      harvestLotId: item.harvestLotId || null,
      grade: item.grade,
      quantity: new Prisma.Decimal(String(item.quantity)),
      baseQuantity: item.baseQuantity,
      unit: item.unit,
      unitPrice: new Prisma.Decimal(String(item.pricing.effectiveUnitPrice)),
      subtotal: new Prisma.Decimal(String(item.pricing.lineSubtotal)),
      metadata: {
        gradeCode: item.gradeCode,
        ...(item.harvestLotId && { harvestLotId: item.harvestLotId }),
        baseUnitPrice: item.pricing.baseUnitPrice,
        lineSavings: item.pricing.lineSavings,
        appliedTier: item.pricing.appliedTier,
        baseQuantity: item.baseQuantity,
      },
    }));

    const createdOrder = await ordersRepository.createOrderAtomic({
      orderNumber,
      buyerId: user.id,
      hubId: cart.hub.id,
      fulfillmentType: body.fulfillmentType,
      deliveryAddressId: deliveryAddress?.id || null,
      subtotalAmount: new Prisma.Decimal(cart.subtotalAmount),
      chargesAmount: new Prisma.Decimal(chargeResult.publicChargesTotal),
      totalAmount: new Prisma.Decimal(chargeResult.totalOrderAmount),
      paymentMethod: body.paymentMethod,
      metadata: {
        ...(body.dispatchWindow && { dispatchWindow: body.dispatchWindow }),
        ...(body.notes && { notes: body.notes }),
        totalSavings: cart.totalSavings,
        timeline: { PLACED: new Date().toISOString() },
      },
      orderItemsData,
      chargeSnapshots: chargeResult.allSnapshots,
      cartId: cart.cartId,
    });

    return {
      order: await formatOrderResponse(createdOrder),
    };
  }

  async listBuyerOrders(user, query = {}) {
    const res = await ordersRepository.listBuyerOrders(user.id, {
      bucket: query.bucket || 'ALL',
      search: query.search || '',
      page: Number(query.page) || 1,
      limit: Number(query.limit) || 20,
    });

    return {
      items: await Promise.all(res.items.map(formatOrderResponse)),
      meta: res.meta,
      summary: res.summary,
    };
  }

  async getBuyerOrderDetail(user, idOrNumber) {
    const order = await ordersRepository.findOrderByIdOrNumber(idOrNumber, {
      buyerId: user.id,
    });
    if (!order) {
      throw new NotFoundError('Order not found');
    }
    return {
      order: await formatOrderResponse(order),
    };
  }

  async cancelBuyerOrder(user, idOrNumber, body = {}) {
    const existing = await ordersRepository.findOrderByIdOrNumber(idOrNumber, {
      buyerId: user.id,
    });
    if (!existing) {
      throw new NotFoundError('Order not found');
    }
    if (existing.status === 'CANCELLED' || existing.status === 'DELIVERED') {
      throw new ConflictError(
        `Order ${existing.orderNumber} is already ${existing.status.toLowerCase()} and cannot be cancelled`
      );
    }
    if (existing.status !== 'PLACED' && existing.status !== 'CONFIRMED') {
      throw new BadRequestError(
        `Order ${existing.orderNumber} is already ${existing.status.replaceAll('_', ' ').toLowerCase()} and can no longer be cancelled`
      );
    }

    try {
      const updated = await ordersRepository.transitionOrderStatusAtomic({
        orderId: existing.id,
        targetStatus: 'CANCELLED',
        mode: 'BUYER',
        actorUserId: user.id,
        actorRole: user.activeRole || 'BUYER',
        cancelReason: body?.reason || 'Cancelled by buyer',
      });
      return {
        order: await formatOrderResponse(updated),
      };
    } catch (err) {
      if (err?.message === 'ORDER_TERMINAL_CANCEL_CONFLICT') {
        throw new ConflictError(
          `Order ${existing.orderNumber} is already cancelled or delivered`
        );
      }
      if (err?.message === 'BUYER_CANNOT_CANCEL_STATE') {
        throw new BadRequestError(
          'Order can only be cancelled while PLACED or CONFIRMED'
        );
      }
      if (err?.message === 'ORDER_NOT_FOUND') {
        throw new NotFoundError('Order not found');
      }
      throw err;
    }
  }

  async listAdminOrders(actor, filters = {}) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.ORDER.VIEW,
      resource: 'ORDER',
      hubId: filters.hubId || null,
    });

    const queryFilters = { ...filters };
    if (!isAdminUser(actor) && !filters.hubId) {
      const assigned = getAssignedHubIds(actor);
      if (assigned.length === 0) {
        return {
          items: [],
          meta: {
            page: Number(filters.page) || 1,
            limit: Number(filters.limit) || 20,
            total: 0,
            totalPages: 1,
          },
          summary: {
            totalCount: 0,
            placedCount: 0,
            confirmedCount: 0,
            packedCount: 0,
            outForDeliveryCount: 0,
            activeCount: 0,
            deliveredCount: 0,
            cancelledCount: 0,
          },
        };
      }
      queryFilters.scopedHubIds = assigned;
    }

    const res = await ordersRepository.listAdminOrders(queryFilters);
    return {
      items: await Promise.all(res.items.map(formatOrderResponse)),
      meta: res.meta,
      summary: res.summary,
    };
  }

  async getAdminOrderDetail(actor, idOrNumber) {
    const order = await ordersRepository.findOrderByIdOrNumber(idOrNumber);
    if (!order) {
      throw new NotFoundError('Order not found');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.ORDER.VIEW,
      resource: 'ORDER',
      hubId: order.hubId,
    });

    return {
      order: await formatOrderResponse(order),
    };
  }

  async updateAdminOrderStatus(actor, idOrNumber, body) {
    const existing = await ordersRepository.findOrderByIdOrNumber(idOrNumber);
    if (!existing) {
      throw new NotFoundError('Order not found');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: actionForTargetStatus(body.status),
      resource: 'ORDER',
      hubId: existing.hubId,
    });

    if (
      body.status === 'CANCELLED' &&
      (existing.status === 'CANCELLED' || existing.status === 'DELIVERED')
    ) {
      throw new ConflictError(
        `Order ${existing.orderNumber} is already ${existing.status.toLowerCase()} and cannot be cancelled`
      );
    }

    try {
      const updated = await ordersRepository.transitionOrderStatusAtomic({
        orderId: existing.id,
        targetStatus: body.status,
        mode: 'ADMIN',
        actorUserId: actor.id,
        actorRole: actor.activeRole || actor.roles?.[0] || 'HUB_MANAGER',
        cancelReason: body.cancelReason || body.notes || null,
        dispatchInfo: {
          vehicleNumber: body.vehicleNumber || null,
          driverName: body.driverName || null,
          driverPhone: body.driverPhone || null,
          dispatchNotes: body.notes || null,
        },
        markPaymentCollected: Boolean(body.markPaymentCollected),
      });

      return {
        order: await formatOrderResponse(updated),
      };
    } catch (err) {
      if (err?.message === 'ORDER_TERMINAL_CANCEL_CONFLICT') {
        throw new ConflictError(
          `Order ${existing.orderNumber} is already ${existing.status.toLowerCase()}`
        );
      }
      if (err?.message === 'INVALID_STATE_TRANSITION') {
        throw new BadRequestError(
          `Cannot transition order ${existing.orderNumber} from ${existing.status} to ${body.status}`
        );
      }
      if (err?.message === 'ORDER_NOT_FOUND') {
        throw new NotFoundError('Order not found');
      }
      throw err;
    }
  }
}

export const ordersService = new OrdersService();
