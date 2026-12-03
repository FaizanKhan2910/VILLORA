# Villora / Halli Santhe — MongoDB Data Model & Contract Mapping

> **Architecture note:** `villora-backend` is a Python / FastAPI / PyMongo service. All schemas are enforced at two layers:
> 1. **Application layer:** Pydantic v2 models in `app/models/` (`UserDoc`, `ClusterDoc`, `VillageDoc`, `HouseholdDoc`, `FamilyDoc`, `HouseholdMemberDoc`, `ProductDoc`, `SupplierDoc`, `PoolDoc`, `OrderLineDoc`, `BidDoc`, `AwardDoc`, `PaymentDoc`, `DeliveryDoc`, `LedgerEntryDoc`, `NotificationDoc`).
> 2. **Database layer:** Native MongoDB `$jsonSchema` collection validators (`app/models/validators.py`) and indexes (`app/db.py::ensure_indexes`).

---

## 1. Entity-Relationship Overview

```mermaid
erDiagram
    CLUSTER ||--o{ VILLAGE : contains
    VILLAGE ||--o{ HOUSEHOLD : locates
    HOUSEHOLD ||--o{ FAMILY : houses
    USER ||--o{ FAMILY : "primary_contact / member"
    FAMILY ||--o{ HOUSEHOLD_MEMBER : manages
    PRODUCT ||--o{ POOL : "aggregated_in (brand-specific)"
    CLUSTER ||--o{ POOL : scopes
    POOL ||--o{ ORDER_LINE : receives
    FAMILY ||--o{ ORDER_LINE : places
    SUPPLIER ||--o{ BID : submits
    POOL ||--o{ BID : evaluates
    POOL ||--o| AWARD : grants
    SUPPLIER ||--o{ AWARD : wins
    ORDER_LINE ||--|| PAYMENT : settles
    ORDER_LINE ||--o| DELIVERY : fulfills
    POOL ||--o{ LEDGER_ENTRY : audits
```

---

## 2. Collections & Business Rules

| Collection | Model | Key Invariants |
|---|---|---|
| `users` | `UserDoc` | Authenticated accounts (`VILLAGER`, `SUPPLIER`, `CAPTAIN`, `ADMIN`). A user account does not automatically represent a household or family. |
| `clusters` | `ClusterDoc` | Geographical purchasing clusters (`cluster_code` unique). |
| `villages` | `VillageDoc` | Villages linked to `cluster_id` (`village_code` unique). |
| `households` | `HouseholdDoc` | Physical residential structures. Preserves legacy integer `_id`, `village`, `name`, `phone`, `shg_code`, `status`. |
| `families` | `FamilyDoc` | Independent family units within a `household_id`. Multiple families may share one physical house. Verification requires SHG vouching + authorized `CAPTAIN`/`ADMIN` review (`verified_by` required when `VERIFIED`). |
| `household_members` | `HouseholdMemberDoc` | Optional independently managed members under a `family_id`. |
| `products` | `ProductDoc` | Brand-specific catalogue items (e.g., Amul Milk vs Nandini Milk are separate documents, never merged). Includes `translations` (`kn`, `te`, `hi`, `en`). |
| `suppliers` | `SupplierDoc` | Verified suppliers with `serviceable_clusters`, `supported_products`, `rating`, and fulfillment counters. |
| `pools` | `PoolDoc` | Collective demand per `(product_id, brand, cluster_id)`. Live `total_qty` and `households` are computed dynamically via `$match` + `$group` on `orders` rather than mutated on every write. |
| `orders` | `OrderLineDoc` | One active order per household/family per pool. Preserves `hold`, `charged`, `refunded`, `status`. |
| `bids` | `BidDoc` | Commit-reveal sealed bids (`commit_hash`, `reveal`, `valid`, `status`, `penalty_applied`). |
| `awards` | `AwardDoc` | Winning bid award record (`final_qty`, `unit_price`, `delivery_fee`, `effective_unit_price`). |
| `payments` | `PaymentDoc` | Financial hold/charge/refund ledger with `idempotency_key` and `transactions` history. Enforces `0 <= charged_amount + refunded_amount <= hold_amount`. *(Simulated for hackathon; MongoDB is not an escrow provider.)* |
| `deliveries` | `DeliveryDoc` | Physical delivery & OTP-verified pickup (`pickup_otp_hash` stored as `salt$sha256`; plaintext OTP is never stored). |
| `ledger` | `LedgerEntryDoc` | Append-only SHA-256 hash chain (`seq`, `prev`, `hash`). Tampering is detected via `app/ledger.py::verify`. |
| `notifications` | `NotificationDoc` | Ephemeral user notifications with MongoDB TTL expiration on `expires_at`. |

---

## 3. Canonical Contract Mapping

