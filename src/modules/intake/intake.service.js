import crypto from 'node:crypto';
import { invalidateMarketplaceCache } from '../../core/cache/memory-cache.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../core/errors/app.error.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { globalPolicyGuard } from '../../core/rbac/policy.guard.js';
import { intakeRepository } from './intake.repository.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function normalizeGradeCode(rawCode, fallback = 'GRADE_A') {
  const cleaned = String(rawCode || fallback)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

function mapGradeCodeToEnum(gradeCode) {
  const normalized = normalizeGradeCode(gradeCode, 'GRADE_A');
  if (
    ['GRADE_A', 'GRADE_B', 'GRADE_C', 'ORGANIC', 'EXPORT'].includes(normalized)
  ) {
    return normalized;
  }
  if (normalized.includes('ORGANIC') || normalized === 'ORG') {
    return 'ORGANIC';
  }
  if (normalized.includes('EXPORT') || normalized.includes('SUPER')) {
    return 'EXPORT';
  }
  if (normalized.includes('GRADE_C') || normalized.includes('ECONOMY')) {
    return 'GRADE_C';
  }
  if (normalized.includes('GRADE_B') || normalized.includes('STANDARD')) {
    return 'GRADE_B';
  }
  return 'GRADE_A';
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

function resolveKgPerUnit(unit, variety) {
  const u = String(unit || 'QUINTAL').toUpperCase();
  if (u === 'KG') return 1;
  if (u === 'QUINTAL') return 100;

  const conversions =
    variety?.unitConversions || variety?.crop?.unitConversions || null;
  if (conversions && typeof conversions === 'object') {
    const matchedKey = Object.keys(conversions).find(
      (k) => k.toUpperCase() === u
    );
    if (matchedKey) {
      const val = Number(conversions[matchedKey]);
      if (Number.isFinite(val) && val > 0) return val;
    }
    const kgPerBag = Number(conversions.kgPerBag);
    if (u === 'BAG' && Number.isFinite(kgPerBag) && kgPerBag > 0) {
      return kgPerBag;
    }
  }

  if (u === 'BAG') return 50;
  return 1;
}

function generateDocNumber(prefix) {
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomInt(1000, 9999);
  return `${prefix}-${ymd}-${rand}`;
}

function generateLotCode(hubCode = 'KTC') {
  const cleanHub =
    String(hubCode || 'KTC')
      .replace(/[^A-Z0-9]/gi, '')
      .toUpperCase()
      .slice(0, 4) || 'KTC';
  const rand = crypto.randomInt(1000, 9999);
  return `#${cleanHub}-${rand}`;
}

function formatIntakeToken(token) {
  const varietySpecs = Array.isArray(token.cropVariety?.gradeSpecs)
    ? token.cropVariety.gradeSpecs
    : [];
  const cropSpecs = Array.isArray(token.cropVariety?.crop?.metadata?.gradeSpecs)
    ? token.cropVariety.crop.metadata.gradeSpecs
    : [];
  const gradeSpecs = varietySpecs.length > 0 ? varietySpecs : cropSpecs;

  return {
    id: token.id,
    tokenNumber: token.tokenNumber,
    status: token.status,
    hubId: token.hubId,
    hub: token.hub,
    farmerId: token.farmerId,
    farmer: token.farmer
      ? {
          id: token.farmer.id,
          name: token.farmer.name,
          phone: token.farmer.phone,
          village: token.farmer.farmerProfile?.village || null,
          district: token.farmer.farmerProfile?.district || null,
          kycStatus: token.farmer.farmerProfile?.kycStatus || 'PENDING',
        }
      : null,
    cropVarietyId: token.cropVarietyId,
    cropName: token.cropVariety?.crop?.name || 'Crop',
    varietyName: token.cropVariety?.name || 'Variety',
    grade: token.grade,
    gradeCode: token.gradeCode || token.grade || 'GRADE_A',
    gradeSpecs,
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
    goodsReceiptNote: token.goodsReceiptNote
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
  };
}

function formatGrnRecord(grn) {
  const payout = grn.farmerPayouts?.[0] || null;
  return {
    id: grn.id,
    grnNumber: grn.grnNumber,
    tokenNumber: grn.supplyToken?.tokenNumber || null,
    vehicleType: grn.supplyToken?.vehicleType || null,
    vehicleNumber: grn.supplyToken?.vehicleNumber || null,
    hub: grn.hub,
    farmer: grn.farmer,
    cropName: grn.cropVariety?.crop?.name || 'Crop',
    varietyName: grn.cropVariety?.name || 'Variety',
    assignedGrade: grn.assignedGrade,
    gradeCode: grn.metadata?.gradeCode || grn.assignedGrade,
    grossWeight: Number(grn.grossWeight),
    tareWeight: Number(grn.tareWeight),
    netWeight: Number(grn.netWeight),
    measuredMoisture:
      grn.measuredMoisture != null ? Number(grn.measuredMoisture) : null,
    moistureDeductionWeight: Number(grn.moistureDeductionWeight),
    foreignMatterDeductionWeight: Number(grn.foreignMatterDeductionWeight),
    netBillableWeight: Number(grn.netBillableWeight),
    weightUnit: grn.weightUnit,
    displayUnit: grn.displayUnit,
    displayQuantity:
      grn.displayQuantity != null ? Number(grn.displayQuantity) : null,
    appliedRatePerUnit: Number(grn.appliedRatePerUnit),
    grossAmount: Number(grn.grossAmount),
    deductionAmount: Number(grn.deductionAmount),
    netPayableAmount: Number(grn.netPayableAmount),
    paymentStatus: grn.paymentStatus,
    operatorName: grn.operator?.name || null,
    issuedAt: grn.issuedAt,
    payout: payout
      ? {
          id: payout.id,
          payoutNumber: payout.payoutNumber,
          status: payout.status,
          amount: Number(payout.amount),
          utrOrTransactionRef: payout.utrOrTransactionRef || null,
        }
      : null,
  };
}

export class IntakeService {
  async listTokens(filters, actor) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.GRN.VIEW,
      resource: 'GRN',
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
        };
      }
      queryFilters.scopedHubIds = assigned;
    }

    const res = await intakeRepository.listTokens(queryFilters);
    return {
      items: res.items.map(formatIntakeToken),
      meta: res.meta,
    };
  }

  async listGrns(filters, actor) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.GRN.VIEW,
      resource: 'GRN',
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
        };
      }
      queryFilters.scopedHubIds = assigned;
    }

    const res = await intakeRepository.listGrns(queryFilters);
    return {
      items: res.items.map(formatGrnRecord),
      meta: res.meta,
    };
  }

  async createGrn(tokenId, payload, actor) {
    // All read-only lookups outside prisma.$transaction
    const token = await intakeRepository.findTokenForGrn(tokenId);
    if (!token) {
      throw new NotFoundError('Supply token not found');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.GRN.ISSUE,
      resource: 'GRN',
      hubId: token.hubId,
    });

    if (
      token.status === 'GRN_ISSUED' ||
      token.status === 'COMPLETED' ||
      token.goodsReceiptNote
    ) {
      throw new ConflictError(
        `Supply token ${token.tokenNumber} is already completed with GRN ${token.goodsReceiptNote?.grnNumber || ''}`.trim()
      );
    }

    if (
      token.status === 'CANCELLED' ||
      token.status === 'EXPIRED' ||
      token.status === 'NO_SHOW'
    ) {
      throw new BadRequestError(
        `Cannot generate GRN for ${token.status.toLowerCase()} supply token`
      );
    }

    const grossWeight = round2(payload.grossWeight);
    const tareWeight = round2(payload.tareWeight || 0);
    const netWeight = round2(grossWeight - tareWeight);
    if (netWeight <= 0) {
      throw new BadRequestError('Net weight must be greater than 0 kg');
    }

    const moistureDedKg = round2(payload.moistureDeductionWeight || 0);
    const foreignDedKg = round2(payload.foreignMatterDeductionWeight || 0);
    const netBillableWeight = round2(netWeight - moistureDedKg - foreignDedKg);
    if (netBillableWeight <= 0) {
      throw new BadRequestError(
        'Net billable weight after deductions must be greater than 0 kg'
      );
    }

    const kgPerTokenUnit = resolveKgPerUnit(token.unit, token.cropVariety);
    const ratePerKg = Number(token.lockedRatePerUnit) / kgPerTokenUnit;
    const appliedRatePerKg = round2(ratePerKg);
    const displayQuantity = round2(netBillableWeight / kgPerTokenUnit);

    const grossAmount = round2(netWeight * ratePerKg);
    const weightDeductionValue = round2((moistureDedKg + foreignDedKg) * ratePerKg);
    const extraInrDeduction = round2(payload.deductionAmount || 0);
    const deductionAmount = round2(weightDeductionValue + extraInrDeduction);
    const netPayableAmount = Math.max(0, round2(grossAmount - deductionAmount));

    const gradeCode = normalizeGradeCode(
      payload.gradeCode || payload.assignedGrade || token.gradeCode || token.grade,
      'GRADE_A'
    );
    const assignedGrade =
      payload.assignedGrade || mapGradeCodeToEnum(gradeCode);

    const activeRate = await intakeRepository.findReferenceSellRate({
      hubId: token.hubId,
      cropVarietyId: token.cropVarietyId,
      gradeCode,
    });

    let consumerSellPerKg = ratePerKg;
    if (payload.lotSellingPricePerUnit && Number(payload.lotSellingPricePerUnit) > 0) {
      consumerSellPerKg = round2(payload.lotSellingPricePerUnit);
    } else if (activeRate && Number(activeRate.consumerSellRate) > 0) {
      const rateUnitKg = resolveKgPerUnit(activeRate.unit, token.cropVariety);
      consumerSellPerKg = round2(Number(activeRate.consumerSellRate) / rateUnitKg);
    } else {
      consumerSellPerKg = round2(ratePerKg);
    }

    const grnNumber = generateDocNumber('GRN');
    const payoutNumber = generateDocNumber('PAY');
    const lotCode = generateLotCode(token.hub?.code);

    const bankAccounts = token.farmer?.bankAccounts || [];
    const defaultBank =
      bankAccounts.find((b) => b.isDefault) || bankAccounts[0] || null;

    const farmerDisplayName =
      token.farmer?.name ||
      `Farmer (${token.farmer?.farmerProfile?.village || 'KTC'})`;

    try {
      const result = await intakeRepository.issueGrnAtomic({
        tokenId: token.id,
        hubId: token.hubId,
        farmerId: token.farmerId,
        cropVarietyId: token.cropVarietyId,
        assignedGrade,
        gradeCode,
        grnData: {
          grnNumber,
          supplyTokenId: token.id,
          hubId: token.hubId,
          farmerId: token.farmerId,
          cropVarietyId: token.cropVarietyId,
          assignedGrade,
          grossWeight,
          tareWeight,
          netWeight,
          measuredMoisture:
            payload.measuredMoisture != null
              ? round2(payload.measuredMoisture)
              : null,
          moistureDeductionWeight: moistureDedKg,
          foreignMatterDeductionWeight: foreignDedKg,
          netBillableWeight,
          weightUnit: 'KG',
          displayUnit: token.unit,
          displayQuantity,
          appliedRatePerUnit: appliedRatePerKg,
          grossAmount,
          deductionAmount,
          netPayableAmount,
          paymentStatus: 'UNPAID',
          operatorUserId: actor.id,
          metadata: {
            tokenNumber: token.tokenNumber,
            tokenUnit: token.unit,
            gradeCode,
            lockedRatePerTokenUnit: Number(token.lockedRatePerUnit),
            kgPerTokenUnit,
            ratePerKg,
            weightDeductionValue,
            extraInrDeduction,
            notes: payload.notes || null,
          },
        },
        inventorySellPricePerKg: consumerSellPerKg,
        harvestLotData: {
          lotCode,
          cropVarietyId: token.cropVarietyId,
          hubId: token.hubId,
          farmerId: token.farmerId,
          farmerDisplayName,
          gradeCode,
          unit: 'KG',
          availableQty: netBillableWeight,
          reservedQty: 0,
          pricePerUnit: consumerSellPerKg,
          moisturePercent:
            payload.measuredMoisture != null
              ? round2(payload.measuredMoisture)
              : null,
          harvestedAt: new Date(),
          isVerifiedLot: true,
          approvalStatus: 'APPROVED',
          approvedById: actor.id,
          approvedAt: new Date(),
          metadata: {
            sourceGrnNumber: grnNumber,
            sourceTokenNumber: token.tokenNumber,
          },
        },
        payoutData: {
          payoutNumber,
          farmerId: token.farmerId,
          bankAccountId: defaultBank?.id || null,
          amount: netPayableAmount,
          allocatedWeight: netBillableWeight,
          payoutType: 'FIFO_SETTLEMENT',
          status: 'INITIATED',
          paymentMethod: defaultBank ? 'BANK_TRANSFER' : 'CASH',
          notes: `Auto-created on GRN ${grnNumber}`,
        },
        notificationData: (issuedGrnNumber) => ({
          userId: token.farmerId,
          type: 'GENERAL',
          title: 'Mandi GRN Issued & Escrow Created',
          body: `Your produce for token ${token.tokenNumber} was weighed (${netBillableWeight} kg net). GRN ${issuedGrnNumber} for ₹${netPayableAmount} is queued for payout.`,
          data: {
            tokenNumber: token.tokenNumber,
            grnNumber: issuedGrnNumber,
            netPayableAmount,
          },
        }),
        auditData: {
          actorUserId: actor.id,
          actorRole: actor.activeRole || actor.roles?.[0] || 'HUB_MANAGER',
          action: 'GRN_ISSUED',
          entityType: 'GoodsReceiptNote',
          oldValue: { tokenStatus: token.status },
          newValue: {
            tokenId: token.id,
            tokenNumber: token.tokenNumber,
            netBillableWeight,
            netPayableAmount,
          },
        },
      });

      invalidateMarketplaceCache();

      return {
        grnId: result.grn.id,
        grnNumber: result.grn.grnNumber,
        netBillableWeight: Number(result.grn.netBillableWeight),
        netPayableAmount: Number(result.grn.netPayableAmount),
        payoutNumber: result.payout.payoutNumber,
        lotCode: result.harvestLot.lotCode,
      };
    } catch (err) {
      if (err?.message === 'TOKEN_ALREADY_COMPLETED') {
        throw new ConflictError(
          `Supply token ${token.tokenNumber} has already been processed into a GRN`
        );
      }
      if (err?.message === 'TOKEN_NOT_FOUND') {
        throw new NotFoundError('Supply token not found');
      }
      throw err;
    }
  }
}

export const intakeService = new IntakeService();
