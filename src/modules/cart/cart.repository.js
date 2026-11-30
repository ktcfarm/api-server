import { prisma } from '../../core/database/prisma.js';

const CART_INCLUDE = {
  items: {
    orderBy: { createdAt: 'asc' },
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
          isActive: true,
        },
      },
      harvestLot: {
        select: {
          id: true,
          lotCode: true,
          hubId: true,
          cropVarietyId: true,
          gradeCode: true,
          unit: true,
          availableQty: true,
          pricePerUnit: true,
          strikePricePerUnit: true,
          moisturePercent: true,
          approvalStatus: true,
          isVerifiedLot: true,
          farmerDisplayName: true,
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
          imageUrl: true,
          isActive: true,
          crop: {
            select: {
              id: true,
              slug: true,
              name: true,
              translations: true,
              baseUnit: true,
              unitConversions: true,
              perishabilityType: true,
              imageUrl: true,
              isActive: true,
              category: {
                select: {
                  id: true,
                  slug: true,
                  name: true,
                  translations: true,
                },
              },
            },
          },
        },
      },
    },
  },
};

export class CartRepository {
  async findCartWithItemsByUserId(userId, tx = null) {
    return (tx || prisma).cart.findUnique({
      where: { userId },
      relationLoadStrategy: 'join',
      include: CART_INCLUDE,
    });
  }

  async ensureCartForUser(userId, tx = null) {
    return (tx || prisma).cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
      relationLoadStrategy: 'join',
      include: CART_INCLUDE,
    });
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
        cityOrTown: true,
        district: true,
        state: true,
        isActive: true,
      },
    });
  }

  async findCartItemByIdForUser(itemId, userId) {
    return prisma.cartItem.findFirst({
      where: {
        id: itemId,
        cart: { userId },
      },
      relationLoadStrategy: 'join',
      include: {
        cropVariety: {
          include: { crop: true },
        },
      },
    });
  }

  async createCartItem(data) {
    return prisma.cartItem.create({
      data: {
        cartId: data.cartId,
        hubId: data.hubId,
        cropVarietyId: data.cropVarietyId,
        harvestLotId: data.harvestLotId ?? null,
        grade: data.grade,
        quantity: data.quantity,
        unit: data.unit,
        metadata: data.metadata ?? null,
      },
    });
  }

  async updateCartItem(itemId, data) {
    return prisma.cartItem.update({
      where: { id: itemId },
      data: {
        ...(data.quantity !== undefined && { quantity: data.quantity }),
        ...(data.unit !== undefined && { unit: data.unit }),
        ...(data.metadata !== undefined && { metadata: data.metadata }),
      },
    });
  }

  async deleteCartItem(itemId) {
    return prisma.cartItem.delete({
      where: { id: itemId },
    });
  }

  async clearCartItemsByCartId(cartId) {
    return prisma.cartItem.deleteMany({
      where: { cartId },
    });
  }
}

export const cartRepository = new CartRepository();
