import crypto from 'node:crypto';
import { invalidateMarketplaceCache } from '../../core/cache/memory-cache.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../core/errors/app.error.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { globalPolicyGuard } from '../../core/rbac/policy.guard.js';
import { catalogRepository } from '../catalog/catalog.repository.js';
import { hubsRepository } from '../hubs/hubs.repository.js';
import { lotsRepository } from './lots.repository.js';

function isAdminUser(user) {
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const effective = user?.activeRole || roles[0];
  return effective === 'SUPER_ADMIN' || effective === 'ADMIN';
}

function getAssignedHubIds(user) {
  return (user?.staffAssignments || [])
    .filter((s) => s.isActive && s.role === 'HUB_MANAGER')
    .map((s) => s.hubId);
}

function generateLotCode(hubCode = 'KTC') {
  const prefix = String(hubCode || 'KTC')
    .replace(/[^A-Z0-9]/gi, '')
    .toUpperCase()
    .slice(0, 4) || 'KTC';
  const rand = crypto.randomInt(1000, 9999);
  return `#${prefix}-${rand}`;
}

export class LotsService {
  async listLots(filters, actor) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.HARVEST_LOT.VIEW,
      resource: 'HARVEST_LOT',
      hubId: filters.hubId || null,
    });

    const queryFilters = { ...filters };
    if (!isAdminUser(actor) && !filters.hubId) {
      const assigned = getAssignedHubIds(actor);
      if (assigned.length === 0) {
        return {
          items: [],
          meta: { page: Number(filters.page) || 1, limit: Number(filters.limit) || 20, total: 0, totalPages: 1 },
        };
      }
      queryFilters.scopedHubIds = assigned;
    }

    return lotsRepository.listLots(queryFilters);
  }

  async createLot(data, actor) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.HARVEST_LOT.CREATE,
      resource: 'HARVEST_LOT',
      hubId: data.hubId,
      data,
    });

    const [variety, hub] = await Promise.all([
      catalogRepository.findVarietyById(data.cropVarietyId),
      hubsRepository.findHubById(data.hubId),
    ]);

    if (!variety) {
      throw new NotFoundError('Crop variety not found.');
    }
    if (!hub || !hub.isActive) {
      throw new NotFoundError('Active KTC hub not found.');
    }

    let lotCode = data.lotCode ? data.lotCode.trim().toUpperCase() : generateLotCode(hub.code);
    const existingCode = await lotsRepository.findByLotCode(lotCode);
    if (existingCode) {
      if (data.lotCode) {
        throw new ConflictError(`Lot code "${lotCode}" already exists.`);
      }
      lotCode = `${generateLotCode(hub.code)}-${crypto.randomInt(10, 99)}`;
    }

    const adminCreator = isAdminUser(actor);

    const created = await lotsRepository.create({
      ...data,
      lotCode,
      gradeCode: String(data.gradeCode || 'GRADE_A').trim().toUpperCase(),
      harvestedAt: data.harvestedAt ? new Date(data.harvestedAt) : new Date(),
      isVerifiedLot: adminCreator ? Boolean(data.isVerifiedLot) : false,
      approvalStatus: 'PENDING',
    });
    invalidateMarketplaceCache();
    return created;
  }

  async updateLot(lotId, data, actor) {
    const existing = await lotsRepository.findById(lotId);
    if (!existing) {
      throw new NotFoundError('Harvest lot not found.');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.HARVEST_LOT.UPDATE,
      resource: 'HARVEST_LOT',
      hubId: existing.hubId,
      data,
    });

    if (data.hubId && data.hubId !== existing.hubId && !isAdminUser(actor)) {
      throw new ForbiddenError('UPDATE', 'HARVEST_LOT', 'Hub managers cannot reassign lots to another hub.');
    }

    if (data.lotCode && data.lotCode.trim().toUpperCase() !== existing.lotCode) {
      const conflict = await lotsRepository.findByLotCode(data.lotCode.trim().toUpperCase());
      if (conflict) {
        throw new ConflictError(`Lot code "${data.lotCode}" already exists.`);
      }
    }

    const payload = {
      ...(data.lotCode !== undefined && { lotCode: data.lotCode.trim().toUpperCase() }),
      ...(data.cropVarietyId !== undefined && { cropVarietyId: data.cropVarietyId }),
      ...(data.hubId !== undefined && { hubId: data.hubId }),
      ...(data.farmerId !== undefined && { farmerId: data.farmerId || null }),
      ...(data.grnId !== undefined && { grnId: data.grnId || null }),
      ...(data.farmerDisplayName !== undefined && {
        farmerDisplayName: data.farmerDisplayName || null,
      }),
      ...(data.gradeCode !== undefined && {
        gradeCode: String(data.gradeCode).trim().toUpperCase(),
      }),
      ...(data.unit !== undefined && { unit: data.unit }),
      ...(data.availableQty !== undefined && { availableQty: data.availableQty }),
      ...(data.pricePerUnit !== undefined && { pricePerUnit: data.pricePerUnit }),
      ...(data.strikePricePerUnit !== undefined && {
        strikePricePerUnit: data.strikePricePerUnit ?? null,
      }),
      ...(data.moisturePercent !== undefined && {
        moisturePercent: data.moisturePercent ?? null,
      }),
      ...(data.harvestedAt !== undefined && {
        harvestedAt: new Date(data.harvestedAt),
      }),
      ...(data.isVerifiedLot !== undefined && isAdminUser(actor) && {
        isVerifiedLot: data.isVerifiedLot,
      }),
      ...(data.metadata !== undefined && { metadata: data.metadata }),
    };

    const updated = await lotsRepository.update(lotId, payload);
    invalidateMarketplaceCache();
    return updated;
  }

  async updateLotStatus(lotId, data, actor) {
    if (!isAdminUser(actor)) {
      throw new ForbiddenError(
        ACTIONS.HARVEST_LOT.APPROVE,
        'HARVEST_LOT',
        'Only ADMIN or SUPER_ADMIN can approve or reject harvest lots.'
      );
    }

    const existing = await lotsRepository.findById(lotId);
    if (!existing) {
      throw new NotFoundError('Harvest lot not found.');
    }

    if (data.approvalStatus === 'REJECTED' && !data.rejectionReason?.trim()) {
      throw new BadRequestError('Rejection reason is required when rejecting a harvest lot.');
    }

    const updated = await lotsRepository.update(lotId, {
      approvalStatus: data.approvalStatus,
      rejectionReason:
        data.approvalStatus === 'REJECTED' ? data.rejectionReason.trim() : null,
      approvedById: actor.id,
      approvedAt: new Date(),
      ...(data.approvalStatus === 'APPROVED' && { isVerifiedLot: true }),
    });
    invalidateMarketplaceCache();
    return updated;
  }
}

export const lotsService = new LotsService();
