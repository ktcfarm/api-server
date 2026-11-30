import {
  BadRequestError,
  NotFoundError,
} from '../../core/errors/app.error.js';
import { invalidateAuthCacheForUser } from '../../core/middleware/auth.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { globalPolicyGuard } from '../../core/rbac/policy.guard.js';
import { storageProvider } from '../../core/storage/storage.factory.js';
import { maskAccountNumber } from '../auth/auth.utils.js';
import { hubsRepository } from '../hubs/hubs.repository.js';
import { farmersRepository } from './farmers.repository.js';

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

async function resolveStorageUrl(keyOrUrl, bucketType = 'PUBLIC') {
  if (!keyOrUrl || typeof keyOrUrl !== 'string') return null;
  if (keyOrUrl.startsWith('http://') || keyOrUrl.startsWith('https://')) {
    return keyOrUrl;
  }
  try {
    return await storageProvider.getAccessUrl({
      key: keyOrUrl,
      bucketType,
      expiresInSeconds: 3600,
    });
  } catch {
    return null;
  }
}

async function formatFarmerRecord(profile) {
  const aadhaarDoc = profile.user?.documents?.[0] || null;
  const farmAddress = profile.user?.addresses?.[0] || null;
  const defaultBank = profile.user?.bankAccounts?.[0] || null;

  const [avatarUrl, aadhaarDocumentUrl] = await Promise.all([
    resolveStorageUrl(
      profile.user?.avatarKey,
      profile.user?.avatarKey?.startsWith('kyc_document/') ? 'PRIVATE' : 'PUBLIC'
    ),
    resolveStorageUrl(aadhaarDoc?.r2PrivateKey, 'PRIVATE'),
  ]);

  const formatBank = (b) => ({
    id: b.id,
    payoutChannel: b.payoutChannel || 'BANK',
    accountHolderName: b.accountHolderName,
    bankName: b.bankName,
    branchName: b.branchName || null,
    accountNumber: b.accountNumber || null,
    accountNumberMasked: maskAccountNumber(b.accountNumber),
    ifscCode: b.ifscCode || null,
    upiVpa: b.upiVpa || null,
    isDefault: b.isDefault,
    isVerified: b.isVerified,
  });

  const primaryCrops = Array.isArray(profile.primaryProduce)
    ? profile.primaryProduce
    : [];

  return {
    id: profile.id,
    userId: profile.userId,
    name: profile.user?.name || 'Farmer',
    phone: profile.user?.phone || null,
    email: profile.user?.email || null,
    accountStatus: profile.user?.status || 'ACTIVE',
    avatarKey: profile.user?.avatarKey || null,
    avatarUrl,
    village: profile.village || farmAddress?.cityOrTown || null,
    tehsil: profile.tehsilOrBlock || farmAddress?.tehsilOrBlock || null,
    district: profile.district || farmAddress?.district || null,
    state: profile.state || farmAddress?.state || null,
    pinCode: profile.pinCode || farmAddress?.pinCode || null,
    landSizeRange: profile.landSizeRange || null,
    landSizeAcres:
      profile.landAreaAcres != null ? Number(profile.landAreaAcres) : null,
    primaryCrops,
    primaryProduce: primaryCrops,
    onboardingStep: profile.onboardingStep,
    kycStatus: profile.kycStatus,
    kycRejectionReason: profile.kycRejectionReason || null,
    kycReviewedById: profile.kycReviewedById || null,
    kycReviewedAt: profile.kycReviewedAt || null,
    assignedHubId: profile.assignedHubId || null,
    assignedHub: profile.assignedHub || null,
    farmLocation: farmAddress
      ? {
          addressLine: farmAddress.addressLine1,
          landmark: farmAddress.landmark,
          cityOrTown: farmAddress.cityOrTown,
          district: farmAddress.district,
          state: farmAddress.state,
          pinCode: farmAddress.pinCode,
          latitude:
            farmAddress.latitude != null ? Number(farmAddress.latitude) : null,
          longitude:
            farmAddress.longitude != null ? Number(farmAddress.longitude) : null,
        }
      : null,
    aadhaar: aadhaarDoc
      ? {
          id: aadhaarDoc.id,
          maskedNumber: aadhaarDoc.docNumber,
          docNumber: aadhaarDoc.docNumber,
          status: aadhaarDoc.status,
          rejectionReason: aadhaarDoc.rejectionReason,
          documentKey: aadhaarDoc.r2PrivateKey,
          documentUrl: aadhaarDocumentUrl,
          verifiedAt: aadhaarDoc.verifiedAt,
        }
      : null,
    bankAccount: defaultBank ? formatBank(defaultBank) : null,
    bankAccounts: (profile.user?.bankAccounts || []).map(formatBank),
    createdAt: profile.createdAt,
    updatedAt: profile.updatedAt,
  };
}

export class FarmersService {
  async listFarmers(filters, actor) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.FARMER_KYC.VIEW,
      resource: 'FARMER_KYC',
      hubId: filters.assignedHubId || null,
    });

    const queryFilters = { ...filters };
    if (!isAdminUser(actor) && !filters.assignedHubId) {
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

    const result = await farmersRepository.listFarmers(queryFilters);
    const items = await Promise.all(result.items.map(formatFarmerRecord));
    return {
      items,
      meta: result.meta,
    };
  }

  async getFarmerById(id, actor) {
    const farmer = await farmersRepository.findFarmerById(id);
    if (!farmer) {
      throw new NotFoundError('Farmer profile not found');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.FARMER_KYC.VIEW,
      resource: 'FARMER_KYC',
      hubId: farmer.assignedHubId || null,
    });

    return formatFarmerRecord(farmer);
  }

  async updateKycStatus(id, data, actor) {
    const farmer = await farmersRepository.findFarmerById(id);
    if (!farmer) {
      throw new NotFoundError('Farmer profile not found');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.FARMER_KYC.APPROVE,
      resource: 'FARMER_KYC',
      hubId: farmer.assignedHubId || null,
    });

    if (data.status === 'REJECTED' && !data.rejectionReason?.trim()) {
      throw new BadRequestError(
        'Rejection reason is required when rejecting farmer e-KYC'
      );
    }

    if (data.assignedHubId) {
      const hub = await hubsRepository.findHubById(data.assignedHubId);
      if (!hub) {
        throw new NotFoundError('Assigned KTS hub not found');
      }
    }

    const updated = await farmersRepository.updateKycStatus({
      farmerProfileId: farmer.id,
      userId: farmer.userId,
      nextStatus: data.status,
      rejectionReason: data.rejectionReason?.trim() || null,
      assignedHubId: data.assignedHubId,
      reviewerId: actor.id,
      reviewerRole: actor.activeRole || actor.roles?.[0] || 'ADMIN',
      oldStatus: farmer.kycStatus,
    });

    invalidateAuthCacheForUser(farmer.userId);

    return formatFarmerRecord(updated);
  }
}

export const farmersService = new FarmersService();
