import { z } from 'zod';

const CATEGORIES = [
  'PAYOUT_ESCROW',
  'WEIGHBRIDGE_GRN',
  'ORDER_DELIVERY',
  'KYC_ACCOUNT',
  'OTHER',
];

const STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

export const createSupportTicketSchema = {
  body: z.object({
    hubId: z.string().uuid().optional().nullable(),
    category: z.enum(CATEGORIES).default('OTHER'),
    referenceCode: z.string().trim().max(64).optional().nullable(),
    subject: z.string().trim().max(160).optional().nullable(),
    description: z
      .string()
      .trim()
      .min(5, 'Please provide at least 5 characters describing the issue.')
      .max(2000),
  }),
};

export const listMySupportTicketsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    status: z.enum(STATUSES).optional(),
  }),
};

export const listAdminSupportTicketsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(STATUSES).optional(),
    category: z.enum(CATEGORIES).optional(),
    hubId: z.string().uuid().optional(),
    search: z.string().trim().max(120).optional(),
  }),
};

export const updateAdminSupportTicketSchema = {
  params: z.object({
    id: z.string().uuid('Valid ticket ID is required'),
  }),
  body: z.object({
    status: z.enum(STATUSES),
    adminNotes: z.string().trim().max(1000).optional().nullable(),
  }),
};
