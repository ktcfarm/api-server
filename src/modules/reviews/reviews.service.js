import { ConflictError, ForbiddenError, NotFoundError } from '../../core/errors/app.error.js';
import { ACTIONS } from '../../core/rbac/actions.js';
import { catalogRepository } from '../catalog/catalog.repository.js';
import { lotsRepository } from '../lots/lots.repository.js';
import { reviewsRepository } from './reviews.repository.js';

function isAdminUser(user) {
  const roles = Array.isArray(user?.roles) ? user.roles : [];
  const effective = user?.activeRole || roles[0];
  return effective === 'SUPER_ADMIN' || effective === 'ADMIN';
}

export class ReviewsService {
  async submitBuyerReview(varietyId, body, user) {
    const [variety, priorDeliveredCount] = await Promise.all([
      catalogRepository.findVarietyById(varietyId),
      reviewsRepository.countDeliveredBuyerOrdersForVariety(user.id, varietyId),
    ]);

    if (
      !variety ||
      !variety.isActive ||
      !variety.crop?.isActive ||
      !variety.crop?.category
    ) {
      throw new NotFoundError('Product variety not found or inactive.');
    }

    let orderItemId = null;
    let isVerifiedBuyer = priorDeliveredCount > 0;

    if (body.orderId) {
      const order = await reviewsRepository.findVerifiedOrderForBuyer(
        user.id,
        body.orderId,
        varietyId
      );
      if (!order) {
        throw new NotFoundError('Referenced order for this variety was not found.');
      }
      orderItemId = order.items[0]?.id || null;
      isVerifiedBuyer = order.status === 'DELIVERED' || isVerifiedBuyer;
    }

    if (body.harvestLotId) {
      const lot = await lotsRepository.findById(body.harvestLotId);
      if (!lot || lot.cropVarietyId !== varietyId) {
        throw new NotFoundError('Selected harvest lot not found for this variety.');
      }
    }

    try {
      return await reviewsRepository.create({
        cropVarietyId: varietyId,
        harvestLotId: body.harvestLotId || null,
        buyerId: user.id,
        orderId: body.orderId || null,
        orderItemId,
        rating: body.rating,
        title: body.title || null,
        comment: body.comment,
        highlights: body.highlights || [],
        auditMetrics: body.auditMetrics || null,
        photoUrls: body.photoUrls || [],
        isVerifiedBuyer,
        isRepeatBuyer: priorDeliveredCount >= 2,
        publishPublic: body.publishPublic !== false,
        moderationStatus: isVerifiedBuyer ? 'APPROVED' : 'PENDING',
      });
    } catch (error) {
      if (error?.code === 'P2002') {
        throw new ConflictError('You have already submitted a review for this order item.');
      }
      throw error;
    }
  }

  async listAdminReviews(filters, actor) {
    if (!isAdminUser(actor)) {
      throw new ForbiddenError(
        ACTIONS.REVIEW.VIEW,
        'REVIEW',
        'Only ADMIN or SUPER_ADMIN can view review moderation queue.'
      );
    }
    return reviewsRepository.listAdminReviews(filters);
  }

  async moderateReview(reviewId, data, actor) {
    if (!isAdminUser(actor)) {
      throw new ForbiddenError(
        ACTIONS.REVIEW.MODERATE,
        'REVIEW',
        'Only ADMIN or SUPER_ADMIN can moderate buyer reviews.'
      );
    }

    const existing = await reviewsRepository.findById(reviewId);
    if (!existing) {
      throw new NotFoundError('Product review not found.');
    }

    return reviewsRepository.moderate(reviewId, {
      moderationStatus: data.moderationStatus,
      moderationNotes: data.moderationNotes || null,
      moderatedById: actor.id,
    });
  }
}

export const reviewsService = new ReviewsService();
