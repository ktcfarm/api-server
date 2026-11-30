import { ACTIONS } from '../actions.js';
import { BasePolicy } from '../policy.interface.js';

export class GrnPolicy extends BasePolicy {
  constructor() {
    super('GRN');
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

    if (
      effectiveRole === 'HUB_MANAGER' ||
      effectiveRole === 'STORE_OPERATOR'
    ) {
      if (action === ACTIONS.GRN.VIEW && !targetHubId) {
        return true;
      }
      if (action !== ACTIONS.GRN.VIEW && action !== ACTIONS.GRN.ISSUE && action !== ACTIONS.GRN.APPROVE) {
        return false;
      }
      if (action === ACTIONS.GRN.APPROVE && effectiveRole !== 'HUB_MANAGER') {
        return false;
      }
      if (!targetHubId) {
        return false;
      }
      return (user.staffAssignments || []).some(
        (s) =>
          s.hubId === targetHubId &&
          (s.role === 'HUB_MANAGER' || s.role === 'STORE_OPERATOR') &&
          s.isActive
      );
    }

    return false;
  }
}

export const grnPolicy = new GrnPolicy();
