import { reviewsService } from './reviews.service.js';

export class ReviewsAdminController {
  async listReviews(req, res, next) {
    try {
      const data = await reviewsService.listAdminReviews(req.query, req.user);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async moderateReview(req, res, next) {
    try {
      const data = await reviewsService.moderateReview(
        req.params.id,
        req.body,
        req.user
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }
}

export const reviewsAdminController = new ReviewsAdminController();
