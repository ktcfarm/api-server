import { reviewsService } from '../reviews/reviews.service.js';
import { marketplaceService } from './marketplace.service.js';

export class MarketplaceAppController {
  async getHome(req, res, next) {
    try {
      const data = await marketplaceService.getHome(req.query, req.user || null);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listCategories(req, res, next) {
    try {
      const data = await marketplaceService.listCategories(req.query);
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async listProducts(req, res, next) {
    try {
      const data = await marketplaceService.listProducts(
        req.query,
        req.user || null
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async getProductById(req, res, next) {
    try {
      const data = await marketplaceService.getProductById(
        req.params.varietyId,
        req.query,
        req.user || null
      );
      res.status(200).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async submitProductReview(req, res, next) {
    try {
      const data = await reviewsService.submitBuyerReview(
        req.params.varietyId,
        req.body,
        req.user
      );
      res.status(201).json({ success: true, data });
    } catch (error) {
      next(error);
    }
  }

  async reportProductReview(req, res, next) {
    try {
      const data = await reviewsService.reportReview(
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

export const marketplaceAppController = new MarketplaceAppController();
