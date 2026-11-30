import crypto from 'node:crypto';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../core/errors/app.error.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { globalPolicyGuard } from '../../core/rbac/policy.guard.js';
import { storageProvider } from '../../core/storage/storage.factory.js';
import { maskAccountNumber } from '../auth/auth.utils.js';
import { payoutsRepository } from './payouts.repository.js';

function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function generatePayoutNumber() {
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomInt(1000, 9999);
  return `PAY-${ymd}-${rand}`;
}

async function resolveReceiptUrl(metadata) {
  const receiptKey = metadata?.receiptKey;
  if (receiptKey && typeof receiptKey === 'string') {
    const bucketType =
      receiptKey.startsWith('payout_receipt/') ||
      receiptKey.startsWith('hub_document/') ||
      receiptKey.startsWith('kyc_document/') ||
      receiptKey.startsWith('dispute_evidence/')
        ? 'PRIVATE'
        : 'PUBLIC';
    try {
      return await storageProvider.getAccessUrl({
        key: receiptKey,
        bucketType,
        expiresInSeconds: 3600,
      });
    } catch {
      return metadata?.receiptUrl || null;
    }
  }
  return metadata?.receiptUrl || null;
}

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

async function formatPayoutRecord(p) {
  const metadata =
    p.metadata && typeof p.metadata === 'object' && !Array.isArray(p.metadata)
      ? p.metadata
      : {};
  const receiptUrl = await resolveReceiptUrl(metadata);

  return {
    id: p.id,
    payoutNumber: p.payoutNumber,
    status: p.status,
    payoutType: p.payoutType,
    paymentMethod: p.paymentMethod,
    amount: Number(p.amount),
    allocatedWeight: p.allocatedWeight != null ? Number(p.allocatedWeight) : null,
    utrOrTransactionRef: p.utrOrTransactionRef || null,
    notes: p.notes || null,
    receiptKey: metadata.receiptKey || null,
    receiptUrl,
    metadata,
    farmer: p.farmer,
    bankAccount: p.bankAccount
      ? {
          id: p.bankAccount.id,
          accountHolderName: p.bankAccount.accountHolderName,
          bankName: p.bankAccount.bankName,
          accountNumberMasked: maskAccountNumber(p.bankAccount.accountNumber),
          ifscCode: p.bankAccount.ifscCode,
          upiVpa: p.bankAccount.upiVpa,
          payoutChannel: p.bankAccount.payoutChannel,
          isVerified: p.bankAccount.isVerified,
        }
      : null,
    approvedBy: p.approvedBy || null,
    grn: p.grn
      ? {
          id: p.grn.id,
          grnNumber: p.grn.grnNumber,
          tokenNumber: p.grn.supplyToken?.tokenNumber || null,
          hub: p.grn.hub,
          cropName: p.grn.cropVariety?.crop?.name || 'Crop',
          varietyName: p.grn.cropVariety?.name || 'Variety',
          netBillableWeight: Number(p.grn.netBillableWeight),
          netPayableAmount: Number(p.grn.netPayableAmount),
          paymentStatus: p.grn.paymentStatus,
          issuedAt: p.grn.issuedAt,
        }
      : null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export class PayoutsService {
  async listPayouts(filters, actor) {
    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.PAYOUT.VIEW,
      resource: 'PAYOUT',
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
            totalPendingEscrow: 0,
            pendingCount: 0,
            totalSettledAmount: 0,
            settledCount: 0,
          },
        };
      }
      queryFilters.scopedHubIds = assigned;
    }

    const res = await payoutsRepository.listPayouts(queryFilters);
    const items = await Promise.all(res.items.map(formatPayoutRecord));
    return {
      items,
      meta: res.meta,
      summary: res.summary,
    };
  }

  async settlePayout(id, payload, actor) {
    const payout = await payoutsRepository.findById(id);
    if (!payout) {
      throw new NotFoundError('Farmer payout record not found');
    }

    await globalPolicyGuard.enforce({
      user: actor,
      action: ACTIONS.PAYOUT.EXECUTE,
      resource: 'PAYOUT',
      hubId: payout.grn?.hubId || null,
    });

    if (payout.status === 'SUCCESS') {
      throw new ConflictError(
        `Payout ${payout.payoutNumber} is already settled (UTR: ${payout.utrOrTransactionRef || 'Recorded'})`
      );
    }

    const pendingAmount = round2(payout.amount);
    const settledAmount =
      payload.settledAmount != null
        ? round2(payload.settledAmount)
        : pendingAmount;

    if (!Number.isFinite(settledAmount) || settledAmount <= 0) {
      throw new BadRequestError('Settlement amount must be greater than 0');
    }
    if (settledAmount > pendingAmount + 0.01) {
      throw new BadRequestError(
        `Settlement amount (₹${settledAmount}) cannot exceed pending payout amount (₹${pendingAmount})`
      );
    }

    const trimmedRef = payload.utrOrTransactionRef
      ? payload.utrOrTransactionRef.trim()
      : '';
    const effectiveRef =
      trimmedRef || (payload.paymentMethod === 'CASH' ? 'CASH-COUNTER' : null);

    try {
      const result = await payoutsRepository.settlePayoutAtomic({
        payoutId: payout.id,
        grnId: payout.grnId,
        farmerId: payout.farmerId,
        settledAmount,
        remainderPayoutNumber: generatePayoutNumber(),
        utrOrTransactionRef: effectiveRef,
        paymentMethod: payload.paymentMethod,
        receiptKey: payload.receiptImageKey || null,
        receiptUrl: payload.receiptImageUrl || null,
        notes: payload.notes !== undefined ? payload.notes : payout.notes,
        reviewerId: actor.id,
        reviewerRole: actor.activeRole || actor.roles?.[0] || 'ADMIN',
        payoutNumber: payout.payoutNumber,
        grnNumber: payout.grn?.grnNumber || 'GRN',
        oldStatus: payout.status,
      });

      const formatted = await formatPayoutRecord(result.updatedPayout);
      return {
        ...formatted,
        remainingAmount: result.remainingAmount,
        remainderPayoutNumber: result.remainderPayout?.payoutNumber || null,
        grnPaymentStatus: result.grnPaymentStatus,
      };
    } catch (err) {
      if (err?.message === 'INVALID_SETTLE_AMOUNT') {
        throw new BadRequestError(
          `Settlement amount cannot exceed pending payout amount (₹${pendingAmount})`
        );
      }
      if (err?.message === 'PAYOUT_ALREADY_SETTLED') {
        throw new ConflictError(
          `Payout ${payout.payoutNumber} is already settled`
        );
      }
      if (err?.message === 'PAYOUT_NOT_FOUND') {
        throw new NotFoundError('Farmer payout record not found');
      }
      throw err;
    }
  }
}

export const payoutsService = new PayoutsService();
