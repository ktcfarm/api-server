import { Prisma } from '@prisma/client';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../core/errors/app.error.js';
import { catalogRepository } from '../catalog/catalog.repository.js';
import { catalogService } from '../catalog/catalog.service.js';
import { lotsRepository } from '../lots/lots.repository.js';
import { marketplaceRepository } from '../marketplace/marketplace.repository.js';
import { marketplaceService } from '../marketplace/marketplace.service.js';
import { cartRepository } from './cart.repository.js';

const QUALITY_GRADES = ['GRADE_A', 'GRADE_B', 'GRADE_C', 'EXPORT', 'ORGANIC'];

function toUtcDateOnly(dateInput = new Date()) {
  const iso =
    dateInput instanceof Date
      ? dateInput.toISOString().slice(0, 10)
      : String(dateInput).slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

export function normalizeGradeCode(raw) {
  return String(raw || 'GRADE_A')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function extractCartItemGradeCode(item) {
  const metaCode = item?.metadata?.gradeCode;
  if (metaCode && String(metaCode).trim().length > 0) {
    return normalizeGradeCode(metaCode);
  }
  return normalizeGradeCode(item?.grade || 'GRADE_A');
}

function allocateQualityGradeSlot(existingItemsForVariety, normalizedGradeCode) {
  const usedEnums = new Set(existingItemsForVariety.map((i) => i.grade));

  if (
    QUALITY_GRADES.includes(normalizedGradeCode) &&
    !usedEnums.has(normalizedGradeCode)
  ) {
    return normalizedGradeCode;
  }

  for (const candidate of QUALITY_GRADES) {
    if (!usedEnums.has(candidate)) {
      return candidate;
    }
  }

  return QUALITY_GRADES.includes(normalizedGradeCode)
    ? normalizedGradeCode
    : 'GRADE_A';
}

/**
 * Computes unit price, bulk tier slab price, line subtotal, and savings in the
 * cart item's trade unit using effective unit conversions.
 */
export function resolveLinePricing({
  rate,
  itemUnit,
  quantity,
  effectiveConversions,
}) {
  if (!rate) {
    return {
      isPriced: false,
      baseUnitPrice: null,
      effectiveUnitPrice: null,
      appliedTier: null,
      lineSubtotal: '0.00',
      lineSavings: '0.00',
      rateSource: null,
    };
  }

  const itemFactor = new Prisma.Decimal(
    String(effectiveConversions[itemUnit] || 1)
  );
  const rateFactor = new Prisma.Decimal(
    String(effectiveConversions[rate.unit] || 1)
  );
  const ratio = itemFactor.div(rateFactor);

  const qtyDec = new Prisma.Decimal(String(quantity));
  const qtyInRateUnit = qtyDec.mul(ratio);

  const rateSellDec = new Prisma.Decimal(String(rate.consumerSellRate || 0));
  const baseUnitPriceDec = rateSellDec.mul(ratio).toDecimalPlaces(2);

  let effectiveRatePriceDec = rateSellDec;
  let appliedTier = null;

  const tiers = Array.isArray(rate.bulkTiers) ? rate.bulkTiers : [];
  if (tiers.length > 0) {
    const sortedDesc = [...tiers].sort(
      (a, b) => Number(b.minQty || 0) - Number(a.minQty || 0)
    );
    const matched = sortedDesc.find((tier) =>
      qtyInRateUnit.gte(new Prisma.Decimal(String(tier.minQty || 0)))
    );
    if (matched) {
      if (rate.rateSource === 'HARVEST_LOT') {
        const discountPct = Number(matched.discountPercent) || 0;
        if (discountPct > 0) {
          effectiveRatePriceDec = rateSellDec
            .mul(new Prisma.Decimal(100 - discountPct).div(100))
            .toDecimalPlaces(2);
        }
      } else {
        effectiveRatePriceDec = new Prisma.Decimal(
          String(matched.unitPrice || rateSellDec)
        );
      }
      appliedTier = {
        minQty: Number(matched.minQty) || 0,
        rateUnit: rate.unit,
        unitPrice: Number(effectiveRatePriceDec.toFixed(2)) || 0,
        discountPercent: Number(matched.discountPercent) || 0,
        label: matched.label ? String(matched.label) : '',
      };
    }
  }

  const effectiveUnitPriceDec = effectiveRatePriceDec
    .mul(ratio)
    .toDecimalPlaces(2);
  const baseLineTotal = baseUnitPriceDec.mul(qtyDec).toDecimalPlaces(2);
  const effectiveLineTotal = effectiveUnitPriceDec
    .mul(qtyDec)
    .toDecimalPlaces(2);
  const savingsDec = baseLineTotal
    .minus(effectiveLineTotal)
    .greaterThan(0)
    ? baseLineTotal.minus(effectiveLineTotal).toDecimalPlaces(2)
    : new Prisma.Decimal('0.00');

  return {
    isPriced: true,
    baseUnitPrice: baseUnitPriceDec.toFixed(2),
    effectiveUnitPrice: effectiveUnitPriceDec.toFixed(2),
    appliedTier,
    lineSubtotal: effectiveLineTotal.toFixed(2),
    lineSavings: savingsDec.toFixed(2),
    rateSource:
      rate.rateSource || (rate.hubId ? 'HUB_OVERRIDE' : 'GLOBAL_BENCHMARK'),
  };
}

export class CartService {
  async resolveTargetHubId(user, explicitHubId, existingCart = null) {
    if (explicitHubId) {
      const hub = await marketplaceService.resolveActiveHub({
        hubId: explicitHubId,
        user,
      });
      return hub;
    }

    if (existingCart?.items?.length > 0) {
      const firstHub = existingCart.items[0].hub;
      if (firstHub) {
        return {
          id: firstHub.id,
          code: firstHub.code,
          name: firstHub.name,
          translations: firstHub.translations || {},
          cityOrTown: firstHub.cityOrTown,
          district: firstHub.district,
          state: firstHub.state,
        };
      }
    }

    const nearest = await marketplaceService.resolveActiveHub({
      hubId: null,
      user,
    });
    if (nearest) return nearest;

    const fallback = await cartRepository.findFirstActiveHub();
    if (!fallback) {
      throw new BadRequestError('No active KTC hub is currently available.');
    }
    return fallback;
  }

  async enrichCart(cart, hubOverride = null) {
    if (!cart || !Array.isArray(cart.items) || cart.items.length === 0) {
      return {
        cartId: cart?.id || null,
        hub: hubOverride,
        items: [],
        itemCount: 0,
        totalBaseQty: '0.00',
        totalSavings: '0.00',
        subtotalAmount: '0.00',
        hasUnpricedItems: false,
      };
    }

    const effectiveHub = hubOverride || cart.items[0]?.hub || null;
    const effectiveHubId = effectiveHub?.id || null;
    const varietyIds = Array.from(
      new Set(cart.items.map((item) => item.cropVarietyId))
    );
    const todayUtc = toUtcDateOnly();

    const [rates, inventories] = await Promise.all([
      marketplaceRepository.findActivePublishedRatesForVarieties({
        varietyIds,
        hubId: effectiveHubId,
        asOfDate: todayUtc,
      }),
      marketplaceRepository.findHubInventoriesForVarieties({
        varietyIds,
        hubId: effectiveHubId,
      }),
    ]);

    let subtotalDec = new Prisma.Decimal('0.00');
    let savingsDec = new Prisma.Decimal('0.00');
    let totalBaseQtyDec = new Prisma.Decimal('0.00');
    let hasUnpricedItems = false;

    const formattedItems = cart.items.map((item) => {
      const variety = item.cropVariety;
      const crop = variety?.crop || {};
      const conversions = catalogService.resolveEffectiveUnitConversions(
        crop,
        variety
      );
      const gradeCode = extractCartItemGradeCode(item);

      const hubRate = effectiveHubId
        ? rates.find(
            (r) =>
              r.cropVarietyId === item.cropVarietyId &&
              r.hubId === effectiveHubId &&
              normalizeGradeCode(r.gradeCode) === gradeCode
          )
        : null;
      const globalRate = rates.find(
        (r) =>
          r.cropVarietyId === item.cropVarietyId &&
          r.hubId === null &&
          normalizeGradeCode(r.gradeCode) === gradeCode
      );
      const fallbackRate =
        hubRate ||
        globalRate ||
        rates.find(
          (r) =>
            r.cropVarietyId === item.cropVarietyId &&
            (effectiveHubId ? r.hubId === effectiveHubId || r.hubId === null : true)
        ) ||
        null;

      const qtyDec = new Prisma.Decimal(String(item.quantity));
      const factor = new Prisma.Decimal(String(conversions[item.unit] || 1));
      const baseQtyDec = qtyDec.mul(factor).toDecimalPlaces(2);
      totalBaseQtyDec = totalBaseQtyDec.plus(baseQtyDec);

      const pricingRateInput =
        item.harvestLot && item.harvestLot.approvalStatus === 'APPROVED'
          ? {
              id: fallbackRate?.id || item.harvestLot.id,
              hubId: item.harvestLot.hubId,
              unit: item.harvestLot.unit,
              consumerSellRate: item.harvestLot.pricePerUnit,
              bulkTiers: fallbackRate?.bulkTiers || [],
              rateSource: 'HARVEST_LOT',
            }
          : fallbackRate;

      const pricing = resolveLinePricing({
        rate: pricingRateInput,
        itemUnit: item.unit,
        quantity: item.quantity,
        effectiveConversions: conversions,
      });

      if (!pricing.isPriced) {
        hasUnpricedItems = true;
      } else {
        subtotalDec = subtotalDec.plus(pricing.lineSubtotal);
        savingsDec = savingsDec.plus(pricing.lineSavings);
      }

      const stockRow = inventories.find(
        (inv) =>
          inv.cropVarietyId === item.cropVarietyId &&
          normalizeGradeCode(inv.grade) === normalizeGradeCode(item.grade)
      );

      const specList = Array.isArray(variety?.gradeSpecs)
        ? variety.gradeSpecs
        : [];
      const matchingSpec = specList.find(
        (s) => normalizeGradeCode(s?.code) === gradeCode
      );

      return {
        id: item.id,
        hubId: item.hubId,
        cropVarietyId: item.cropVarietyId,
        harvestLotId: item.harvestLotId || null,
        harvestLot: item.harvestLot
          ? {
              id: item.harvestLot.id,
              lotCode: item.harvestLot.lotCode,
              farmerDisplayName: item.harvestLot.farmerDisplayName || null,
              gradeCode: item.harvestLot.gradeCode,
              moisturePercent:
                item.harvestLot.moisturePercent != null
                  ? Number(item.harvestLot.moisturePercent)
                  : null,
              availableQty: new Prisma.Decimal(
                item.harvestLot.availableQty ?? 0
              ).toFixed(2),
              unit: item.harvestLot.unit,
            }
          : null,
        grade: item.grade,
        gradeCode,
        gradeLabel: matchingSpec?.label || gradeCode.replace(/_/g, ' '),
        gradeLabelHi: matchingSpec?.labelHi || '',
        unit: item.unit,
        baseUnit: crop.baseUnit || 'KG',
        quantity: qtyDec.toNumber(),
        baseQuantity: baseQtyDec.toNumber(),
        effectiveUnitConversions: conversions,
        variety: {
          id: variety.id,
          slug: variety.slug,
          name: variety.name,
          translations: variety.translations || {},
          imageUrl: variety.imageUrl || crop.imageUrl || null,
          cropName: crop.name || '',
          cropTranslations: crop.translations || {},
        },
        pricing,
        bulkTiers: Array.isArray(fallbackRate?.bulkTiers)
          ? fallbackRate.bulkTiers
          : [],
        rateUnit: pricingRateInput?.unit || item.unit,
        stockAvailable: stockRow
          ? {
              availableQty: new Prisma.Decimal(stockRow.availableQty || 0).toFixed(2),
              unit: stockRow.unit,
            }
          : null,
      };
    });

    return {
      cartId: cart.id,
      hub: effectiveHub
        ? {
            id: effectiveHub.id,
            code: effectiveHub.code,
            name: effectiveHub.name,
            translations: effectiveHub.translations || {},
            cityOrTown: effectiveHub.cityOrTown,
            district: effectiveHub.district,
            state: effectiveHub.state,
          }
        : null,
      items: formattedItems,
      itemCount: formattedItems.length,
      totalBaseQty: totalBaseQtyDec.toFixed(2),
      totalSavings: savingsDec.toFixed(2),
      subtotalAmount: subtotalDec.toFixed(2),
      hasUnpricedItems,
    };
  }

  async getCart(user, query = {}) {
    const [cart, hubOverride] = await Promise.all([
      cartRepository.findCartWithItemsByUserId(user.id),
      query.hubId
        ? marketplaceService.resolveActiveHub({ hubId: query.hubId, user })
        : Promise.resolve(null),
    ]);

    return this.enrichCart(cart, hubOverride);
  }

  async addItem(user, data) {
    const [variety, existingCart, selectedLot] = await Promise.all([
      catalogRepository.findVarietyById(data.cropVarietyId),
      cartRepository.ensureCartForUser(user.id),
      data.harvestLotId
        ? lotsRepository.findById(data.harvestLotId)
        : Promise.resolve(null),
    ]);

    if (
      !variety ||
      !variety.isActive ||
      !variety.crop?.isActive ||
      !variety.crop?.category
    ) {
      throw new NotFoundError('Product variety not found or inactive.');
    }

    if (data.harvestLotId) {
      if (
        !selectedLot ||
        selectedLot.cropVarietyId !== data.cropVarietyId ||
        selectedLot.approvalStatus !== 'APPROVED'
      ) {
        throw new NotFoundError(
          'Selected harvest lot not found or is not approved.'
        );
      }
      if (data.hubId && data.hubId !== selectedLot.hubId) {
        throw new BadRequestError(
          'Selected harvest lot belongs to a different KTC hub.'
        );
      }
    }

    const conversions = catalogService.resolveEffectiveUnitConversions(
      variety.crop,
      variety
    );
    if (!conversions[data.unit]) {
      throw new BadRequestError(
        `Unit ${data.unit} is not supported for ${variety.name}.`
      );
    }

    const targetHub = await this.resolveTargetHubId(
      user,
      data.hubId || selectedLot?.hubId || null,
      existingCart
    );

    const existingItems = existingCart.items || [];
    if (
      existingItems.length > 0 &&
      existingItems[0].hubId !== targetHub.id
    ) {
      throw new ConflictError(
        'Your cart contains items from another KTC hub. Clear your cart to switch hubs.'
      );
    }

    const normalizedGradeCode = normalizeGradeCode(
      data.gradeCode || selectedLot?.gradeCode || 'GRADE_A'
    );
    const sameHubVarietyItems = existingItems.filter(
      (i) => i.hubId === targetHub.id && i.cropVarietyId === variety.id
    );

    const matchingItem = sameHubVarietyItems.find(
      (i) =>
        i.unit === data.unit &&
        extractCartItemGradeCode(i) === normalizedGradeCode &&
        (i.harvestLotId || null) === (data.harvestLotId || null)
    );

    if (matchingItem) {
      const nextQty = new Prisma.Decimal(String(matchingItem.quantity))
        .plus(new Prisma.Decimal(String(data.quantity)))
        .toDecimalPlaces(2);

      await cartRepository.updateCartItem(matchingItem.id, {
        quantity: nextQty,
        metadata: {
          ...(matchingItem.metadata && typeof matchingItem.metadata === 'object'
            ? matchingItem.metadata
            : {}),
          gradeCode: normalizedGradeCode,
          unit: data.unit,
          ...(data.harvestLotId && { harvestLotId: data.harvestLotId }),
        },
      });
    } else {
      const storageGradeEnum = allocateQualityGradeSlot(
        sameHubVarietyItems,
        normalizedGradeCode
      );
      await cartRepository.createCartItem({
        cartId: existingCart.id,
        hubId: targetHub.id,
        cropVarietyId: variety.id,
        harvestLotId: data.harvestLotId || null,
        grade: storageGradeEnum,
        quantity: new Prisma.Decimal(String(data.quantity)).toDecimalPlaces(2),
        unit: data.unit,
        metadata: {
          gradeCode: normalizedGradeCode,
          unit: data.unit,
          ...(data.harvestLotId && { harvestLotId: data.harvestLotId }),
        },
      });
    }

    return this.getCart(user);
  }

  async updateItem(user, itemId, data) {
    const existingItem = await cartRepository.findCartItemByIdForUser(
      itemId,
      user.id
    );
    if (!existingItem) {
      throw new NotFoundError('Cart item not found.');
    }

    if (Number(data.quantity) <= 0) {
      await cartRepository.deleteCartItem(itemId);
      return this.getCart(user);
    }

    const nextUnit = data.unit || existingItem.unit;
    const conversions = catalogService.resolveEffectiveUnitConversions(
      existingItem.cropVariety.crop,
      existingItem.cropVariety
    );
    if (!conversions[nextUnit]) {
      throw new BadRequestError(
        `Unit ${nextUnit} is not supported for ${existingItem.cropVariety.name}.`
      );
    }

    await cartRepository.updateCartItem(itemId, {
      quantity: new Prisma.Decimal(String(data.quantity)).toDecimalPlaces(2),
      unit: nextUnit,
      metadata: {
        ...(existingItem.metadata && typeof existingItem.metadata === 'object'
          ? existingItem.metadata
          : {}),
        gradeCode: extractCartItemGradeCode(existingItem),
        unit: nextUnit,
      },
    });

    return this.getCart(user);
  }

  async removeItem(user, itemId) {
    const existingItem = await cartRepository.findCartItemByIdForUser(
      itemId,
      user.id
    );
    if (!existingItem) {
      throw new NotFoundError('Cart item not found.');
    }

    await cartRepository.deleteCartItem(itemId);
    return this.getCart(user);
  }

  async clearCart(user) {
    const cart = await cartRepository.findCartWithItemsByUserId(user.id);
    if (cart) {
      await cartRepository.clearCartItemsByCartId(cart.id);
    }
    return this.getCart(user);
  }
}

export const cartService = new CartService();
