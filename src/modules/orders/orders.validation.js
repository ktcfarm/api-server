import { z } from 'zod';

export const FULFILLMENT_TYPES = ['KTC_DELIVERY', 'SELF_PICKUP'];
export const PAYMENT_METHODS = ['CASH', 'MANUAL_UPI', 'BANK_TRANSFER', 'GATEWAY'];
export const ORDER_STATUSES = [
  'PLACED',
  'CONFIRMED',
  'PACKED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
  'RETURNED',
];
export const ADMIN_ORDER_TRANSITION_STATUSES = [
  'CONFIRMED',
  'PACKED',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
];

export const checkoutPreviewSchema = {
  body: z.object({
    addressId: z.string().uuid().optional().nullable(),
    hubId: z.string().uuid().optional().nullable(),
    fulfillmentType: z.enum(FULFILLMENT_TYPES).default('KTC_DELIVERY'),
    paymentMethod: z.enum(PAYMENT_METHODS).default('MANUAL_UPI'),
  }),
};

export const placeOrderSchema = {
  body: z.object({
    addressId: z.string().uuid().optional().nullable(),
    hubId: z.string().uuid().optional().nullable(),
    fulfillmentType: z.enum(FULFILLMENT_TYPES).default('KTC_DELIVERY'),
    paymentMethod: z.enum(PAYMENT_METHODS).default('MANUAL_UPI'),
    dispatchWindow: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(500).optional(),
  }),
};

export const orderIdParamsSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'Order ID or order number is required'),
  }),
};

export const listBuyerOrdersSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    bucket: z.enum(['ALL', 'ACTIVE', 'DELIVERED', 'CANCELLED']).default('ALL'),
    search: z.string().trim().optional(),
  }),
};

export const cancelOrderSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'Order ID is required'),
  }),
  body: z
    .object({
      reason: z.string().trim().max(500).optional().nullable(),
    })
    .optional()
    .default({}),
};

export const listAdminOrdersSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum([...ORDER_STATUSES, 'ALL']).default('ALL'),
    hubId: z.string().uuid().optional(),
    search: z.string().trim().optional(),
    dateFrom: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateFrom must be YYYY-MM-DD')
      .optional(),
    dateTo: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateTo must be YYYY-MM-DD')
      .optional(),
  }),
};

export const updateOrderStatusSchema = {
  params: z.object({
    id: z.string().trim().min(1, 'Order ID is required'),
  }),
  body: z.object({
    status: z.enum(ADMIN_ORDER_TRANSITION_STATUSES),
    vehicleNumber: z.string().trim().max(40).optional().nullable(),
    driverName: z.string().trim().max(100).optional().nullable(),
    driverPhone: z.string().trim().max(25).optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
    cancelReason: z.string().trim().max(500).optional().nullable(),
    markPaymentCollected: z.boolean().optional(),
  }),
};
