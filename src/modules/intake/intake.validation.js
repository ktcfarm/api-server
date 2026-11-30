import { z } from 'zod';

const TOKEN_STATUS_FILTER = [
  'BOOKED',
  'ARRIVED',
  'WEIGHED',
  'GRN_ISSUED',
  'COMPLETED',
  'CANCELLED',
  'EXPIRED',
  'NO_SHOW',
  'ALL',
];
const GRN_PAYMENT_FILTER = ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'ALL'];
const QUALITY_GRADES = ['GRADE_A', 'GRADE_B', 'GRADE_C', 'ORGANIC', 'EXPORT'];

export const listIntakeTokensSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    hubId: z.string().uuid().optional(),
    status: z.enum(TOKEN_STATUS_FILTER).default('BOOKED'),
    slotDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'slotDate must be YYYY-MM-DD')
      .optional(),
    search: z.string().trim().optional(),
  }),
};

export const listGrnsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    hubId: z.string().uuid().optional(),
    paymentStatus: z.enum(GRN_PAYMENT_FILTER).default('ALL'),
    search: z.string().trim().optional(),
  }),
};

export const createGrnSchema = {
  params: z.object({
    tokenId: z.string().uuid('Valid supply token ID is required'),
  }),
  body: z
    .object({
      grossWeight: z.coerce
        .number()
        .positive('Gross weight (kg) must be greater than 0')
        .max(1000000),
      tareWeight: z.coerce.number().min(0).max(500000).default(0),
      measuredMoisture: z.coerce.number().min(0).max(100).optional().nullable(),
      moistureDeductionWeight: z.coerce.number().min(0).max(100000).default(0),
      foreignMatterDeductionWeight: z.coerce
        .number()
        .min(0)
        .max(100000)
        .default(0),
      gradeCode: z.string().trim().min(1).max(40).optional(),
      assignedGrade: z.enum(QUALITY_GRADES).optional(),
      deductionAmount: z.coerce.number().min(0).max(1000000).default(0),
      lotSellingPricePerUnit: z.coerce
        .number()
        .positive()
        .optional()
        .nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .refine((data) => data.grossWeight > data.tareWeight, {
      message: 'Gross weight must be greater than tare weight',
      path: ['grossWeight'],
    }),
};
