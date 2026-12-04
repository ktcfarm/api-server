import { Prisma } from '@prisma/client';
import { marketplaceCache } from '../../core/cache/memory-cache.js';
import { NotFoundError } from '../../core/errors/app.error.js';
import { storageProvider } from '../../core/storage/storage.factory.js';
import { catalogRepository } from '../catalog/catalog.repository.js';
import { catalogService } from '../catalog/catalog.service.js';
import { hubsRepository } from '../hubs/hubs.repository.js';
import { hubsService } from '../hubs/hubs.service.js';
import { lotsRepository } from '../lots/lots.repository.js';
import { reviewsRepository } from '../reviews/reviews.repository.js';
import { marketplaceRepository } from './marketplace.repository.js';

function toUtcDateOnly(dateInput = new Date()) {
  const iso =
    dateInput instanceof Date
      ? dateInput.toISOString().slice(0, 10)
      : String(dateInput).slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

function normalizeGradeCode(raw) {
  return String(raw || 'GRADE_A')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function getDefaultGradeCode(variety) {
  const specs = variety?.gradeSpecs;
  if (Array.isArray(specs) && specs.length > 0 && specs[0]?.code) {
    return normalizeGradeCode(specs[0].code);
  }
  return 'GRADE_A';
}

function sanitizeBulkTiers(bulkTiers) {
  if (!Array.isArray(bulkTiers) || bulkTiers.length === 0) {
    return [];
  }
  return bulkTiers.map((tier) => ({
    minQty: Number(tier.minQty) || 0,
    unitPrice: Number(tier.unitPrice) || 0,
    discountPercent: Number(tier.discountPercent) || 0,
    label: tier.label ? String(tier.label) : '',
  }));
}

function formatBuyerPricing(rate) {
  if (!rate) return null;
  const sell = new Prisma.Decimal(rate.consumerSellRate ?? 0);
  return {
    rateId: rate.id,
    gradeCode: rate.gradeCode,
    consumerSellRate: sell.toFixed(2),
    unit: rate.unit,
    trend: rate.trend || 'STABLE',
    apmcDelta:
      rate.apmcDelta !== null && rate.apmcDelta !== undefined
        ? new Prisma.Decimal(rate.apmcDelta).toFixed(2)
        : null,
    effectiveDate: rate.rateDate
      ? new Date(rate.rateDate).toISOString().slice(0, 10)
      : null,
    rateSource: rate.hubId ? 'HUB_OVERRIDE' : 'GLOBAL_BENCHMARK',
    bulkTiers: sanitizeBulkTiers(rate.bulkTiers),
  };
}

function formatHubSummary(hub) {
  if (!hub) return null;
  return {
    id: hub.id,
    code: hub.code,
    name: hub.name,
    translations: hub.translations || {},
    cityOrTown: hub.cityOrTown,
    district: hub.district,
    state: hub.state,
    ...(hub.distanceKm !== undefined && { distanceKm: hub.distanceKm }),
  };
}

function formatCategorySummary(category) {
  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    translations: category.translations || {},
    icon: category.icon || null,
    imageUrl: category.imageUrl || null,
    displayOrder: category.displayOrder ?? 0,
    cropCount: category._count?.crops ?? 0,
  };
}

const DEFAULT_HOME_BANNERS = [
  {
    id: 'direct-mandi-savings',
    eyebrow: 'DIRECT MANDI EXCHANGE',
    title: 'Zero Middleman Wholesale Rates',
    subtitle: 'Lock daily APMC-benchmarked lots straight from verified KTC hubs.',
    ctaLabel: 'Browse Lots',
    actionRoute: '/buyer/categories',
    imageUrl: null,
  },
  {
    id: 'bulk-prebook-tiers',
    eyebrow: 'BULK TIER DISCOUNTS',
    title: 'Save More on 100kg+ Orders',
    subtitle: 'Unlock automatic per-kg slab pricing on grains, onions & potatoes.',
    ctaLabel: 'Explore Deals',
    actionRoute: '/buyer/categories',
    imageUrl: null,
  },
];

export class MarketplaceService {
  async resolveActiveHub({ hubId = null, user = null }) {
    if (hubId) {
      const hub = await hubsService.getHubById(hubId);
      if (!hub.isActive) {
        throw new NotFoundError('Active KTS Hub not found.');
      }
      return formatHubSummary(hub);
    }

    if (!user?.id) {
      return null;
    }

    const defaultAddr = await hubsRepository.findDefaultAddressForUser(user.id);
    if (
      !defaultAddr ||
      defaultAddr.latitude === null ||
      defaultAddr.longitude === null
    ) {
      return null;
    }

    const nearby = await hubsService.getNearbyHubs(
      {
        latitude: Number(defaultAddr.latitude),
        longitude: Number(defaultAddr.longitude),
        radiusKm: 50,
      },
      user
    );

    const nearest = Array.isArray(nearby?.hubs) ? nearby.hubs[0] : null;
    return formatHubSummary(nearest);
  }

  /**
   * Batch-resolves active PUBLISHED rates for a list of varieties with zero N+1 queries.
   * Prefers hub override over global benchmark, matching the variety's default grade first
   * and falling back to any active published grade if the primary grade is unpriced.
   */
  resolveBestRateMap(rates, varieties, hubId = null) {
    const ratesByVariety = new Map();
    for (const rate of rates) {
      const list = ratesByVariety.get(rate.cropVarietyId) || [];
      list.push(rate);
      ratesByVariety.set(rate.cropVarietyId, list);
    }

    const resolved = new Map();
    for (const variety of varieties) {
      const candidates = ratesByVariety.get(variety.id) || [];
      if (candidates.length === 0) {
        resolved.set(variety.id, null);
        continue;
      }

      const preferredGrade = getDefaultGradeCode(variety);
      const hubPreferred = hubId
        ? candidates.find(
            (r) => r.hubId === hubId && normalizeGradeCode(r.gradeCode) === preferredGrade
          )
        : null;
      const globalPreferred = candidates.find(
        (r) => r.hubId === null && normalizeGradeCode(r.gradeCode) === preferredGrade
      );
      const hubAny = hubId ? candidates.find((r) => r.hubId === hubId) : null;
      const globalAny = candidates.find((r) => r.hubId === null);

      resolved.set(
        variety.id,
        hubPreferred || globalPreferred || hubAny || globalAny || null
      );
    }

    return resolved;
  }

  buildStockSummaryMap(inventories) {
    const map = new Map();
    for (const row of inventories) {
      const prev = map.get(row.cropVarietyId) || {
        totalAvailableQty: new Prisma.Decimal(0),
        unit: row.unit,
      };
      map.set(row.cropVarietyId, {
        totalAvailableQty: prev.totalAvailableQty.plus(row.availableQty || 0),
        unit: row.unit,
      });
    }
    return map;
  }

  formatMarketplaceProduct(variety, rateRecord, stockEntry = null) {
    const pricing = formatBuyerPricing(rateRecord);
    const crop = variety.crop || {};
    const category = crop.category || null;

    return {
      id: variety.id,
      slug: variety.slug,
      name: variety.name,
      translations: variety.translations || {},
      imageUrl: variety.imageUrl || crop.imageUrl || null,
      baseUnit: crop.baseUnit || 'KG',
      perishabilityType: crop.perishabilityType || 'NON_PERISHABLE',
      shelfLifeDays: crop.shelfLifeDays ?? null,
      effectiveUnitConversions:
        variety.effectiveUnitConversions ||
        catalogService.resolveEffectiveUnitConversions(crop, variety),
      gradeSpecs: Array.isArray(variety.gradeSpecs) ? variety.gradeSpecs : [],
      crop: {
        id: crop.id,
        slug: crop.slug,
        name: crop.name,
        translations: crop.translations || {},
      },
      category: category
        ? {
            id: category.id,
            slug: category.slug,
            name: category.name,
            translations: category.translations || {},
          }
        : null,
      pricing,
      stockSummary: stockEntry
        ? {
            availableQty: stockEntry.totalAvailableQty.toFixed(2),
            unit: stockEntry.unit,
            inStock: stockEntry.totalAvailableQty.gt(0),
          }
        : null,
    };
  }

  async enrichVarietiesWithPricing(varieties, hubId = null) {
    if (!Array.isArray(varieties) || varieties.length === 0) {
      return [];
    }

    const varietyIds = varieties.map((v) => v.id);
    const todayUtc = toUtcDateOnly();

    const [rates, inventories] = await Promise.all([
      marketplaceRepository.findActivePublishedRatesForVarieties({
        varietyIds,
        hubId,
        asOfDate: todayUtc,
      }),
      marketplaceRepository.findHubInventoriesForVarieties({
        varietyIds,
        hubId,
      }),
    ]);

    const bestRateMap = this.resolveBestRateMap(rates, varieties, hubId);
    const stockMap = this.buildStockSummaryMap(inventories);

    return varieties.map((variety) =>
      this.formatMarketplaceProduct(
        variety,
        bestRateMap.get(variety.id) || null,
        stockMap.get(variety.id) || null
      )
    );
  }

  formatTickerItems(rawRates, hubId = null, limit = 8) {
    const deduped = new Map();

    // Prefer hub-specific overrides over global benchmarks for identical (variety, grade).
    const ordered = [...rawRates].sort((a, b) => {
      const aHubScore = hubId && a.hubId === hubId ? 1 : 0;
      const bHubScore = hubId && b.hubId === hubId ? 1 : 0;
      return bHubScore - aHubScore;
    });

    for (const rate of ordered) {
      const key = `${rate.cropVarietyId}:${normalizeGradeCode(rate.gradeCode)}`;
      if (deduped.has(key)) continue;

      const variety = rate.cropVariety;
      const crop = variety?.crop;
      deduped.set(key, {
        rateId: rate.id,
        varietyId: rate.cropVarietyId,
        varietyName: variety?.name || '',
        varietyTranslations: variety?.translations || {},
        cropName: crop?.name || '',
        cropTranslations: crop?.translations || {},
        imageUrl: variety?.imageUrl || crop?.imageUrl || null,
        gradeCode: rate.gradeCode,
        consumerSellRate: new Prisma.Decimal(rate.consumerSellRate ?? 0).toFixed(2),
        unit: rate.unit,
        trend: rate.trend || 'STABLE',
        apmcDelta:
          rate.apmcDelta !== null && rate.apmcDelta !== undefined
            ? new Prisma.Decimal(rate.apmcDelta).toFixed(2)
            : null,
        rateSource: rate.hubId ? 'HUB_OVERRIDE' : 'GLOBAL_BENCHMARK',
      });

      if (deduped.size >= limit) break;
    }

    return Array.from(deduped.values());
  }

  async buildHomePayload({
    activeHub,
    categoriesResult,
    varietiesResult,
    rawTickerRates,
    tickerLimit,
  }) {
    const effectiveHubId = activeHub?.id || null;
    const featuredProducts = await this.enrichVarietiesWithPricing(
      varietiesResult.items,
      effectiveHubId
    );

    return {
      activeHub,
      banners: DEFAULT_HOME_BANNERS,
      liveTicker: this.formatTickerItems(rawTickerRates, effectiveHubId, tickerLimit),
      categories: categoriesResult.items.map(formatCategorySummary),
      featuredProducts,
    };
  }

  async getHome(query = {}, user = null) {
    const featuredLimit = Number(query.featuredLimit) || 8;
    const tickerLimit = Number(query.tickerLimit) || 8;
    const explicitHubId = query.hubId || null;

    // Resolve nearest hub upfront only when authenticated user omits hubId so all callers share hub buckets.
    const resolvedUserHub =
      !explicitHubId && user?.id
        ? await this.resolveActiveHub({ hubId: null, user })
        : null;
    const cacheHubId = explicitHubId || resolvedUserHub?.id || null;
    const cacheKey = `home:${cacheHubId || 'global'}:${featuredLimit}:${tickerLimit}`;

    const cached = marketplaceCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const todayUtc = toUtcDateOnly();
    const [validatedHub, categoriesResult, varietiesResult, rawTickerRates] =
      await Promise.all([
        explicitHubId
          ? this.resolveActiveHub({ hubId: explicitHubId, user })
          : Promise.resolve(resolvedUserHub),
        catalogService.listPublicCategories({
          page: 1,
          limit: 50,
          sortBy: 'displayOrder',
          sortOrder: 'asc',
          includeTotal: false,
        }),
        catalogService.listPublicVarieties({
          page: 1,
          limit: featuredLimit,
          sortBy: 'name',
          sortOrder: 'asc',
          includeTotal: false,
        }),
        marketplaceRepository.findTopPublishedTickerRates({
          hubId: cacheHubId,
          asOfDate: todayUtc,
          take: Math.max(tickerLimit * 3, 24),
        }),
      ]);

    const response = await this.buildHomePayload({
      activeHub: validatedHub,
      categoriesResult,
      varietiesResult,
      rawTickerRates,
      tickerLimit,
    });

    return marketplaceCache.set(cacheKey, response);
  }

  async listCategories(query = {}) {
    const limit = Number(query.limit) || 50;
    const normalizedSearch = String(query.search || '').trim().toLowerCase();
    const cacheKey = `categories:${limit}:${normalizedSearch}`;
    const cached = marketplaceCache.get(cacheKey);
    if (cached) {
      return cached;
    }

    const result = await catalogService.listPublicCategories({
      page: 1,
      limit,
      search: query.search,
      sortBy: 'displayOrder',
      sortOrder: 'asc',
    });

    const response = {
      items: result.items.map(formatCategorySummary),
      meta: result.meta,
    };

    return marketplaceCache.set(cacheKey, response);
  }

  async listProducts(query = {}, user = null) {
    const hubId = query.hubId || null;
    const isPriceSort =
      query.sortBy === 'priceAsc' || query.sortBy === 'priceDesc';

    const page = Number(query.page) || 1;
    const limit = Number(query.limit) || 20;

    const [resolvedHub, varietiesResult] = await Promise.all([
      hubId ? this.resolveActiveHub({ hubId, user }) : Promise.resolve(null),
      catalogService.listPublicVarieties({
        page: isPriceSort ? 1 : page,
        limit: isPriceSort ? 200 : limit,
        search: query.search,
        categoryId: query.categoryId,
        cropId: query.cropId,
        perishabilityType: query.perishabilityType,
        grade: query.grade,
        sortBy: isPriceSort ? 'name' : query.sortBy || 'name',
        sortOrder: query.sortBy === 'createdAt' ? 'desc' : 'asc',
      }),
    ]);
    const effectiveHubId = resolvedHub?.id || null;

    const enriched = await this.enrichVarietiesWithPricing(
      varietiesResult.items,
      effectiveHubId
    );

    if (!isPriceSort) {
      return {
        items: enriched,
        meta: varietiesResult.meta,
      };
    }

    const sorted = [...enriched].sort((a, b) => {
      const aPrice = a.pricing ? Number(a.pricing.consumerSellRate) : null;
      const bPrice = b.pricing ? Number(b.pricing.consumerSellRate) : null;
      if (aPrice === null && bPrice === null) return 0;
      if (aPrice === null) return 1;
      if (bPrice === null) return -1;
      return query.sortBy === 'priceAsc' ? aPrice - bPrice : bPrice - aPrice;
    });

    const total = sorted.length;
    const start = (page - 1) * limit;
    return {
      items: sorted.slice(start, start + limit),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getProductById(varietyId, query = {}, user = null) {
    const explicitHubId = query.hubId || null;
    const todayUtc = toUtcDateOnly();
    const canPrefetchHubScoped = Boolean(explicitHubId || !user?.id);

    const [
      variety,
      resolvedHubOrNull,
      userDefaultAddr,
      approvedLots,
      approvedReviews,
      prefetchedRates,
      prefetchedInventories,
    ] = await Promise.all([
      catalogRepository.findPublicVarietyById(varietyId),
      explicitHubId
        ? this.resolveActiveHub({ hubId: explicitHubId, user })
        : Promise.resolve(null),
      user?.id
        ? hubsRepository.findDefaultAddressForUser(user.id)
        : Promise.resolve(null),
      lotsRepository.findApprovedLotsByVariety(varietyId),
      reviewsRepository.findApprovedReviewsForVariety(varietyId, 50),
      canPrefetchHubScoped
        ? marketplaceRepository.findActivePublishedRatesForVarieties({
            varietyIds: [varietyId],
            hubId: explicitHubId,
            asOfDate: todayUtc,
          })
        : Promise.resolve(null),
      canPrefetchHubScoped
        ? marketplaceRepository.findHubInventoriesForVarieties({
            varietyIds: [varietyId],
            hubId: explicitHubId,
          })
        : Promise.resolve(null),
    ]);

    if (
      !variety ||
      !variety.isActive ||
      !variety.crop?.isActive ||
      !variety.crop?.category
    ) {
      throw new NotFoundError('Product variety not found.');
    }

    let activeHub = resolvedHubOrNull;
    if (!activeHub && !explicitHubId && userDefaultAddr?.latitude != null && userDefaultAddr?.longitude != null) {
      const nearby = await hubsService.getNearbyHubs(
        {
          latitude: Number(userDefaultAddr.latitude),
          longitude: Number(userDefaultAddr.longitude),
          radiusKm: 50,
        },
        user
      );
      const nearest = Array.isArray(nearby?.hubs) ? nearby.hubs[0] : null;
      activeHub = formatHubSummary(nearest);
    }

    const effectiveHubId = activeHub?.id || null;

    const [rates, inventories] = canPrefetchHubScoped
      ? [prefetchedRates, prefetchedInventories]
      : await Promise.all([
          marketplaceRepository.findActivePublishedRatesForVarieties({
            varietyIds: [varietyId],
            hubId: effectiveHubId,
            asOfDate: todayUtc,
          }),
          marketplaceRepository.findHubInventoriesForVarieties({
            varietyIds: [varietyId],
            hubId: effectiveHubId,
          }),
        ]);

    const bestRateMap = this.resolveBestRateMap(
      rates,
      [variety],
      effectiveHubId
    );
    const stockMap = this.buildStockSummaryMap(inventories);
    const baseProduct = this.formatMarketplaceProduct(
      variety,
      bestRateMap.get(variety.id) || null,
      stockMap.get(variety.id) || null
    );

    const specList = Array.isArray(variety.gradeSpecs) ? variety.gradeSpecs : [];
    const specByCode = new Map(
      specList
        .filter((s) => s?.code)
        .map((s) => [normalizeGradeCode(s.code), s])
    );

    const orderedCodes = [];
    const pushCode = (raw) => {
      const code = normalizeGradeCode(raw);
      if (code && !orderedCodes.includes(code)) {
        orderedCodes.push(code);
      }
    };

    for (const spec of specList) {
      if (spec?.code) pushCode(spec.code);
    }
    for (const rate of rates) {
      if (rate?.gradeCode) pushCode(rate.gradeCode);
    }
    for (const lot of approvedLots) {
      if (lot?.gradeCode) pushCode(lot.gradeCode);
    }
    if (orderedCodes.length === 0) {
      pushCode('GRADE_A');
    }

    const gradeRates = orderedCodes.map((code) => {
      const hubMatch = effectiveHubId
        ? rates.find(
            (r) =>
              r.hubId === effectiveHubId &&
              normalizeGradeCode(r.gradeCode) === code
          )
        : null;
      const globalMatch = rates.find(
        (r) => r.hubId === null && normalizeGradeCode(r.gradeCode) === code
      );
      const spec = specByCode.get(code);
      const stockRow = inventories.find(
        (inv) => normalizeGradeCode(inv.grade) === code
      );

      return {
        gradeCode: code,
        label: spec?.label || code.replace(/_/g, ' '),
        labelHi: spec?.labelHi || '',
        maxMoisturePercent: spec?.maxMoisturePercent ?? null,
        maxForeignMatterPercent: spec?.maxForeignMatterPercent ?? null,
        notes: spec?.notes || '',
        pricing: formatBuyerPricing(hubMatch || globalMatch || null),
        stockSummary: stockRow
          ? {
              availableQty: new Prisma.Decimal(stockRow.availableQty || 0).toFixed(2),
              unit: stockRow.unit,
              inStock: new Prisma.Decimal(stockRow.availableQty || 0).gt(0),
            }
          : null,
      };
    });

    const selectedGrade =
      gradeRates.find((g) => g.pricing !== null) || gradeRates[0] || null;
    const meta =
      variety.metadata && typeof variety.metadata === 'object'
        ? variety.metadata
        : {};
    const rawFarmer =
      meta.featuredFarmer && typeof meta.featuredFarmer === 'object'
        ? meta.featuredFarmer
        : null;

    const originLat =
      userDefaultAddr?.latitude != null
        ? Number(userDefaultAddr.latitude)
        : activeHub?.latitude != null
          ? Number(activeHub.latitude)
          : null;
    const originLng =
      userDefaultAddr?.longitude != null
        ? Number(userDefaultAddr.longitude)
        : activeHub?.longitude != null
          ? Number(activeHub.longitude)
          : null;

    const supplierLots = formatSupplierLots(approvedLots, originLat, originLng);
    const primaryLot = supplierLots[0] || null;

    const galleryCandidates = [
      ...(Array.isArray(variety.galleryUrls) ? variety.galleryUrls : []),
      variety.imageUrl,
      variety.crop?.imageUrl,
    ].filter((u) => typeof u === 'string' && u.trim().length > 0);
    const galleryImages = Array.from(new Set(galleryCandidates));

    const reviewsSummary = buildReviewsSummary(approvedReviews);

    const featuredFarmer = primaryLot?.farmer
      ? {
          name: primaryLot.farmer.name,
          avatarUrl: primaryLot.farmer.avatarUrl,
          farmName: primaryLot.farmer.locationLabel || primaryLot.hubName,
          villageOrCity: primaryLot.farmer.locationLabel || primaryLot.hubCity,
          verified: primaryLot.farmer.isKycVerified,
          curingLabel: variety.curingLabel || meta.curingLabel || 'Farm Sorted',
        }
      : rawFarmer && rawFarmer.name
        ? {
            name: String(rawFarmer.name),
            avatarUrl: rawFarmer.avatarUrl ? String(rawFarmer.avatarUrl) : null,
            farmName: rawFarmer.farmName ? String(rawFarmer.farmName) : '',
            villageOrCity: rawFarmer.villageOrCity
              ? String(rawFarmer.villageOrCity)
              : '',
            verified: rawFarmer.verified !== false,
            curingLabel: variety.curingLabel || meta.curingLabel || 'Farm Sorted',
          }
        : null;

    const dynamicSpecs = buildDynamicSpecs({
      customSpecs: meta.customSpecs,
      selectedGrade,
      crop: variety.crop,
    });

    return {
      activeHub,
      product: {
        ...baseProduct,
        galleryImages,
        description:
          variety.description ||
          (meta.description ? String(meta.description) : null),
        descriptionHi:
          variety.descriptionHi ||
          (meta.descriptionHi ? String(meta.descriptionHi) : null),
        originRegion:
          variety.originRegion ||
          (meta.originRegion ? String(meta.originRegion) : null),
        packagingSpec:
          variety.packagingSpec ||
          (meta.packagingSpec ? String(meta.packagingSpec) : null),
        curingLabel:
          variety.curingLabel ||
          (meta.curingLabel ? String(meta.curingLabel) : null),
        certificateUrl: variety.certificateUrl || null,
        featuredFarmer,
        supplierLots,
        nearbyShops: supplierLots,
        specs: dynamicSpecs,
        gradingSpecs: {
          baseUnit: variety.crop?.baseUnit || 'KG',
          shelfLifeDays: variety.crop?.shelfLifeDays ?? null,
          standardMoistureThreshold:
            variety.crop?.standardMoistureThreshold != null
              ? Number(variety.crop.standardMoistureThreshold)
              : null,
          gradeSpecs: baseProduct.gradeSpecs,
          specs: dynamicSpecs,
        },
        reviewsSummary,
        gradeRates,
        selectedGradeCode: selectedGrade?.gradeCode || 'GRADE_A',
        selectedPricing: selectedGrade?.pricing || null,
      },
    };
  }
}

function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  if (
    lat1 == null ||
    lon1 == null ||
    lat2 == null ||
    lon2 == null ||
    Number.isNaN(lat1) ||
    Number.isNaN(lon1) ||
    Number.isNaN(lat2) ||
    Number.isNaN(lon2)
  ) {
    return null;
  }
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

function formatBatchAge(dateValue) {
  if (!dateValue) return 'Fresh batch';
  const diffMs = Math.max(0, Date.now() - new Date(dateValue).getTime());
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 1) return 'Batch: Just now';
  if (hours < 24) return `Batch: ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Batch: ${days}d ago`;
}

function resolvePublicMediaUrl(keyOrUrl) {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return null;
  const trimmed = keyOrUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  try {
    return storageProvider.getPublicUrl(trimmed);
  } catch {
    return null;
  }
}

function buildDynamicSpecs({ customSpecs, selectedGrade, crop }) {
  if (Array.isArray(customSpecs) && customSpecs.length > 0) {
    const cleaned = customSpecs
      .filter((s) => s && typeof s === 'object' && s.label && s.value)
      .map((s) => ({
        label: String(s.label).trim(),
        value: String(s.value).trim(),
        ...(s.icon ? { icon: String(s.icon).trim() } : {}),
      }));
    if (cleaned.length > 0) return cleaned;
  }

  const moisture =
    selectedGrade?.maxMoisturePercent ??
    (crop?.standardMoistureThreshold != null
      ? Number(crop.standardMoistureThreshold)
      : null);
  const shelfLife = crop?.shelfLifeDays ?? null;
  const foreignMatter = selectedGrade?.maxForeignMatterPercent ?? null;
  const baseUnit = crop?.baseUnit || 'KG';

  return [
    {
      label: 'Moisture Limit',
      value: moisture != null ? `≤ ${Number(moisture).toFixed(1)}%` : 'Standard',
      icon: 'moisture',
    },
    {
      label: 'Shelf Life',
      value: shelfLife != null ? `${shelfLife} days` : 'Seasonal',
      icon: 'shelf_life',
    },
    {
      label: 'Foreign Matter',
      value:
        foreignMatter != null
          ? `≤ ${Number(foreignMatter).toFixed(1)}%`
          : 'Cleaned Lot',
      icon: 'purity',
    },
    {
      label: 'Base Unit',
      value: baseUnit,
      icon: 'unit',
    },
  ];
}

function formatSupplierLots(lots, originLat, originLng) {
  if (!Array.isArray(lots) || lots.length === 0) {
    return [];
  }

  const avatarMap = new Map();
  for (const lot of lots) {
    const key = lot.farmer?.avatarKey;
    if (typeof key === 'string' && key.trim().length > 0 && !avatarMap.has(key)) {
      avatarMap.set(key, resolvePublicMediaUrl(key));
    }
  }

  return lots.map((lot) => {
    const hubLat = lot.hub?.latitude != null ? Number(lot.hub.latitude) : null;
    const hubLng = lot.hub?.longitude != null ? Number(lot.hub.longitude) : null;
    const distanceKm = haversineDistanceKm(originLat, originLng, hubLat, hubLng);
    const farmerProfile = lot.farmer?.farmerProfile;
    const farmerVillage = farmerProfile
      ? [farmerProfile.village, farmerProfile.district].filter(Boolean).join(', ')
      : '';
    const moisturePct =
      lot.moisturePercent != null ? Number(lot.moisturePercent) : null;
    const farmerAvatarUrl = lot.farmer?.avatarKey
      ? avatarMap.get(lot.farmer.avatarKey) || null
      : null;
    const hasLinkedFarmer = Boolean(
      lot.farmerId ||
        lot.farmer?.name ||
        (lot.farmerDisplayName && lot.farmerDisplayName.trim().length > 0)
    );
    const resolvedFarmerName =
      lot.farmer?.name || lot.farmerDisplayName || '';
    const isKycVerified = Boolean(
      lot.isVerifiedLot || farmerProfile?.kycStatus === 'VERIFIED'
    );

    return {
      id: lot.id,
      harvestLotId: lot.id,
      lotCode: lot.lotCode,
      hubId: lot.hubId,
      hubName: lot.hub?.name || '',
      hubCode: lot.hub?.code || '',
      hubCity: lot.hub?.cityOrTown || '',
      hubState: lot.hub?.state || '',
      distanceKm,
      farmerId: lot.farmerId || null,
      farmerName: resolvedFarmerName || lot.hub?.name || 'KTC Partner',
      farmerVillage: farmerVillage || lot.hub?.cityOrTown || '',
      farmerAvatarUrl,
      isVerified: isKycVerified,
      farmer: hasLinkedFarmer
        ? {
            id: lot.farmerId || null,
            name: resolvedFarmerName || 'KTC Partner Grower',
            avatarUrl: farmerAvatarUrl,
            village: farmerProfile?.village || null,
            district: farmerProfile?.district || null,
            state: farmerProfile?.state || null,
            locationLabel: farmerVillage || lot.hub?.cityOrTown || '',
            isKycVerified,
          }
        : null,
      gradeCode: normalizeGradeCode(lot.gradeCode),
      unit: lot.unit,
      availableQty: new Prisma.Decimal(lot.availableQty ?? 0).toFixed(2),
      pricePerUnit: new Prisma.Decimal(lot.pricePerUnit ?? 0).toFixed(2),
      strikePricePerUnit:
        lot.strikePricePerUnit != null
          ? new Prisma.Decimal(lot.strikePricePerUnit).toFixed(2)
          : null,
      moisturePercent: moisturePct,
      moisturePct,
      harvestedAt: lot.harvestedAt,
      batchAgeLabel: formatBatchAge(lot.harvestedAt),
    };
  });
}

function getInitials(name) {
  const parts = String(name || 'KB')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'KB';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function buildReviewsSummary(reviews) {
  const list = Array.isArray(reviews) ? reviews : [];
  const totalReviews = list.length;
  if (totalReviews === 0) {
    return {
      averageRating: 0,
      totalReviews: 0,
      repeatBuyerRate: 0,
      ratingBreakdown: [5, 4, 3, 2, 1].map((stars) => ({
        stars,
        count: 0,
        percent: 0,
      })),
      recentReviews: [],
    };
  }

  let ratingSum = 0;
  let repeatCount = 0;
  const bucketCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

  const recentReviews = list.map((r) => {
    const clamped = Math.max(1, Math.min(5, Number(r.rating) || 5));
    ratingSum += clamped;
    bucketCounts[clamped] += 1;
    if (r.isRepeatBuyer) repeatCount += 1;

    const buyerName = r.buyer?.name || 'Verified Buyer';
    const company =
      r.buyer?.buyerProfile?.businessName ||
      r.buyer?.buyerProfile?.city ||
      'Wholesale Buyer';
    const highlights = Array.isArray(r.highlights) ? r.highlights : [];
    const photoUrls = Array.isArray(r.photoUrls) ? r.photoUrls : [];
    const isGradeAPlus =
      String(r.harvestLot?.gradeCode || '').includes('GRADE_A') ||
      highlights.some((h) => h.toLowerCase().includes('grade a'));

    return {
      id: r.id,
      buyerName,
      initials: getInitials(buyerName),
      company,
      rating: clamped,
      title: r.title || null,
      comment: r.comment,
      highlights,
      auditMetrics: r.auditMetrics || null,
      photoUrls,
      hasPhoto: photoUrls.length > 0,
      isVerifiedBuyer: Boolean(r.isVerifiedBuyer),
      isRepeatBuyer: Boolean(r.isRepeatBuyer),
      isGradeAPlus,
      lotCode: r.harvestLot?.lotCode || null,
      orderNumber: r.order?.orderNumber || null,
      createdAt: r.createdAt,
    };
  });

  const averageRating = Math.round((ratingSum / totalReviews) * 10) / 10;
  const repeatBuyerRate = Math.round((repeatCount / totalReviews) * 100);
  const ratingBreakdown = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: bucketCounts[stars],
    percent: Math.round((bucketCounts[stars] / totalReviews) * 100),
  }));

  return {
    averageRating,
    totalReviews,
    repeatBuyerRate,
    ratingBreakdown,
    recentReviews,
  };
}

export const marketplaceService = new MarketplaceService();
