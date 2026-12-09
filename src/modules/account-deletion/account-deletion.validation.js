import { z } from 'zod';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\+?[0-9]{10,15}$/;

export const createAccountDeletionRequestSchema = {
  body: z.object({
    identifier: z
      .string()
      .trim()
      .transform((val) => (val.includes('@') ? val.toLowerCase() : val.replace(/[\s()-]/g, '')))
      .refine((val) => EMAIL_REGEX.test(val) || PHONE_REGEX.test(val), {
        message: 'Enter a valid registered email or 10–15 digit phone number.',
      }),
    reason: z.string().trim().max(500).optional(),
    confirmDeletion: z
      .boolean()
      .refine((val) => val === true, {
        message: 'Please confirm that you want to permanently delete your account.',
      }),
  }),
};

export const listAccountDeletionRequestsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(['PENDING', 'COMPLETED', 'REJECTED']).optional(),
  }),
};
