import { z } from 'zod';

const PHONE_REGEX = /^\+?[0-9]{10,15}$/;

export const createWaitlistEntrySchema = {
  body: z.object({
    role: z
      .string()
      .trim()
      .transform((val) => val.toUpperCase())
      .pipe(z.enum(['CONSUMER', 'FARMER'], { message: 'Role must be consumer or farmer' })),
    phone: z
      .string()
      .trim()
      .transform((val) => val.replace(/[\s()-]/g, ''))
      .refine((val) => PHONE_REGEX.test(val), {
        message: 'Enter a valid number with 10–15 digits.',
      }),
    city: z
      .string()
      .trim()
      .min(2, 'Please enter your city or town.')
      .max(100, 'City or town must be 100 characters or fewer.'),
    consent: z
      .boolean()
      .refine((val) => val === true, {
        message: 'Please agree to receive launch updates.',
      }),
    source: z.string().trim().max(50).optional().default('ktc-shop'),
  }),
};

export const listWaitlistEntriesSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    role: z
      .string()
      .trim()
      .transform((val) => val.toUpperCase())
      .pipe(z.enum(['CONSUMER', 'FARMER']))
      .optional(),
    search: z.string().trim().max(100).optional(),
  }),
};