| Canonical Contract | Contract Fields | Backing MongoDB Collection(s) & Mapping |
|---|---|---|
| **Pool** | `{ id, product_id, cluster_id, state, opens_at, closes_at, total_qty, households, shop_price, current_unit_price, next_tier_qty, next_tier_price }` | `pools` + live aggregation on `orders` (`app/main.py::pool_view`, `app/models/pool.py::PoolContract`) |
| **OrderLine** | `{ id, pool_id, household_id, qty, limit_price, hold_amount, status }` | `orders` (`_id` -> `id`, `hold` -> `hold_amount` via `OrderLineDoc.to_contract()`) |
| **Award** | `{ id, pool_id, bid_id, final_qty, unit_price, delivery_fee, effective_unit_price }` | `awards` (and legacy embedded `pools.award`; mapped via `AwardDoc.to_contract()`) |
| **Payment** | `{ id, order_line_id, hold_amount, charged_amount, refunded_amount, status }` | `payments` (and synced `orders.hold/charged/refunded`; mapped via `PaymentDoc.to_contract()`) |

---

## 4. Index Catalog & Rationale

| Collection | Index Name | Keys & Options | Why It Exists |
|---|---|---|---|
| `users` | `uniq_user_phone` | `(phone: 1)`, unique | Fast login lookup & prevents duplicate accounts per phone. |
| `users` | `uniq_user_email` | `(email: 1)`, unique, partial (`email` is string) | Enforces unique email only when provided. |
| `clusters` | `uniq_cluster_code` | `(cluster_code: 1)`, unique | Canonical cluster lookup. |
| `villages` | `uniq_village_code`, `cluster_active` | `(village_code: 1)` unique; `(cluster_id: 1, is_active: 1)` | Village lookup & active villages per cluster. |
| `households` | `uniq_phone`, `village`, `village_verification` | `(phone: 1)` unique; `(village: 1)`; `(village_id: 1, verification_status: 1)` | Preserves legacy lookups + verification queue queries. |
| `families` | `uniq_family_code` | `(family_code: 1)`, unique | Canonical family identifier. |
| `families` | `uniq_active_primary_contact_user` | `(primary_contact_user_id: 1)`, unique, partial (`is_active: true`) | Prevents one user from registering multiple active families to game demand. |
| `families` | `uniq_household_family_name` | `(household_id: 1, family_name_normalized: 1)`, unique, partial (`is_active: true`) | Allows multiple *distinct* families in one physical house while blocking duplicate registration of the same family. |
| `products` | `uniq_catalogue_id`, `category_brand_active`, `text_product_search` | `(catalogue_id: 1)` unique partial; `(category: 1, brand: 1, is_active: 1)`; text index | Brand-isolated catalogue lookup and multilingual search. |
| `pools` | `village_state`, `product_cluster_state`, `state_closes_at` | `(village: 1, state: 1)`; `(product_id: 1, cluster_id: 1, state: 1)`; `(state: 1, closes_at: 1)` | Pool discovery by cluster/product/brand and scheduled auction closing. |
| `orders` | `uniq_pool_household`, `uniq_pool_family_active`, `pool_status` | `(pool_id: 1, household_id: 1)` unique; `(pool_id: 1, family_id: 1)` unique partial (`held`/`charged`); `(pool_id: 1, status: 1)` | Prevents duplicate active orders per family/household and powers fast `$match` + `$group` basket totals. |
| `bids` | `uniq_pool_supplier`, `pool_status_valid` | `(pool_id: 1, supplier_id: 1)` unique; `(pool_id: 1, status: 1, valid: 1)` | Enforces one sealed bid per supplier per pool and fast award evaluation. |
| `awards` | `uniq_award_pool`, `supplier_awarded_at` | `(pool_id: 1)` unique; `(supplier_id: 1, awarded_at: -1)` | Guarantees at most one award per pool. |
| `payments` | `uniq_payment_order_line`, `uniq_payment_idempotency` | `(order_line_id: 1)` unique; `(idempotency_key: 1)` unique partial | Prevents duplicate payment creation and ensures idempotent settlement. |
| `deliveries` | `uniq_delivery_order_line`, `supplier_delivery_status` | `(order_line_id: 1)` unique; `(supplier_id: 1, delivery_status: 1)` | One delivery record per order line and supplier dispatch queue. |
| `ledger` | `uniq_seq`, `uniq_prev` | `(seq: -1)` unique; `(prev: 1)` unique | Guarantees a linear, non-forking, tamper-evident hash chain. |
| `notifications` | `ttl_notifications_expires` | `(expires_at: 1)`, `expireAfterSeconds: 0` | Automatic cleanup of expired notifications. |

---

## 5. Concurrency & Consistency Model

- **Single-document atomicity:** Pool state transitions (`open -> bidding -> awarding -> awarded`), order creation, and bid commits use atomic MongoDB operations (`insert_one` with unique indexes, `find_one_and_update` with state preconditions).
- **Dynamic basket aggregation:** `total_qty` and `households` are never incremented on the `pools` document during concurrent joins; they are aggregated from `orders` via `$match` + `$group`.
- **Multi-document transactions:** `app/db.py::run_in_transaction(fn)` wraps multi-collection financial operations in a MongoDB `ClientSession` transaction when running on a replica set or Atlas, and falls back gracefully on standalone local `mongod`.
