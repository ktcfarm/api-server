import { z } from 'zod';

const QUANTITY_UNITS = ['KG', 'QUINTAL', 'CRATE', 'BAG', 'PIECE', 'DOZEN'];
const LOT_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'ARCHIVED'];

export const lotIdParamsSchema = {
  params: z.object({
    id: z.string().uuid('Valid lot ID is required'),
  }),
};

export const listLotsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cropVarietyId: z.string().uuid().optional(),
    hubId: z.string().uuid().optional(),
    approvalStatus: z.enum(LOT_STATUSES).optional(),
    search: z.string().trim().optional(),
  }),
};

export const createLotSchema = {
  body: z.object({
    lotCode: z.string().trim().min(2).max(40).optional(),
    cropVarietyId: z.string().uuid('Valid cropVarietyId is required'),
    hubId: z.string().uuid('Valid hubId is required'),
    farmerId: z.string().uuid().optional().nullable(),
    grnId: z.string().uuid().optional().nullable(),
    farmerDisplayName: z.string().trim().max(120).optional().nullable(),
    gradeCode: z.string().trim().min(1).max(40).default('GRADE_A'),
    unit: z.enum(QUANTITY_UNITS).default('KG'),
    availableQty: z.coerce.number().min(0).max(1000000),
    pricePerUnit: z.coerce.number().positive('Price per unit must be positive').max(1000000),
    strikePricePerUnit: z.coerce.number().positive().max(1000000).optional().nullable(),
    moisturePercent: z.coerce.number().min(0).max(100).optional().nullable(),
    harvestedAt: z.string().datetime().optional(),
    isVerifiedLot: z.boolean().optional(),
    metadata: z.record(z.unknown()).optional().nullable(),
  }),
};

export const updateLotSchema = {
  params: lotIdParamsSchema.params,
  body: createLotSchema.body.partial(),
};

export const updateLotStatusSchema = {
  params: lotIdParamsSchema.params,
  body: z.object({
    approvalStatus: z.enum(['APPROVED', 'REJECTED', 'ARCHIVED']),
    rejectionReason: z.string().trim().max(500).optional().nullable(),
  }),
};
