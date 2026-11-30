# Module: Mobile Checkout & Orders (`/api/v1/app/checkout/*`, `/api/v1/app/orders`)

## 1. Overview
Provides server-side checkout breakdown previews (reusing `ChargeEngine` outbound order charges + live bulk-tier cart totals) and atomic order placement inside `prisma.$transaction`.

## 2. Endpoints (`authMiddleware` required)

| Method | Endpoint | Validation | Description |
|---|---|---|---|
| `POST` | `/api/v1/app/checkout/preview` | `checkoutPreviewSchema` | Computes server-side `subtotalAmount`, `totalSavings`, `ChargeEngine` `charges`, `chargesAmount`, `totalAmount`, and resolved `deliveryAddress` |
| `POST` | `/api/v1/app/orders` | `placeOrderSchema` | Validates non-empty priced cart and delivery address outside transaction, then atomically creates `Order`, `OrderItem`s, `TransactionCharge`s, reserves `HubInventory` + writes `InventoryLedger` (`ORDER_RESERVE`) when stock rows exist, and clears `CartItem`s |
