import { ACTIONS } from '../actions.js';
import { BasePolicy } from '../policy.interface.js';

export class HarvestLotPolicy extends BasePolicy {
  constructor() {
    super('HARVEST_LOT');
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

    if (action === ACTIONS.HARVEST_LOT.APPROVE) {
      return false;
    }

    if (effectiveRole === 'HUB_MANAGER') {
      if (action === ACTIONS.HARVEST_LOT.VIEW && !targetHubId) {
        return true;
      }
      if (!targetHubId) {
        return false;
      }
      if (isSuperAdminHolder) {
        return true;
      }
      return (user.staffAssignments || []).some(
        (s) =>
          s.hubId === targetHubId && s.role === 'HUB_MANAGER' && s.isActive
      );
    }

    return false;
  }
}

export const harvestLotPolicy = new HarvestLotPolicy();
