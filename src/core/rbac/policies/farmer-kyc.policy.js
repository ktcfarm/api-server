import { ACTIONS } from '../actions.js';
import { BasePolicy } from '../policy.interface.js';

export class FarmerKycPolicy extends BasePolicy {
  constructor() {
    super('FARMER_KYC');
  }

  evaluate(context) {
    const { user, action, hubId, data } = context;
    const targetHubId = hubId !== undefined ? hubId : data?.hubId ?? null;

    if (!user || user.status !== 'ACTIVE') {
      return false;
    }

    const userRoles = Array.isArray(user.roles) ? user.roles : [];
    const isSuperAdminHolder = userRoles.includes('SUPER_ADMIN');
    const effectiveRole =
      user.activeRole ||
      (isSuperAdminHolder
        ? 'SUPER_ADMIN'
        : userRoles.includes('ADMIN')
          ? 'ADMIN'
          : userRoles[0]);

    if (effectiveRole === 'SUPER_ADMIN' || effectiveRole === 'ADMIN') {
      return true;
    }

    if (action === ACTIONS.FARMER_KYC.APPROVE) {
      return false;
    }

    if (effectiveRole === 'HUB_MANAGER' && action === ACTIONS.FARMER_KYC.VIEW) {
      if (!targetHubId) return true;
      return (user.staffAssignments || []).some(
        (s) => s.hubId === targetHubId && s.role === 'HUB_MANAGER' && s.isActive
      );
    }

    return false;
  }
}

export const farmerKycPolicy = new FarmerKycPolicy();
