import { Router } from 'express';
import { authMiddleware } from '../../core/middleware/auth.middleware.js';
import { authorize } from '../../core/middleware/authorize.middleware.js';
import { validate } from '../../core/middleware/validate.middleware.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { reviewsAdminController } from './reviews.admin.controller.js';
import {
  listAdminReviewsSchema,
  moderateReviewSchema,
} from './reviews.validation.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/',
  authorize(ACTIONS.REVIEW.VIEW, 'REVIEW'),
  validate(listAdminReviewsSchema),
  reviewsAdminController.listReviews.bind(reviewsAdminController)
);

router.patch(
  '/:id/moderate',
  authorize(ACTIONS.REVIEW.MODERATE, 'REVIEW'),
  validate(moderateReviewSchema),
  reviewsAdminController.moderateReview.bind(reviewsAdminController)
);

export const reviewsAdminRouter = router;
