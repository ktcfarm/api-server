import { z } from 'zod';

const QUANTITY_UNITS = ['KG', 'QUINTAL', 'CRATE', 'BAG', 'PIECE', 'DOZEN'];
const VEHICLE_TYPES = ['TRACTOR_TROLLEY', 'TEMPO', 'TRUCK', 'PICKUP', 'OTHER'];

export const getFarmerRatesSchema = {
  query: z.object({
    hubId: z.string().uuid().optional(),
    categoryId: z.string().uuid().optional(),
    search: z.string().trim().optional(),
  }),
};

export const getFarmerSlotsSchema = {
  query: z.object({
    hubId: z.string().uuid().optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD')
      .optional(),
  }),
};

export const listFarmerTokensSchema = {
  query: z.object({
    bucket: z.enum(['PENDING', 'COMPLETED', 'CANCELLED', 'ALL']).default('ALL'),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(30),
  }),
};

export const createSupplyTokenSchema = {
  body: z.object({
    cropVarietyId: z.string().uuid('Valid cropVarietyId is required'),
    gradeCode: z.string().trim().min(1).max(40).default('GRADE_A'),
    hubId: z.string().uuid().optional(),
    estimatedQuantity: z.coerce
      .number()
      .positive('Quantity must be greater than 0')
      .max(100000),
    unit: z.enum(QUANTITY_UNITS).default('QUINTAL'),
    slotDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'slotDate must be YYYY-MM-DD'),
    slotStartTime: z.string().trim().min(2).max(20),
    slotEndTime: z.string().trim().min(2).max(20),
    vehicleType: z.enum(VEHICLE_TYPES).optional().nullable(),
    vehicleNumber: z.string().trim().max(30).optional().nullable(),
    photoKeys: z.array(z.string().trim().max(300)).max(5).optional().default([]),
    notes: z.string().trim().max(500).optional(),
  }),
};

export const rescheduleTokenSchema = {
  params: z.object({
    id: z.string().min(1),
  }),
  body: z.object({
    slotDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'slotDate must be YYYY-MM-DD'),
    slotStartTime: z.string().trim().min(2).max(20),
    slotEndTime: z.string().trim().min(2).max(20),
  }),
};

export const tokenIdParamsSchema = {
  params: z.object({
    id: z.string().min(1),
  }),
};

export const getPassbookSchema = {
  query: z.object({
    month: z
      .string()
      .regex(/^\d{4}-\d{2}$/, 'month must be YYYY-MM')
      .optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(30),
  }),
};
