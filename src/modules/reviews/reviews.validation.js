import { z } from 'zod';

const MODERATION_STATUSES = ['PENDING', 'APPROVED', 'HIDDEN'];

export const createReviewSchema = {
  params: z.object({
    varietyId: z.string().uuid('Valid crop variety ID is required'),
  }),
  body: z.object({
    harvestLotId: z.string().uuid().optional().nullable(),
    orderId: z.string().uuid().optional().nullable(),
    rating: z.coerce.number().int().min(1).max(5),
    title: z.string().trim().max(120).optional().nullable(),
    comment: z
      .string()
      .trim()
      .min(3, 'Review comment must be at least 3 characters')
      .max(2000),
    highlights: z.array(z.string().trim().max(80)).max(12).optional().default([]),
    auditMetrics: z
      .object({
        packingQuality: z.string().trim().max(80).optional(),
        produceFreshness: z.string().trim().max(80).optional(),
        lotGrading: z.string().trim().max(80).optional(),
      })
      .optional()
      .nullable(),
    photoUrls: z.array(z.string().trim().url().max(500)).max(5).optional().default([]),
    publishPublic: z.boolean().optional().default(true),
  }),
};

export const listAdminReviewsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cropVarietyId: z.string().uuid().optional(),
    moderationStatus: z.enum(MODERATION_STATUSES).optional(),
    rating: z.coerce.number().int().min(1).max(5).optional(),
    search: z.string().trim().optional(),
  }),
};

export const moderateReviewSchema = {
  params: z.object({
    id: z.string().uuid('Valid review ID is required'),
  }),
  body: z.object({
    moderationStatus: z.enum(['APPROVED', 'HIDDEN']),
    moderationNotes: z.string().trim().max(500).optional().nullable(),
  }),
};

const REPORT_REASONS = ['SPAM', 'ABUSIVE', 'FAKE', 'OFF_TOPIC', 'OTHER'];

export const reportReviewSchema = {
  params: z.object({
    id: z.string().uuid('Valid review ID is required'),
  }),
  body: z.object({
    reason: z.enum(REPORT_REASONS).default('OTHER'),
    details: z.string().trim().max(500).optional().nullable(),
  }),
};
