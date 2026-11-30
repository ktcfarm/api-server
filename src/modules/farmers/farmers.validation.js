import { z } from 'zod';

const KYC_STATUS_FILTER = ['PENDING', 'VERIFIED', 'REJECTED'];
const ONBOARDING_STEP_FILTER = ['NOT_STARTED', 'IDENTITY', 'LOCATION', 'COMPLETED'];

export const farmerIdParamsSchema = {
  params: z.object({
    id: z.string().uuid('Valid farmer profile or user ID is required'),
  }),
};

export const listFarmersSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    kycStatus: z.enum(KYC_STATUS_FILTER).optional(),
    onboardingStep: z.enum(ONBOARDING_STEP_FILTER).optional(),
    assignedHubId: z.string().uuid().optional(),
    search: z.string().trim().optional(),
  }),
};

export const updateFarmerKycStatusSchema = {
  params: farmerIdParamsSchema.params,
  body: z.object({
    status: z
      .enum(['VERIFIED', 'APPROVED', 'REJECTED'])
      .transform((val) => (val === 'APPROVED' ? 'VERIFIED' : val)),
    rejectionReason: z.string().trim().max(500).optional().nullable(),
    assignedHubId: z.string().uuid().optional().nullable(),
  }),
};
