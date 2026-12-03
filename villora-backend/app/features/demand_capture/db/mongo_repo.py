"""
MongoDB Adapter (`MongoDemandRepository`) for integrating Feature 2 (Demand Capture)
into `villora-backend` without modifying any existing Villora models, routes, or `web/` frontend.

Place this file at:
    villora-backend/app/features/demand_capture/db/mongo_repo.py
"""

from __future__ import annotations

import time
import uuid
from datetime import datetime, timezone
from typing import Any, List, Optional, Tuple

from bson import ObjectId

from app import db, ledger
from app.services import catalog

from ..models import (
    ConfirmedOrderRecord,
    EnrichedMatch,
    HouseholdSummary,
    NewProductRequest,
    OrderLineInput,
    PoolSummary,
    PriceTier,
    ProductCard,
)
from .base import DemandRepository


def _parse_id(val: Any) -> Any:
    if isinstance(val, (int, ObjectId)):
        return val
    if isinstance(val, str):
        if val.isdigit():
            return int(val)
        if ObjectId.is_valid(val):
            return ObjectId(val)
    return val


class MongoDemandRepository(DemandRepository):
    """Implements `DemandRepository` directly against Villora's MongoDB database."""

    def init_schema(self) -> None:
        # Villora's `db.init()` handles MongoDB indexes on startup.
        return None

    def list_catalogue_brief(self) -> List[dict]:
        d = db.database()
        rows = d.products.find({"is_active": {"$ne": False}})
        return [
            {
                "_id": str(r["_id"]),
                "name_en": r.get("name_en") or r.get("name") or "",
                "name_kn": r.get("name_kn") or "",
                "name_hi": r.get("name_hi") or "",
                "brand": r.get("brand") or "Standard",
                "unit": r.get("unit") or "unit",
                "shop_price": float(r.get("shop_price") or 0.0),
                "category": r.get("category") or "Staples",
                "product_group": r.get("product_group") or str(r["_id"]),
            }
            for r in rows
        ]

    def _pool_summary_from_doc(self, d, pool_doc: dict, shop_price: float) -> PoolSummary:
        pid = pool_doc["_id"]
        agg = next(
            d.orders.aggregate(
                [
                    {"$match": {"pool_id": pid, "status": {"$in": ["held", "charged"]}}},
                    {
                        "$group": {
                            "_id": None,
                            "total_qty": {"$sum": "$qty"},
                            "hset": {"$addToSet": "$household_id"},
                        }
                    },
                ]
            ),
            None,
        )
        total_qty = float(agg["total_qty"]) if agg else 0.0
        households_count = len(agg["hset"]) if agg else 0

        raw_tiers = pool_doc.get("tiers") or []
        tiers = [
            PriceTier(
                min_qty=float(t.get("from_qty", t.get("min_qty", 0))),
                unit_price=float(t.get("price", t.get("unit_price", shop_price))),
            )
            for t in raw_tiers
        ]
        tiers.sort(key=lambda t: t.min_qty)

        current_price = shop_price
        next_qty = None
        next_price = None
        for t in tiers:
            if total_qty >= t.min_qty:
                current_price = t.unit_price
            elif next_qty is None:
                next_qty = t.min_qty
                next_price = t.unit_price

        return PoolSummary(
            pool_id=str(pid),
            village=str(pool_doc.get("village") or "Chinnapura"),
            product_id=str(pool_doc.get("product_id")),
            state=str(pool_doc.get("state") or "OPEN").upper(),
            shop_price=shop_price,
            current_unit_price=current_price,
            total_qty=round(total_qty, 2),
            households_count=households_count,
            total_village_households=150,
            next_tier_qty=next_qty,
            next_tier_price=next_price,
            qty_to_next_tier=round(max(0.0, next_qty - total_qty), 2) if next_qty is not None else None,
            tiers=tiers,
        )

    def _to_product_card(self, d, prod_doc: dict, village: str) -> ProductCard:
        pid = prod_doc["_id"]
        shop_price = float(prod_doc.get("shop_price") or 0.0)
        pool_doc = d.pools.find_one(
            {"product_id": pid, "state": {"$in": ["open", "OPEN"]}}
        )
        pool_summary = self._pool_summary_from_doc(d, pool_doc, shop_price) if pool_doc else None
        images = prod_doc.get("images") or []
        return ProductCard(
            id=str(pid),
            name_en=prod_doc.get("name_en") or prod_doc.get("name") or "",
            name_kn=prod_doc.get("name_kn") or "",
            name_hi=prod_doc.get("name_hi") or "",
            unit=prod_doc.get("unit") or "unit",
            shop_price=shop_price,
            brand=prod_doc.get("brand") or "Standard",
            category=prod_doc.get("category") or "Staples",
            product_group=catalog._product_group_key(prod_doc),
            photo_url=images[0] if images else "",
            pool=pool_summary,
        )

    def search_enriched(
        self,
        query: str,
        village: str = "Chinnapura",
        brand: Optional[str] = None,
        requested_qty: float = 1.0,
        limit: int = 5,
    ) -> Tuple[List[EnrichedMatch], float]:
        t0 = time.perf_counter()
        d = db.database()

        grouped = catalog.list_catalog_products(d, q=query)
        if not grouped and query.strip():
            # Token-based fallback when full phrase (e.g. "ragi seed" or "Sunpure sunflower oil")
            # does not match as a single contiguous substring.
            tokens = [t.strip().lower() for t in query.replace(",", " ").split() if len(t.strip()) >= 2]
            if tokens:
                all_grouped = catalog.list_catalog_products(d)
                scored = []
                for g in all_grouped:
                    haystack = " ".join([
                        str(g.get("name_en") or ""),
                        str(g.get("name_kn") or ""),
                        str(g.get("category") or ""),
                        " ".join(str(b.get("brand") or "") for b in (g.get("brands") or [])),
                    ]).lower()
                    hits = sum(1 for tok in tokens if tok in haystack)
                    if hits > 0:
                        scored.append((hits, g))
                scored.sort(key=lambda pair: pair[0], reverse=True)
                grouped = [pair[1] for pair in scored]
        matches: List[EnrichedMatch] = []

        for idx, g in enumerate(grouped[:limit]):
            brand_entries = g.get("brands") or []
            if not brand_entries:
                continue

            # Pick requested brand if present, otherwise first brand
            chosen_entry = brand_entries[0]
            if brand:
                b_lower = brand.lower()
                for be in brand_entries:
                    if b_lower in (be.get("brand") or "").lower():
                        chosen_entry = be
                        break

            prod_doc = d.products.find_one({"_id": _parse_id(chosen_entry["product_id"])})
            if not prod_doc:
                continue

            main_card = self._to_product_card(d, prod_doc, village)

            other_brands: List[ProductCard] = []
            for be in brand_entries:
                if be["product_id"] == chosen_entry["product_id"]:
                    continue
                bdoc = d.products.find_one({"_id": _parse_id(be["product_id"])})
                if bdoc:
                    other_brands.append(self._to_product_card(d, bdoc, village))

            rel_docs = list(
                d.products.find(
                    {
                        "category": main_card.category,
                        "product_group": {"$ne": prod_doc.get("product_group")},
                        "is_active": {"$ne": False},
                    }
                ).limit(4)
            )
            related = [self._to_product_card(d, r, village) for r in rel_docs]

            matches.append(
                EnrichedMatch(
                    requested_qty=requested_qty,
                    requested_brand=brand,
                    match_score=round(max(0.5, 1.0 - idx * 0.1), 2),
                    product=main_card,
                    other_brands=other_brands,
                    related_products=related,
                )
            )

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return matches, latency_ms

    def get_catalogue(self, village: str = "Chinnapura", category: Optional[str] = None) -> List[ProductCard]:
        d = db.database()
        q: dict[str, Any] = {"is_active": {"$ne": False}}
        if category:
            q["category"] = category
        return [self._to_product_card(d, r, village) for r in d.products.find(q).limit(50)]

    def add_product(self, req: NewProductRequest) -> ProductCard:
        d = db.database()
        last = d.products.find_one({"_id": {"$type": "number"}}, sort=[("_id", -1)], projection={"_id": 1})
        next_id = int(last["_id"]) + 1 if last else 1000
        doc = {
            "_id": next_id,
            "name_en": req.name_en.strip(),
            "name_kn": (req.name_kn or req.name_en).strip(),
            "name_hi": (req.name_hi or req.name_en).strip(),
            "unit": req.unit.strip(),
            "shop_price": float(req.shop_price),
            "brand": req.brand.strip(),
            "category": req.category.strip(),
            "product_group": req.product_group or req.name_en.strip().lower().replace(" ", "_"),
            "images": [req.photo_url] if req.photo_url else [],
            "is_active": True,
        }
        d.products.insert_one(doc)
        return self._to_product_card(d, doc, req.village)

    def confirm_orders(
        self,
        household_id: str,
        village: str,
        items: List[OrderLineInput],
    ) -> List[ConfirmedOrderRecord]:
        d = db.database()
        hh_id = _parse_id(household_id)
        confirmed: List[ConfirmedOrderRecord] = []

        for item in items:
            pid = _parse_id(item.product_id)
            prod = d.products.find_one({"_id": pid})
            if not prod:
                raise ValueError(f"Product '{item.product_id}' not found.")

            shop_price = float(prod.get("shop_price") or 0.0)
            pool = d.pools.find_one({"product_id": pid, "state": {"$in": ["open", "OPEN"]}})
            if not pool:
                last_pool = d.pools.find_one({"_id": {"$type": "number"}}, sort=[("_id", -1)], projection={"_id": 1})
                pool_id = int(last_pool["_id"]) + 1 if last_pool else 1
                pool = {
                    "_id": pool_id,
                    "village": village,
                    "product_id": pid,
                    "shop_price": shop_price,
                    "state": "open",
                    "tiers": catalog._default_tiers(shop_price),
                }
                d.pools.insert_one(pool)
            else:
                pool_id = pool["_id"]

            limit_price = float(item.limit_price) if item.limit_price is not None else shop_price
            hold_amount = round(item.qty * limit_price, 2)
            order_id = f"ord_{uuid.uuid4().hex[:10]}"

            d.orders.insert_one(
                {
                    "_id": order_id,
                    "pool_id": pool_id,
                    "household_id": hh_id,
                    "qty": float(item.qty),
                    "limit_price": limit_price,
                    "hold": hold_amount,
                    "charged": 0.0,
                    "refunded": 0.0,
                    "status": "held",
                    "created_at": datetime.now(timezone.utc).isoformat(),
                }
            )

            ledger_entry = ledger.append(
                d,
                "ORDER_CONFIRMED",
                {
                    "order_id": order_id,
                    "pool_id": str(pool_id),
                    "household_id": str(hh_id),
                    "product_id": str(pid),
                    "qty": item.qty,
                    "hold": hold_amount,
                },
            )
            pool_summary = self._pool_summary_from_doc(d, pool, shop_price)
            confirmed.append(
                ConfirmedOrderRecord(
                    order_id=order_id,
                    pool_id=str(pool_id),
                    product_id=str(pid),
                    product_name_en=prod.get("name_en") or prod.get("name") or "",
                    qty=item.qty,
                    limit_price=limit_price,
                    hold=hold_amount,
                    status="held",
                    pool_summary=pool_summary,
                    ledger_hash=str(ledger_entry.get("hash", "")),
                )
            )

        return confirmed

    def get_pool_summary(self, pool_id: str) -> Optional[PoolSummary]:
        d = db.database()
        pool = d.pools.find_one({"_id": _parse_id(pool_id)})
        if not pool:
            return None
        prod = d.products.find_one({"_id": pool["product_id"]}) or {}
        return self._pool_summary_from_doc(d, pool, float(prod.get("shop_price") or pool.get("shop_price") or 0.0))

    def list_households(self, village: Optional[str] = None, limit: int = 20) -> List[HouseholdSummary]:
        d = db.database()
        q = {"village": village} if village else {}
        rows = d.households.find(q).limit(limit)
        return [
            HouseholdSummary(
                id=str(r["_id"]),
                village=r.get("village") or "Chinnapura",
                name=r.get("name") or "Household",
                shg_code=r.get("shg_code") or r.get("household_code") or "SHG",
                status=r.get("verification_status") or r.get("status") or "verified",
            )
            for r in rows
        ]
