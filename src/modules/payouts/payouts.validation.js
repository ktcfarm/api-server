import { z } from 'zod';

const PAYOUT_STATUS_FILTER = [
  'INITIATED',
  'PROCESSING',
  'SUCCESS',
  'FAILED',
  'ALL',
];
const PAYMENT_METHODS = ['BANK_TRANSFER', 'MANUAL_UPI', 'CASH', 'GATEWAY'];

export const listPayoutsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(PAYOUT_STATUS_FILTER).default('ALL'),
    hubId: z.string().uuid().optional(),
    search: z.string().trim().optional(),
  }),
};

export const settlePayoutSchema = {
  params: z.object({
    id: z.string().uuid('Valid payout ID is required'),
  }),
  body: z
    .object({
      utrOrTransactionRef: z.string().trim().max(100).optional().nullable(),
      paymentMethod: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
      settledAmount: z.coerce
        .number()
        .positive('Settlement amount must be greater than 0')
        .max(100000000)
        .optional()
        .nullable(),
      receiptImageKey: z.string().trim().max(300).optional().nullable(),
      receiptImageUrl: z.string().trim().max(1000).optional().nullable(),
      notes: z.string().trim().max(500).optional().nullable(),
    })
    .superRefine((data, ctx) => {
      if (data.paymentMethod !== 'CASH') {
        const ref = String(data.utrOrTransactionRef || '').trim();
        if (ref.length < 4) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['utrOrTransactionRef'],
            message:
              'UTR or transaction reference is required (min 4 chars) for bank/UPI transfers',
          });
        }
      }
    }),
};
