# Module: Mobile Wholesale Cart (`/api/v1/app/cart/*`)

## 1. Overview
Provides buyer cart persistence backed by Prisma `Cart` & `CartItem` models, live batch resolution of active `PUBLISHED` `MandiRate` pricing, bulk-tier slab pricing across trade units (`KG`, `QUINTAL`, `CRATE`, `BAG`, `PIECE`, `DOZEN`), and single-hub cart consistency.

## 2. Endpoints (`authMiddleware` required)

| Method | Endpoint | Validation | Description |
|---|---|---|---|
| `GET` | `/api/v1/app/cart` | `getCartSchema` | Returns active cart items enriched with live `consumerSellRate`, matching `bulkTiers` slab, `lineSubtotal`, `lineSavings`, `totalSavings`, and `subtotalAmount` |
| `POST` | `/api/v1/app/cart/items` | `addCartItemSchema` | Adds or increments `{ cropVarietyId, gradeCode, unit, quantity, hubId? }`, matching existing items by `(cropVarietyId, unit, metadata.gradeCode)` |
| `PATCH` | `/api/v1/app/cart/items/:itemId` | `updateCartItemSchema` | Updates item `quantity` (deletes if `<= 0`) and optional `unit` |
| `DELETE` | `/api/v1/app/cart/items/:itemId` | `cartItemParamsSchema` | Removes a single line item |
| `DELETE` | `/` (`/api/v1/app/cart`) | — | Clears all items in the authenticated buyer's cart |
