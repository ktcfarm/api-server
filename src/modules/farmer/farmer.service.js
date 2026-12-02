import crypto from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../core/errors/app.error.js';
import { prisma } from '../../core/database/prisma.js';
import { storageProvider } from '../../core/storage/storage.factory.js';
import { hubsRepository } from '../hubs/hubs.repository.js';
import { farmerRepository } from './farmer.repository.js';

const DEFAULT_DAILY_SLOTS = [
  { start: '07:00 AM', end: '09:00 AM', startHour: 7, endHour: 9, capacity: 12 },
  { start: '09:00 AM', end: '11:00 AM', startHour: 9, endHour: 11, capacity: 15 },
  { start: '11:00 AM', end: '01:00 PM', startHour: 11, endHour: 13, capacity: 12 },
  { start: '01:00 PM', end: '03:00 PM', startHour: 13, endHour: 15, capacity: 10 },
  { start: '03:00 PM', end: '05:00 PM', startHour: 15, endHour: 17, capacity: 12 },
  { start: '05:00 PM', end: '07:00 PM', startHour: 17, endHour: 19, capacity: 8 },
];

const IST_OFFSET_MS = 330 * 60 * 1000;

function getIstNowParts() {
  const ist = new Date(Date.now() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return {
    dateStr: `${year}-${month}-${day}`,
    hour: ist.getUTCHours(),
  };
}

function addDaysToYmd(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function parseYmdUtcDate(ymd) {
  return new Date(`${ymd}T00:00:00.000Z`);
}

function convertRateToUnit(rate, fromUnit, toUnit) {
  const numeric = Number(rate || 0);
  if (fromUnit === toUnit) return numeric;
  if (fromUnit === 'QUINTAL' && toUnit === 'KG') return numeric / 100;
  if (fromUnit === 'KG' && toUnit === 'QUINTAL') return numeric * 100;
  return numeric;
}

function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (
    lat1 == null ||
    lon1 == null ||
    lat2 == null ||
    lon2 == null ||
    Number.isNaN(Number(lat1)) ||
    Number.isNaN(Number(lon1)) ||
    Number.isNaN(Number(lat2)) ||
    Number.isNaN(Number(lon2))
  ) {
    return null;
  }
  const toRad = (deg) => (Number(deg) * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLon = toRad(Number(lon2) - Number(lon1));
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((r * c).toFixed(2));
}

function formatHubSummary(hub, distanceKm = null) {
  if (!hub) return null;
  return {
    id: hub.id,
    code: hub.code,
    name: hub.name,
    translations: hub.translations || {},
    addressLine: hub.addressLine || null,
    cityOrTown: hub.cityOrTown || null,
    district: hub.district || null,
    state: hub.state || null,
    pinCode: hub.pinCode || null,
    latitude: hub.latitude != null ? Number(hub.latitude) : null,
    longitude: hub.longitude != null ? Number(hub.longitude) : null,
    operatingHours: hub.operatingHours || '07:00 AM - 07:00 PM',
    distanceKm,
  };
}

function mapGradeCodeToEnum(gradeCode) {
  const normalized = String(gradeCode || 'GRADE_A').toUpperCase();
  if (['GRADE_A', 'GRADE_B', 'GRADE_C', 'ORGANIC', 'EXPORT'].includes(normalized)) {
    return normalized;
  }
  return 'GRADE_A';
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

function generateTokenNumber(hubCode = 'KTC') {
  const prefix =
    String(hubCode || 'KTC')
      .replace(/[^A-Z0-9]/gi, '')
      .toUpperCase()
      .slice(0, 3) || 'KTC';
  const rand = crypto.randomInt(100000, 999999);
  return `TKN-${prefix}-${rand}`;
}

async function formatSupplyToken(token) {
  const photoKeys = Array.isArray(token.produceListing?.photos)
    ? token.produceListing.photos
    : [];
  const resolvedPhotos = (
    await Promise.all(photoKeys.map((k) => resolvePublicMediaUrl(k)))
  ).filter(Boolean);

  const imageUrl =
    (await resolvePublicMediaUrl(token.cropVariety?.imageUrl)) ||
    (await resolvePublicMediaUrl(token.cropVariety?.crop?.imageUrl)) ||
    null;

  const addressParts = [
    token.hub?.addressLine,
    token.hub?.cityOrTown,
    token.hub?.district,
    token.hub?.state,
  ]
    .map((p) => (p ? String(p).trim() : ''))
    .filter(Boolean);
  const uniqueAddressParts = [];
  for (const part of addressParts) {
    if (
      !uniqueAddressParts.some(
        (existing) => existing.toLowerCase() === part.toLowerCase()
      )
    ) {
      uniqueAddressParts.push(part);
    }
  }
  const baseHubAddress = uniqueAddressParts.join(', ');
  const hubAddress =
    baseHubAddress && token.hub?.pinCode
      ? `${baseHubAddress} - ${token.hub.pinCode}`
      : baseHubAddress || null;
  const hubLatitude =
    token.hub?.latitude != null ? Number(token.hub.latitude) : null;
  const hubLongitude =
    token.hub?.longitude != null ? Number(token.hub.longitude) : null;

  return {
    id: token.id,
    tokenNumber: token.tokenNumber,
    status: token.status,
    cropVarietyId: token.cropVarietyId,
    cropId: token.cropVariety?.crop?.id || null,
    cropName: token.cropVariety?.crop?.name || 'Crop',
    cropTranslations: token.cropVariety?.crop?.translations || {},
    varietyName: token.cropVariety?.name || 'Variety',
    varietyTranslations: token.cropVariety?.translations || {},
    imageUrl,
    grade: token.grade,
    gradeCode: token.gradeCode || token.grade || 'GRADE_A',
    hubId: token.hubId,
    hubCode: token.hub?.code || null,
    hubName: token.hub?.name || 'KTS Hub',
    hubTranslations: token.hub?.translations || {},
    hubAddress,
    hubAddressLine: token.hub?.addressLine || null,
    hubCity: token.hub?.cityOrTown || null,
    hubDistrict: token.hub?.district || null,
    hubState: token.hub?.state || null,
    hubPinCode: token.hub?.pinCode || null,
    hubLatitude,
    hubLongitude,
    hub: token.hub
      ? {
          id: token.hub.id,
          code: token.hub.code,
          name: token.hub.name,
          translations: token.hub.translations || {},
          address: hubAddress,
          addressLine: token.hub.addressLine || null,
          cityOrTown: token.hub.cityOrTown || null,
          district: token.hub.district || null,
          state: token.hub.state || null,
          pinCode: token.hub.pinCode || null,
          latitude: hubLatitude,
          longitude: hubLongitude,
        }
      : null,
    slotDate:
      token.slotDate instanceof Date
        ? token.slotDate.toISOString().slice(0, 10)
        : String(token.slotDate).slice(0, 10),
    slotStartTime: token.slotStartTime,
    slotEndTime: token.slotEndTime,
    estimatedQuantity: Number(token.estimatedQuantity),
    unit: token.unit,
    lockedRatePerUnit: Number(token.lockedRatePerUnit),
    estimatedPayout: Number(token.estimatedPayout),
    vehicleType: token.vehicleType,
    vehicleNumber: token.vehicleNumber || '',
    qrPayload: token.qrPayload,
    photos: resolvedPhotos,
    notes: token.metadata?.notes || null,
    grn: token.goodsReceiptNote
      ? {
          id: token.goodsReceiptNote.id,
          grnNumber: token.goodsReceiptNote.grnNumber,
          netBillableWeight: Number(token.goodsReceiptNote.netBillableWeight),
          netPayableAmount: Number(token.goodsReceiptNote.netPayableAmount),
          paymentStatus: token.goodsReceiptNote.paymentStatus,
          issuedAt: token.goodsReceiptNote.issuedAt,
        }
      : null,
    createdAt: token.createdAt,
    updatedAt: token.updatedAt,
  };
}

export class FarmerService {
  async resolveFarmerHub(userId, requestedHubId = null) {
    let farmerProfile = null;
    let farmAddress = null;
    if (userId) {
      const ctx = await farmerRepository.findFarmerHubContext(userId);
      farmerProfile = ctx.farmerProfile;
      farmAddress = ctx.farmAddress;
    }

    if (requestedHubId) {
      const explicitHub = await hubsRepository.findHubById(requestedHubId);
      if (explicitHub && explicitHub.isActive) {
        const distanceKm = calculateDistanceKm(
          farmAddress?.latitude,
          farmAddress?.longitude,
          explicitHub.latitude,
          explicitHub.longitude
        );
        return {
          hub: explicitHub,
          distanceKm,
          isFallbackHub: false,
          farmerProfile,
          farmAddress,
        };
      }
    }

    if (farmerProfile?.assignedHub?.isActive) {
      let distanceKm = null;
      if (farmAddress?.latitude != null && farmAddress?.longitude != null) {
        const nearby = await hubsRepository.findNearbyHubs(
          Number(farmAddress.longitude),
          Number(farmAddress.latitude),
          500000
        );
        const match = nearby.find((h) => h.id === farmerProfile.assignedHub.id);
        if (match?.distanceKm != null) {
          distanceKm = Number(match.distanceKm);
        } else {
          distanceKm = calculateDistanceKm(
            farmAddress.latitude,
            farmAddress.longitude,
            farmerProfile.assignedHub.latitude,
            farmerProfile.assignedHub.longitude
          );
        }
      }
      return {
        hub: farmerProfile.assignedHub,
        distanceKm,
        isFallbackHub: false,
        farmerProfile,
        farmAddress,
      };
    }

    if (farmAddress?.latitude != null && farmAddress?.longitude != null) {
      const nearby = await hubsRepository.findNearbyHubs(
        Number(farmAddress.longitude),
        Number(farmAddress.latitude),
        250000
      );
      if (nearby.length > 0) {
        return {
          hub: nearby[0],
          distanceKm:
            nearby[0].distanceKm != null ? Number(nearby[0].distanceKm) : null,
          isFallbackHub: false,
          farmerProfile,
          farmAddress,
        };
      }
    }

    const fallbackHub = await farmerRepository.findFirstActiveHub();
    return {
      hub: fallbackHub,
      distanceKm: null,
      isFallbackHub: Boolean(fallbackHub),
      farmerProfile,
      farmAddress,
    };
  }

  async getMandiRates(query, user) {
    const { hub, distanceKm, isFallbackHub } = await this.resolveFarmerHub(
      user?.id || null,
      query.hubId || null
    );

    const rates = await farmerRepository.findActiveProcurementRates({
      hubId: hub?.id || null,
      asOfDate: new Date(),
    });

    const selectedByVarietyGrade = new Map();
    for (const rate of rates) {
      const key = `${rate.cropVarietyId}:${rate.gradeCode || rate.grade || 'GRADE_A'}`;
      const existing = selectedByVarietyGrade.get(key);
      if (!existing) {
        selectedByVarietyGrade.set(key, rate);
        continue;
      }
      const existingIsHubOverride = Boolean(hub && existing.hubId === hub.id);
      const currentIsHubOverride = Boolean(hub && rate.hubId === hub.id);
      if (currentIsHubOverride && !existingIsHubOverride) {
        selectedByVarietyGrade.set(key, rate);
      }
    }

    const searchLower = query.search ? String(query.search).trim().toLowerCase() : '';
    const categoryIdFilter = query.categoryId || null;

    const rawItems = Array.from(selectedByVarietyGrade.values()).filter((r) => {
      const crop = r.cropVariety?.crop;
      const category = crop?.category;
      if (categoryIdFilter && category?.id !== categoryIdFilter) {
        return false;
      }
      if (!searchLower) return true;

      const textPool = [
        crop?.name,
        crop?.translations?.en,
        crop?.translations?.hi,
        r.cropVariety?.name,
        r.cropVariety?.translations?.en,
        r.cropVariety?.translations?.hi,
        category?.name,
        category?.translations?.en,
        category?.translations?.hi,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return textPool.includes(searchLower);
    });

    const items = await Promise.all(
      rawItems.map(async (r) => {
        const crop = r.cropVariety.crop;
        const category = crop.category;
        const rateUnit = r.unit || 'QUINTAL';
        const buyRate = Number(r.farmerBuyRate);
        const ratePerQuintal = convertRateToUnit(buyRate, rateUnit, 'QUINTAL');
        const imageUrl =
          (await resolvePublicMediaUrl(r.cropVariety.imageUrl)) ||
          (await resolvePublicMediaUrl(crop.imageUrl));

        return {
          rateId: r.id,
          cropId: crop.id,
          cropName: crop.name,
          cropTranslations: crop.translations || {},
          cropVarietyId: r.cropVariety.id,
          varietyName: r.cropVariety.name,
          varietyTranslations: r.cropVariety.translations || {},
          categoryId: category.id,
          categorySlug: category.slug,
          categoryName: category.name,
          categoryTranslations: category.translations || {},
          grade: r.grade || 'GRADE_A',
          gradeCode: r.gradeCode || r.grade || 'GRADE_A',
          unit: rateUnit,
          farmerBuyRate: buyRate,
          ratePerQuintal,
          minRatePerUnit: Number(r.minRatePerUnit),
          maxRatePerUnit: Number(r.maxRatePerUnit),
          trend: r.trend,
          apmcDelta: r.apmcDelta != null ? Number(r.apmcDelta) : null,
          hubId: r.hubId || hub?.id || null,
          isHubOverride: Boolean(hub && r.hubId === hub.id),
          rateDate:
            r.rateDate instanceof Date
              ? r.rateDate.toISOString().slice(0, 10)
              : String(r.rateDate).slice(0, 10),
          imageUrl,
          gradeSpecs: r.cropVariety.gradeSpecs || null,
        };
      })
    );

    const cropMap = new Map();
    for (const item of items) {
      if (!cropMap.has(item.cropId)) {
        cropMap.set(item.cropId, {
          cropId: item.cropId,
          cropName: item.cropName,
          cropTranslations: item.cropTranslations,
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          categoryTranslations: item.categoryTranslations,
          imageUrl: item.imageUrl,
          bestRatePerQuintal: item.ratePerQuintal,
          minRatePerQuintal: item.ratePerQuintal,
          maxRatePerQuintal: item.ratePerQuintal,
          trend: item.trend,
          apmcDelta: item.apmcDelta,
          varieties: [],
        });
      }
      const group = cropMap.get(item.cropId);
      if (item.ratePerQuintal > group.bestRatePerQuintal) {
        group.bestRatePerQuintal = item.ratePerQuintal;
        group.maxRatePerQuintal = item.ratePerQuintal;
        group.trend = item.trend;
        group.apmcDelta = item.apmcDelta;
      }
      if (item.ratePerQuintal < group.minRatePerQuintal) {
        group.minRatePerQuintal = item.ratePerQuintal;
      }
      group.varieties.push(item);
    }

    return {
      hub: formatHubSummary(hub, distanceKm),
      isFallbackHub,
      items,
      crops: Array.from(cropMap.values()),
    };
  }

  async getSlots(query, user) {
    const { hub, distanceKm, isFallbackHub } = await this.resolveFarmerHub(
      user?.id || null,
      query.hubId || null
    );

    if (!hub) {
      throw new NotFoundError('No active KTS hub found for slot booking');
    }

    const istNow = getIstNowParts();
    const baseDateStr = query.date || istNow.dateStr;
    const dates = [0, 1, 2, 3].map((offset) => addDaysToYmd(baseDateStr, offset));

    const startDate = parseYmdUtcDate(dates[0]);
    const endDate = parseYmdUtcDate(dates[dates.length - 1]);

    const bookedGroups = await farmerRepository.countBookedSlots({
      hubId: hub.id,
      startDate,
      endDate,
    });

    const bookedCountMap = new Map();
    for (const row of bookedGroups) {
      const ymd =
        row.slotDate instanceof Date
          ? row.slotDate.toISOString().slice(0, 10)
          : String(row.slotDate).slice(0, 10);
      bookedCountMap.set(`${ymd}|${row.slotStartTime}`, row._count._all);
    }

    const slotsByDate = {};
    for (const dateStr of dates) {
      const isToday = dateStr === istNow.dateStr;
      slotsByDate[dateStr] = DEFAULT_DAILY_SLOTS.map((slot) => {
        const bookedCount = bookedCountMap.get(`${dateStr}|${slot.start}`) || 0;
        const remainingCapacity = Math.max(0, slot.capacity - bookedCount);
        const isPastToday = isToday && slot.endHour <= istNow.hour;
        const isAvailable = !isPastToday && remainingCapacity > 0;

        return {
          slotDate: dateStr,
          slotStartTime: slot.start,
          slotEndTime: slot.end,
          label: `${slot.start} - ${slot.end}`,
          maxCapacity: slot.capacity,
          bookedCount,
          remainingCapacity,
          isPast: isPastToday,
          isAvailable,
        };
      });
    }

    let defaultDate = dates[0];
    const hasOpenToday = slotsByDate[defaultDate].some((s) => s.isAvailable);
    if (!hasOpenToday && dates.length > 1) {
      defaultDate = dates[1];
    }

    return {
      hub: formatHubSummary(hub, distanceKm),
      isFallbackHub,
      dates,
      defaultDate,
      slotsByDate,
    };
  }

  async listTokens(query, user) {
    let statuses = null;
    if (query.bucket === 'PENDING') {
      statuses = ['BOOKED', 'ARRIVED', 'WEIGHED'];
    } else if (query.bucket === 'COMPLETED') {
      statuses = ['GRN_ISSUED'];
    } else if (query.bucket === 'CANCELLED') {
      statuses = ['CANCELLED', 'EXPIRED'];
    }

    const result = await farmerRepository.listSupplyTokens(user.id, {
      statuses,
      page: query.page,
      limit: query.limit,
    });

    const items = await Promise.all(result.items.map(formatSupplyToken));
    return {
      items,
      meta: result.meta,
    };
  }

  async getTokenById(id, user) {
    const token = await farmerRepository.findSupplyTokenByIdForFarmer(
      id,
      user.id
    );
    if (!token) {
      throw new NotFoundError('Supply token not found');
    }
    return formatSupplyToken(token);
  }

  async createSupplyToken(payload, user) {
    // 1. All read-only lookups BEFORE prisma.$transaction (always fetch fresh FarmerProfile from Prisma)
    const [freshFarmerProfile, { hub, farmAddress }, variety] = await Promise.all([
      prisma.farmerProfile.findUnique({ where: { userId: user.id } }),
      this.resolveFarmerHub(user.id, payload.hubId || null),
      prisma.cropVariety.findUnique({
        where: { id: payload.cropVarietyId },
        include: { crop: true },
      }),
    ]);

    if (!freshFarmerProfile) {
      throw new ForbiddenError(
        'Please complete your Farmer e-KYC before booking a supply token'
      );
    }
    if (freshFarmerProfile.kycStatus === 'REJECTED') {
      throw new ForbiddenError(
        freshFarmerProfile.kycRejectionReason
          ? `Your e-KYC was rejected: ${freshFarmerProfile.kycRejectionReason}`
          : 'Your e-KYC was rejected. Please update your details and resubmit.'
      );
    }
    if (freshFarmerProfile.kycStatus !== 'VERIFIED') {
      throw new ForbiddenError(
        'Your e-KYC verification is pending Admin approval before token booking unlocks'
      );
    }

    if (!hub) {
      throw new NotFoundError('No active KTS hub available for booking');
    }
    if (!variety || !variety.isActive) {
      throw new NotFoundError('Crop variety not found or inactive');
    }

    const matchingSlot = DEFAULT_DAILY_SLOTS.find(
      (s) => s.start === payload.slotStartTime
    );
    if (!matchingSlot) {
      throw new BadRequestError('Invalid mandi drop-off slot time selected');
    }

    const rates = await farmerRepository.findActiveProcurementRates({
      hubId: hub.id,
      asOfDate: new Date(),
    });

    const targetGrade = String(payload.gradeCode || 'GRADE_A').toUpperCase();
    const varietyRates = rates.filter((r) => r.cropVarietyId === variety.id);
    const chosenRate =
      varietyRates.find(
        (r) =>
          r.hubId === hub.id &&
          String(r.gradeCode || r.grade || '').toUpperCase() === targetGrade
      ) ||
      varietyRates.find(
        (r) =>
          r.hubId === null &&
          String(r.gradeCode || r.grade || '').toUpperCase() === targetGrade
      ) ||
      varietyRates.find((r) => r.hubId === hub.id) ||
      varietyRates[0];

    if (!chosenRate) {
      throw new BadRequestError(
        'No active procurement rate published for the selected crop variety'
      );
    }

    const lockedRatePerUnit = Number(
      convertRateToUnit(
        chosenRate.farmerBuyRate,
        chosenRate.unit || 'QUINTAL',
        payload.unit || 'QUINTAL'
      ).toFixed(2)
    );
    const estimatedPayout = Number(
      (Number(payload.estimatedQuantity) * lockedRatePerUnit).toFixed(2)
    );

    const slotDate = parseYmdUtcDate(payload.slotDate);
    const existingBooked = await prisma.supplyToken.count({
      where: {
        hubId: hub.id,
        slotDate,
        slotStartTime: payload.slotStartTime,
        status: { in: ['BOOKED', 'ARRIVED', 'WEIGHED'] },
      },
    });
    if (existingBooked >= matchingSlot.capacity) {
      throw new ConflictError(
        'Selected drop-off slot is full. Please choose another time window.'
      );
    }

    const tokenNumber = generateTokenNumber(hub.code);
    const gradeEnum = mapGradeCodeToEnum(targetGrade);

    const qrPayload = JSON.stringify({
      type: 'KTC_SUPPLY_TOKEN',
      tokenNumber,
      hubCode: hub.code,
      cropVarietyId: variety.id,
      slotDate: payload.slotDate,
      slotStartTime: payload.slotStartTime,
    });

    const created = await farmerRepository.createSupplyTokenAtomic({
      maxCapacity: matchingSlot.capacity,
      listingData: {
        farmerId: user.id,
        cropVarietyId: variety.id,
        grade: gradeEnum,
        estimatedQuantity: payload.estimatedQuantity,
        unit: payload.unit,
        farmAddressId: farmAddress?.id || null,
        photos: payload.photoKeys || [],
        status: 'TOKEN_GENERATED',
        notes: payload.notes || null,
      },
      tokenData: {
        tokenNumber,
        farmerId: user.id,
        hubId: hub.id,
        cropVarietyId: variety.id,
        grade: gradeEnum,
        gradeCode: targetGrade,
        slotDate,
        slotStartTime: payload.slotStartTime,
        slotEndTime: payload.slotEndTime || matchingSlot.end,
        estimatedQuantity: payload.estimatedQuantity,
        unit: payload.unit,
        lockedRatePerUnit,
        estimatedPayout,
        vehicleType: payload.vehicleType || 'OTHER',
        vehicleNumber:
          payload.vehicleNumber && payload.vehicleNumber.trim().length > 0
            ? payload.vehicleNumber.trim().toUpperCase()
            : null,
        qrPayload,
        status: 'BOOKED',
        metadata: {
          rateId: chosenRate.id,
          notes: payload.notes || null,
        },
      },
    });

    return formatSupplyToken(created);
  }

  async rescheduleToken(id, payload, user) {
    const token = await farmerRepository.findSupplyTokenByIdForFarmer(
      id,
      user.id
    );
    if (!token) {
      throw new NotFoundError('Supply token not found');
    }
    if (token.status !== 'BOOKED') {
      throw new BadRequestError(
        'Only upcoming BOOKED supply tokens can be rescheduled'
      );
    }

    const matchingSlot = DEFAULT_DAILY_SLOTS.find(
      (s) => s.start === payload.slotStartTime
    );
    if (!matchingSlot) {
      throw new BadRequestError('Invalid mandi drop-off slot time selected');
    }

    const slotDate = parseYmdUtcDate(payload.slotDate);
    const bookedCount = await prisma.supplyToken.count({
      where: {
        id: { not: token.id },
        hubId: token.hubId,
        slotDate,
        slotStartTime: payload.slotStartTime,
        status: { in: ['BOOKED', 'ARRIVED', 'WEIGHED'] },
      },
    });
    if (bookedCount >= matchingSlot.capacity) {
      throw new ConflictError(
        'Selected drop-off slot is full. Please pick another window.'
      );
    }

    const updated = await farmerRepository.updateSupplyToken(token.id, {
      slotDate,
      slotStartTime: payload.slotStartTime,
      slotEndTime: payload.slotEndTime || matchingSlot.end,
    });

    return formatSupplyToken(updated);
  }

  async cancelToken(id, user) {
    const token = await farmerRepository.findSupplyTokenByIdForFarmer(
      id,
      user.id
    );
    if (!token) {
      throw new NotFoundError('Supply token not found');
    }
    if (token.status !== 'BOOKED') {
      throw new BadRequestError(
        'Only upcoming BOOKED supply tokens can be cancelled'
      );
    }

    const updated = await farmerRepository.updateSupplyToken(token.id, {
      status: 'CANCELLED',
    });

    return formatSupplyToken(updated);
  }

  async getPassbook(query, user) {
    const data = await farmerRepository.findFarmerPassbookData(user.id, {
      page: query.page || 1,
      limit: query.limit || 30,
    });

    const now = new Date();
    const currentYm = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const months = [
      'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
      'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
    ];

    let currentMonthEarnings = 0;
    let currentMonthLots = 0;

    const transactions = data.payouts.map((p) => {
      const grn = p.grn;
      const dt = grn?.issuedAt ? new Date(grn.issuedAt) : new Date(p.createdAt);
      const ym = dt.toISOString().slice(0, 7);
      const monthLabel = `${months[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`;
      const netKg = Number(grn?.netBillableWeight || p.allocatedWeight || 0);
      const netQuintals = Number((netKg / 100).toFixed(2));
      const ratePerKg = Number(grn?.appliedRatePerUnit || 0);
      const ratePerQuintal = Math.round(ratePerKg * 100);
      const amount = Number(p.amount);

      if (ym === currentYm) {
        currentMonthEarnings += amount;
        currentMonthLots += 1;
      }

      return {
        id: p.id,
        payoutNumber: p.payoutNumber,
        status: p.status,
        isSettled: p.status === 'SUCCESS',
        isProcessing: p.status === 'INITIATED' || p.status === 'PROCESSING',
        amount,
        paymentMethod: p.paymentMethod,
        utrOrTransactionRef: p.utrOrTransactionRef || null,
        grnId: grn?.id || null,
        grnNumber: grn?.grnNumber || p.payoutNumber,
        tokenNumber: grn?.supplyToken?.tokenNumber || null,
        cropName: grn?.cropVariety?.crop?.name || 'Harvest Lot',
        varietyName: grn?.cropVariety?.name || '',
        grade: grn?.assignedGrade || 'GRADE_A',
        hubName: grn?.hub?.name || 'KTS Hub',
        hubCode: grn?.hub?.code || 'KTC',
        netBillableWeightKg: netKg,
        netBillableQuintals: netQuintals,
        appliedRatePerKg: ratePerKg,
        ratePerQuintal,
        measuredMoisture:
          grn?.measuredMoisture != null ? Number(grn.measuredMoisture) : null,
        grossAmount: Number(grn?.grossAmount || amount),
        deductionAmount: Number(grn?.deductionAmount || 0),
        netPayableAmount: Number(grn?.netPayableAmount || amount),
        issuedAt: dt.toISOString(),
        monthKey: ym,
        monthLabel,
      };
    });

    const filteredTransactions = query.month
      ? transactions.filter((t) => t.monthKey === query.month)
      : transactions;

    return {
      summary: {
        totalSettledEarnings: Math.round(data.settledTotal),
        pendingEscrowAmount: Math.round(data.pendingTotal),
        currentMonthEarnings: Math.round(currentMonthEarnings),
        currentMonthLots,
        settledLotsCount: data.settledCount,
        pendingLotsCount: data.pendingCount,
      },
      bankAccount: data.defaultBank
        ? {
            id: data.defaultBank.id,
            bankName: data.defaultBank.bankName || 'Bank Account',
            accountNumberMasked: data.defaultBank.accountNumberMasked,
            ifscCode: data.defaultBank.ifscCode,
            upiVpa: data.defaultBank.upiVpa,
            payoutChannel: data.defaultBank.payoutChannel,
            isVerified: data.defaultBank.isVerified,
          }
        : null,
      transactions: filteredTransactions,
      meta: data.meta,
    };
  }

  async getSupportHub(user) {
    const { hub, distanceKm, isFallbackHub } = await this.resolveFarmerHub(
      user.id,
      null
    );
    if (!hub) {
      throw new NotFoundError('No active KTS Seva Kendra hub found');
    }

    const facilitator = await farmerRepository.findHubStaffFacilitator(hub.id);
    const facilitatorPhone =
      facilitator?.user?.phone || hub.contactPhone || '+91 1800 419 5820';

    const sanitizeWhatsapp = (raw) => {
      const digits = String(raw || '').replace(/\D/g, '');
      const local10 =
        digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
      if (local10.length === 10 && !digits.startsWith('1800') && /^[6-9]/.test(local10)) {
        return `91${local10}`;
      }
      return null;
    };
    const whatsappNumber =
      sanitizeWhatsapp(facilitator?.user?.phone) ||
      sanitizeWhatsapp(hub.contactPhone) ||
      null;

    return {
      hub: {
        id: hub.id,
        code: hub.code,
        name: hub.name,
        translations: hub.translations || {},
        addressLine: hub.addressLine || '',
        cityOrTown: hub.cityOrTown || '',
        district: hub.district || '',
        state: hub.state || '',
        pinCode: hub.pinCode || '',
        contactPhone: hub.contactPhone || facilitatorPhone,
        operatingHours: hub.operatingHours || '07:00 AM - 07:00 PM',
        latitude: hub.latitude != null ? Number(hub.latitude) : null,
        longitude: hub.longitude != null ? Number(hub.longitude) : null,
        distanceKm,
      },
      facilitator: facilitator
        ? {
            name: facilitator.user?.name || 'Kendra Officer',
            role: facilitator.role,
            phone: facilitator.user?.phone || hub.contactPhone || '',
            email: facilitator.user?.email || null,
          }
        : {
            name: 'Seva Kendra Desk',
            role: 'HUB_MANAGER',
            phone: hub.contactPhone || '+91 1800 419 5820',
            email: null,
          },
      isFallbackHub,
      helplineNumber: '+91 1800 419 5820',
      whatsappNumber,
    };
  }
}

export const farmerService = new FarmerService();
