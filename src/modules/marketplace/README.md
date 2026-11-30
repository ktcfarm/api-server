# Module: Mobile Marketplace (Buyer Home & Category Browser)

## 1. Overview
Provides the buyer-facing read-only marketplace endpoints under `/api/v1/app/marketplace/*` for guests and authenticated buyers. Reuses `CatalogService`, `HubsService`, and `MandiRate` / `HubInventory` data with zero N+1 queries (`Promise.all` + `relationLoadStrategy: 'join'` + single batch rate resolution).

## 2. Mobile App Endpoints (`/api/v1/app/marketplace/*`)

| Method | Endpoint | Auth | Validation | Description |
|---|---|---|---|---|
| `GET` | `/api/v1/app/marketplace/home` | Optional | `homeMarketplaceSchema` | Returns resolved `activeHub`, `banners` (promo/offer cards), `liveTicker` rates, active `categories`, and `featuredProducts` |
| `GET` | `/api/v1/app/marketplace/categories` | Optional | `listMarketplaceCategoriesSchema` | Returns active bilingual categories ordered by `displayOrder` with child `cropCount` |
| `GET` | `/api/v1/app/marketplace/products` | Optional | `listMarketplaceProductsSchema` | Returns paginated active varieties filtered by `search` (EN/HI/grade), `categoryId`, `cropId`, `hubId`, `perishabilityType`, `grade`, and `sortBy` (`name`, `createdAt`, `priceAsc`, `priceDesc`) |
| `GET` | `/api/v1/app/marketplace/products/:varietyId` | Optional | `getMarketplaceProductSchema` | Returns full bilingual variety detail, `effectiveUnitConversions`, `gradeSpecs`, per-grade `gradeRates` (with buyer-safe `pricing` & `bulkTiers`), and `stockSummary` |

## 3. Domain & Security Rules
- **Buyer-Safe Pricing Projection:** Only `consumerSellRate`, `unit`, `trend`, `apmcDelta`, `bulkTiers` (`minQty`, `unitPrice`, `discountPercent`, `label`), `effectiveDate`, and `rateSource` (`HUB_OVERRIDE` | `GLOBAL_BENCHMARK`) are returned. `farmerBuyRate`, `minRatePerUnit`, `maxRatePerUnit`, and `marginPercent` are never exposed.
- **Unpriced Variety Safety:** Active varieties without a `PUBLISHED` rate return `pricing: null` cleanly rather than failing or fabricating zero prices.
- **Rate Resolution Precedence:** Prefers active `PUBLISHED` hub-override rates matching the variety's default grade, falling back to the global benchmark and then any active published grade for that variety.
