import { z } from 'zod';

export const QUANTITY_UNITS = ['KG', 'QUINTAL', 'CRATE', 'BAG', 'PIECE', 'DOZEN'];

const gradeCodeSchema = z
  .string()
  .trim()
  .min(1, 'Grade code is required')
  .max(40)
  .transform((val) =>
    val
      .toUpperCase()
      .replace(/[^A-Z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
  )
  .refine((val) => val.length > 0, 'Grade code must include alphanumeric characters');

export const getCartSchema = {
  query: z.object({
    hubId: z.string().uuid().optional(),
  }),
};

export const addCartItemSchema = {
  body: z.object({
    cropVarietyId: z.string().uuid('Valid cropVarietyId is required'),
    harvestLotId: z.string().uuid().optional().nullable(),
    gradeCode: gradeCodeSchema.default('GRADE_A'),
    unit: z.enum(QUANTITY_UNITS),
    quantity: z.coerce
      .number()
      .positive('Quantity must be greater than 0')
      .max(100000),
    hubId: z.string().uuid().optional(),
  }),
};

export const updateCartItemSchema = {
  params: z.object({
    itemId: z.string().uuid('Valid itemId is required'),
  }),
  body: z.object({
    quantity: z.coerce.number().min(0).max(100000),
    unit: z.enum(QUANTITY_UNITS).optional(),
  }),
};

export const cartItemParamsSchema = {
  params: z.object({
    itemId: z.string().uuid('Valid itemId is required'),
  }),
};
