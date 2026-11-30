import { z } from 'zod';

export const homeMarketplaceSchema = {
  query: z.object({
    hubId: z.string().uuid().optional(),
    tickerLimit: z.coerce.number().int().min(1).max(20).default(8),
    featuredLimit: z.coerce.number().int().min(1).max(20).default(8),
  }),
};

export const listMarketplaceCategoriesSchema = {
  query: z.object({
    search: z.string().trim().optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  }),
};

export const listMarketplaceProductsSchema = {
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    search: z.string().trim().optional(),
    categoryId: z.string().uuid().optional(),
    cropId: z.string().uuid().optional(),
    hubId: z.string().uuid().optional(),
    perishabilityType: z.enum(['PERISHABLE', 'NON_PERISHABLE']).optional(),
    grade: z.string().trim().max(40).optional(),
    sortBy: z.enum(['name', 'createdAt', 'priceAsc', 'priceDesc']).default('name'),
  }),
};

export const getMarketplaceProductSchema = {
  params: z.object({
    varietyId: z.string().uuid(),
  }),
  query: z.object({
    hubId: z.string().uuid().optional(),
  }),
};
