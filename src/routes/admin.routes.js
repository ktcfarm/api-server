import { Router } from 'express';
import { authRouter } from '../modules/auth/auth.routes.js';
import { catalogAdminRouter } from '../modules/catalog/catalog.admin.routes.js';
import { dashboardAdminRouter } from '../modules/dashboard/dashboard.admin.routes.js';
import { farmersAdminRouter } from '../modules/farmers/farmers.admin.routes.js';
import { hubsAdminRouter } from '../modules/hubs/hubs.admin.routes.js';
import { intakeAdminRouter } from '../modules/intake/intake.admin.routes.js';
import { lotsAdminRouter } from '../modules/lots/lots.admin.routes.js';
import { ordersAdminRouter } from '../modules/orders/orders.admin.routes.js';
import { payoutsAdminRouter } from '../modules/payouts/payouts.admin.routes.js';
import { pricingAdminRouter } from '../modules/pricing/pricing.admin.routes.js';
import { reviewsAdminRouter } from '../modules/reviews/reviews.admin.routes.js';
import { storageRouter } from '../modules/storage/storage.routes.js';

export const adminRouter = Router();

adminRouter.use('/auth', authRouter);
adminRouter.use('/catalog', catalogAdminRouter);
adminRouter.use('/dashboard', dashboardAdminRouter);
adminRouter.use('/farmers', farmersAdminRouter);
adminRouter.use('/hubs', hubsAdminRouter);
adminRouter.use('/intake', intakeAdminRouter);
adminRouter.use('/lots', lotsAdminRouter);
adminRouter.use('/orders', ordersAdminRouter);
adminRouter.use('/payouts', payoutsAdminRouter);
adminRouter.use('/pricing', pricingAdminRouter);
adminRouter.use('/reviews', reviewsAdminRouter);
adminRouter.use('/storage', storageRouter);
