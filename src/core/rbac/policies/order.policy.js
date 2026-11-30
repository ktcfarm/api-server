import { ACTIONS } from '../actions.js';
import { BasePolicy } from '../policy.interface.js';

const STAFF_ALLOWED_ORDER_ACTIONS = new Set([
  ACTIONS.ORDER.VIEW,
  ACTIONS.ORDER.DISPATCH,
  ACTIONS.ORDER.DELIVER,
  ACTIONS.ORDER.CANCEL,
]);

export class OrderPolicy extends BasePolicy {
  constructor() {
    super('ORDER');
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
      if (!STAFF_ALLOWED_ORDER_ACTIONS.has(action)) {
        return false;
      }

      if (action === ACTIONS.ORDER.VIEW && !targetHubId) {
        return true;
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

export const orderPolicy = new OrderPolicy();
