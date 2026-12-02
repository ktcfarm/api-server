import { Router } from 'express';
import {
  authMiddleware,
  optionalAuthMiddleware,
} from '../../core/middleware/auth.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import {
  createReviewSchema,
  reportReviewSchema,
} from '../reviews/reviews.validation.js';
import { marketplaceAppController } from './marketplace.app.controller.js';
import {
  getMarketplaceProductSchema,
  homeMarketplaceSchema,
  listMarketplaceCategoriesSchema,
  listMarketplaceProductsSchema,
} from './marketplace.validation.js';

const router = Router();

router.get(
  '/home',
  optionalAuthMiddleware,
  validate(homeMarketplaceSchema),
  marketplaceAppController.getHome.bind(marketplaceAppController)
);

router.get(
  '/categories',
  optionalAuthMiddleware,
  validate(listMarketplaceCategoriesSchema),
  marketplaceAppController.listCategories.bind(marketplaceAppController)
);

router.get(
  '/products',
  optionalAuthMiddleware,
  validate(listMarketplaceProductsSchema),
  marketplaceAppController.listProducts.bind(marketplaceAppController)
);

router.get(
  '/products/:varietyId',
  optionalAuthMiddleware,
  validate(getMarketplaceProductSchema),
  marketplaceAppController.getProductById.bind(marketplaceAppController)
);

router.post(
  '/products/:varietyId/reviews',
  authMiddleware,
  validate(createReviewSchema),
  marketplaceAppController.submitProductReview.bind(marketplaceAppController)
);

router.post(
  '/reviews/:id/report',
  authMiddleware,
  validate(reportReviewSchema),
  marketplaceAppController.reportProductReview.bind(marketplaceAppController)
);

export const marketplaceAppRouter = router;
