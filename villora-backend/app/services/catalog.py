"""Catalog browsing, brand-isolated pool matching, and verified family order/payment service."""
from __future__ import annotations

import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException
from pymongo.client_session import ClientSession
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from .. import auth, db, ledger
from ..auction import next_tier, unit_price
from ..models import OrderLineDoc, PaymentDoc, PaymentStatus, PaymentTx, rupees_to_paise
from . import wallet as wallet_svc
from .onboarding import compute_dashboard_state, find_user_family

ACTIVE_POOL_STATES = [
    "open", "OPEN", "target_reached", "TARGET_REACHED", "extended", "EXTENDED",
    "awaiting_supplier", "AWAITING_SUPPLIER", "confirmed", "CONFIRMED",
]
OPEN_POOL_STATES = ["open", "OPEN", "target_reached", "TARGET_REACHED", "extended", "EXTENDED"]
MAX_ORDER_QTY = 500.0


def _id_str(val: Any) -> Any:
    return str(val) if isinstance(val, ObjectId) else val


def resolve_user_cluster_context(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    """Resolve authoritative village & cluster from user/household/family records."""
    uid = user["_id"]
    family = find_user_family(d, uid)
    dashboard_state = compute_dashboard_state(user, family)

    household = None
    if family and family.get("household_id") is not None:
        household = d.households.find_one({"_id": family["household_id"]})
    elif user.get("household_id") is not None:
        household = d.households.find_one({"_id": user["household_id"]})

    village = None
    vid = user.get("village_id") or (household.get("village_id") if household else None)
    if vid is not None:
        village = d.villages.find_one({"_id": vid})
    if not village and (user.get("village_name") or (household and household.get("village"))):
        vname = user.get("village_name") or household.get("village")
        village = d.villages.find_one({"name": vname})

    cluster_id = village.get("cluster_id") if village else None
    cluster = d.clusters.find_one({"_id": cluster_id}) if cluster_id is not None else None
    village_name = (village.get("name") if village else None) or user.get("village_name") or (household.get("village") if household else None)

    return {
        "family": family,
        "household": household,
        "village": village,
        "cluster": cluster,
        "cluster_id": cluster_id,
        "village_name": village_name,
        "dashboard_state": dashboard_state,
    }


def _is_product_available_in_cluster(prod: dict[str, Any], cluster_id: Any) -> bool:
    if prod.get("is_active") is False:
        return False
    avail = prod.get("available_clusters")
    if avail is not None and cluster_id is not None:
        return cluster_id in avail
    return True


def _product_group_key(prod: dict[str, Any]) -> str:
    return str(prod.get("product_group") or prod.get("catalogue_id") or prod["_id"])


def _active_pools_by_product(
    d: Database,
    cluster_id: Any,
    village_name: Optional[str] = None,
) -> dict[Any, list[dict[str, Any]]]:
    query: dict[str, Any] = {"state": {"$in": ACTIVE_POOL_STATES}}
    if village_name:
        v_regex = {"$regex": f"^{re.escape(village_name)}$", "$options": "i"}
        if cluster_id is not None:
            query["$or"] = [
                {"village": v_regex},
                {
                    "cluster_id": cluster_id,
                    "is_area_instance": {"$ne": True},
                    "parent_offering_id": None,
                },
            ]
        else:
            query["village"] = v_regex
    elif cluster_id is not None:
        query["cluster_id"] = cluster_id
    out: dict[Any, list[dict[str, Any]]] = {}
    for p in d.pools.find(query).sort("_id", 1):
        out.setdefault(p["product_id"], []).append(p)
    return out


def list_catalog_categories(d: Database, cluster_id: Any = None) -> list[dict[str, Any]]:
    counts: dict[str, int] = {}
    groups_seen: dict[str, set[str]] = {}
    for prod in d.products.find({"is_active": {"$ne": False}}).sort("_id", 1):
        if not _is_product_available_in_cluster(prod, cluster_id):
            continue
        cat = prod.get("category") or "Other available village products"
        gkey = _product_group_key(prod)
        seen = groups_seen.setdefault(cat, set())
        if gkey not in seen:
            seen.add(gkey)
            counts[cat] = counts.get(cat, 0) + 1
    return [{"name": cat, "count": cnt} for cat, cnt in counts.items()]


def list_catalog_products(
    d: Database,
    *,
    cluster_id: Any = None,
    village_name: Optional[str] = None,
    category: Optional[str] = None,
    q: Optional[str] = None,
) -> list[dict[str, Any]]:
    pools_map = _active_pools_by_product(d, cluster_id, village_name=village_name)
    grouped: dict[str, dict[str, Any]] = {}
    search_lower = q.strip().lower() if q and q.strip() else None
    cat_lower = category.strip().lower() if category and category.strip() and category.strip().lower() != "all" else None

    for prod in d.products.find({"is_active": {"$ne": False}}).sort("_id", 1):
        if not _is_product_available_in_cluster(prod, cluster_id):
            continue
        prod_cat = prod.get("category") or "Other available village products"
        if cat_lower and prod_cat.lower() != cat_lower:
            continue

        brand_name = prod.get("brand") or "Standard"
        if search_lower:
            haystack = " ".join([
                str(prod.get("name_en") or ""),
                str(prod.get("name_kn") or ""),
                str(prod.get("group_name_en") or ""),
                str(prod.get("group_name_kn") or ""),
                brand_name,
                prod_cat,
            ]).lower()
            if search_lower not in haystack:
                continue

        gkey = _product_group_key(prod)
        prod_pools = pools_map.get(prod["_id"], [])
        open_pool = next((p for p in prod_pools if str(p.get("state", "")).lower() == "open"), prod_pools[0] if prod_pools else None)

        brand_entry = {
            "product_id": _id_str(prod["_id"]),
            "brand": brand_name,
            "unit": prod.get("unit", "unit"),
            "shop_price": prod["shop_price"],
            "active_pool_id": _id_str(open_pool["_id"]) if open_pool else None,
            "active_pool_state": str(open_pool.get("state", "")).upper() if open_pool else None,
        }

        if gkey not in grouped:
            grouped[gkey] = {
                "product_key": gkey,
                "name_en": prod.get("group_name_en") or prod.get("name_en") or prod.get("name"),
                "name_kn": prod.get("group_name_kn") or prod.get("name_kn"),
                "category": prod_cat,
                "unit": prod.get("unit", "unit"),
                "images": prod.get("images", []),
                "starting_price": prod["shop_price"],
                "active_pools_count": 1 if prod_pools else 0,
                "brands": [brand_entry],
            }
        else:
            entry = grouped[gkey]
            entry["brands"].append(brand_entry)
            entry["starting_price"] = min(entry["starting_price"], prod["shop_price"])
            if prod_pools:
                entry["active_pools_count"] += 1

    return list(grouped.values())


def get_catalog_product_detail(
    d: Database,
    product_key: str,
    *,
    cluster_id: Any = None,
    village_name: Optional[str] = None,
) -> dict[str, Any]:
    pools_map = _active_pools_by_product(d, cluster_id, village_name=village_name)
    clauses: list[dict[str, Any]] = [
        {"product_group": product_key},
        {"catalogue_id": product_key},
    ]
    try:
        clauses.append({"_id": auth.parse_entity_id(product_key)})
    except HTTPException:
        pass

    matches = [
        p for p in d.products.find({"$or": clauses, "is_active": {"$ne": False}}).sort("_id", 1)
        if _is_product_available_in_cluster(p, cluster_id)
    ]
    if not matches:
        raise HTTPException(404, "Product not found or unavailable in your cluster")

    # If matched by a single brand's _id/catalogue_id, also pull sibling brands in the same product_group
    group_val = matches[0].get("product_group")
    if group_val:
        matches = [
            p for p in d.products.find({"product_group": group_val, "is_active": {"$ne": False}}).sort("_id", 1)
            if _is_product_available_in_cluster(p, cluster_id)
        ]

    brands = []
    for prod in matches:
        prod_pools = pools_map.get(prod["_id"], [])
        open_pool = next((p for p in prod_pools if str(p.get("state", "")).lower() == "open"), prod_pools[0] if prod_pools else None)
        brands.append({
            "product_id": _id_str(prod["_id"]),
            "brand": prod.get("brand") or "Standard",
            "unit": prod.get("unit", "unit"),
            "shop_price": prod["shop_price"],
            "description": prod.get("description"),
            "images": prod.get("images", []),
            "active_pool_id": _id_str(open_pool["_id"]) if open_pool else None,
            "active_pool_state": str(open_pool.get("state", "")).upper() if open_pool else None,
        })

    first = matches[0]
    return {
        "product_key": _product_group_key(first),
        "name_en": first.get("group_name_en") or first.get("name_en") or first.get("name"),
        "name_kn": first.get("group_name_kn") or first.get("name_kn"),
        "category": first.get("category") or "Other available village products",
        "unit": first.get("unit", "unit"),
        "images": first.get("images", []),
        "brands": brands,
    }


def find_or_create_matching_pool(
    d: Database,
    *,
    user: dict[str, Any],
    product_id: Any,
    brand: Optional[str] = None,
    requested_cluster_id: Any = None,
) -> dict[str, Any]:
    """Find an existing supplier-created active pool for (product_id, brand, cluster_id)."""
    ctx = resolve_user_cluster_context(d, user)
    cluster_id = ctx["cluster_id"]
    village_name = ctx["village_name"]
    village_id = ctx["village"]["_id"] if ctx["village"] else user.get("village_id")

    if cluster_id is None or not village_name:
        raise HTTPException(400, "Complete your village setup before accessing village pools")

    if requested_cluster_id is not None:
        parsed_req_cluster = auth.parse_entity_id(str(requested_cluster_id))
        if parsed_req_cluster != cluster_id:
            raise HTTPException(403, "You cannot access pools outside your village cluster")

    pid = auth.parse_entity_id(str(product_id))
    prod = d.products.find_one({"_id": pid})
    if not prod or prod.get("is_active") is False:
        raise HTTPException(404, "Product is not active or does not exist")
    if not _is_product_available_in_cluster(prod, cluster_id):
        raise HTTPException(403, "This product is not available in your cluster")

    prod_brand = prod.get("brand") or "Standard"
    if brand is not None and brand.strip().lower() != prod_brand.lower():
        raise HTTPException(422, f"Brand '{brand}' does not match product '{prod.get('name_en')}' ({prod_brand})")

    v_regex = {"$regex": f"^{re.escape(village_name)}$", "$options": "i"}
    # 1. Look for existing OPEN pool for (product_id, brand, village) first, then legacy non-area cluster pool
    existing_open = d.pools.find_one({
        "product_id": pid,
        "brand": prod_brand,
        "village": v_regex,
        "state": {"$in": OPEN_POOL_STATES},
    })
    if not existing_open:
        existing_open = d.pools.find_one({
            "product_id": pid,
            "brand": prod_brand,
            "cluster_id": cluster_id,
            "is_area_instance": {"$ne": True},
            "parent_offering_id": None,
            "state": {"$in": OPEN_POOL_STATES},
        })
    if existing_open:
        return {
            "pool_id": _id_str(existing_open["_id"]),
            "created": False,
            "state": str(existing_open.get("state", "OPEN")).upper(),
            "can_participate": ctx["dashboard_state"] == "FAMILY_VERIFIED",
            "participation_state": ctx["dashboard_state"],
        }

    # 2. Look for existing in-progress pool for (product_id, brand, village) or legacy cluster pool
    existing_active = d.pools.find_one({
        "product_id": pid,
        "brand": prod_brand,
        "village": v_regex,
        "state": {"$in": ACTIVE_POOL_STATES},
    })
    if not existing_active:
        existing_active = d.pools.find_one({
            "product_id": pid,
            "brand": prod_brand,
            "cluster_id": cluster_id,
            "is_area_instance": {"$ne": True},
            "parent_offering_id": None,
            "state": {"$in": ACTIVE_POOL_STATES},
        })
    if existing_active:
        return {
            "pool_id": _id_str(existing_active["_id"]),
            "created": False,
            "state": str(existing_active.get("state")).upper(),
            "can_participate": False,
            "participation_state": ctx["dashboard_state"],
        }

    # Suppliers are solely responsible for creating pools via supplier_pools.create_supplier_pool
    raise HTTPException(
        404,
        "No active supplier-created pool is currently open for this product and brand in your cluster",
    )


def join_pool_for_verified_family(
    d: Database,
    *,
    user: dict[str, Any],
    pool_id: str,
    qty: float,
    limit_price: Optional[float] = None,
    idempotency_key: Optional[str] = None,
) -> dict[str, Any]:
    """Validate verification, cluster, pool state, quantity, and create OrderLine + Payment atomically."""
    ctx = resolve_user_cluster_context(d, user)
    fam = ctx["family"]
    state = ctx["dashboard_state"]
    if state != "FAMILY_VERIFIED" or not fam:
        raise HTTPException(403, f"Your family must be verified before joining pools (current state: {state})")

    if qty <= 0 or qty > MAX_ORDER_QTY:
        raise HTTPException(422, f"Quantity must be between 1 and {int(MAX_ORDER_QTY)}")

    pid = auth.parse_entity_id(pool_id)
    p = d.pools.find_one({"_id": pid})
    if not p:
        raise HTTPException(404, "Pool not found")

    if p.get("cluster_id") is not None and ctx["cluster_id"] is not None:
        if p["cluster_id"] != ctx["cluster_id"]:
            raise HTTPException(403, "You cannot join a pool outside your village cluster")

    if p.get("is_area_instance") or p.get("parent_offering_id") is not None:
        pool_village = (p.get("village") or "").strip().lower()
        user_village = (ctx.get("village_name") or "").strip().lower()
        if not user_village or (pool_village and pool_village != user_village):
            raise HTTPException(403, f"You cannot join a pool for {p.get('village')} from your village ({ctx.get('village_name') or 'unassigned'})")

    if str(p.get("state", "")).upper() not in ("OPEN", "TARGET_REACHED", "EXTENDED"):
        raise HTTPException(409, "Pool is not open for orders")

    now_dt = datetime.now(timezone.utc)
    closes_at = p.get("closes_at")
    if isinstance(closes_at, datetime):
        c_aware = closes_at if closes_at.tzinfo else closes_at.replace(tzinfo=timezone.utc)
        if now_dt >= c_aware:
            raise HTTPException(409, "Pool collection deadline has expired")

    # Idempotency check: if this exact request was already processed, return the existing order
    if idempotency_key:
        existing_by_key = d.orders.find_one({"idempotency_key": idempotency_key, "family_id": fam["_id"]})
        if existing_by_key:
            pay = d.payments.find_one({"order_line_id": existing_by_key["_id"]})
            return {
                "ok": True,
                "idempotent_replay": True,
                "order_id": str(existing_by_key["_id"]),
                "payment_id": str(pay["_id"]) if pay else None,
                "hold_amount": existing_by_key["hold"],
                "order": OrderLineDoc(**existing_by_key).to_contract().model_dump(),
                "payment": PaymentDoc(**pay).to_contract().model_dump() if pay else None,
            }

    prod = d.products.find_one({"_id": p["product_id"]}) or {}
    if prod.get("is_active") is False:
        raise HTTPException(409, "This product is currently inactive")

    shop_price = float(p["shop_price"])
    effective_limit = float(limit_price) if limit_price is not None else shop_price
    if effective_limit <= 0 or effective_limit > shop_price * 1.5:
        raise HTTPException(422, "Invalid limit price for this pool")

    hold = round(float(qty) * effective_limit, 2)
    reserved_paise = rupees_to_paise(hold)
    max_demand = p.get("maximum_demand")

    def _txn(session: Optional[ClientSession]) -> dict[str, Any]:
        # Re-verify pool state & maximum capacity inside transaction
        fresh_pool = d.pools.find_one({"_id": pid}, session=session)
        if not fresh_pool or str(fresh_pool.get("state", "")).upper() not in ("OPEN", "TARGET_REACHED", "EXTENDED"):
            raise HTTPException(409, "Pool is not open for orders")

        if max_demand is not None:
            agg = next(d.orders.aggregate([
                {"$match": {"pool_id": pid, "status": {"$in": ["held", "confirmed", "in_delivery", "delivered", "completed", "charged"]}}},
                {"$group": {"_id": None, "total": {"$sum": "$qty"}}},
            ], session=session), None)
            current_qty = float(agg["total"]) if agg else 0.0
            if current_qty + float(qty) > float(max_demand):
                remaining_cap = max(0.0, round(float(max_demand) - current_qty, 2))
                raise HTTPException(
                    409,
                    f"Order exceeds pool maximum capacity ({max_demand}). Remaining capacity: {remaining_cap}.",
                )

        order_model = OrderLineDoc(
            pool_id=pid,
            household_id=fam["household_id"],
            family_id=fam["_id"],
            user_id=user["_id"],
            qty=float(qty),
            unit=prod.get("unit"),
            limit_price=effective_limit,
            hold=hold,
            charged=0.0,
            refunded=0.0,
        )
        order_doc = order_model.to_mongo()
        order_doc["created_at"] = time.time()
        order_doc["wallet_reserved"] = True
        order_doc["reserved_paise"] = reserved_paise
        if idempotency_key:
            order_doc["idempotency_key"] = idempotency_key

        # Pre-check available wallet balance BEFORE inserting order so non-transactional mocks never leave orphan orders
        pre_wallet = wallet_svc.get_or_create_wallet(d, fam["household_id"], session=session)
        pre_avail = int(pre_wallet.get("available_balance_paise", 0))
        if pre_avail < reserved_paise:
            shortfall_p = reserved_paise - pre_avail
            raise HTTPException(
                402,
                detail={
                    "code": "INSUFFICIENT_WALLET_BALANCE",
                    "message": (
                        f"Insufficient wallet balance. Required ₹{hold:.2f}, "
                        f"available ₹{wallet_svc.paise_to_rupees(pre_avail):.2f}, "
                        f"shortfall ₹{wallet_svc.paise_to_rupees(shortfall_p):.2f}."
                    ),
                    "required_amount": hold,
                    "available_amount": wallet_svc.paise_to_rupees(pre_avail),
                    "shortfall": wallet_svc.paise_to_rupees(shortfall_p),
                },
            )

        try:
            oid = d.orders.insert_one(order_doc, session=session).inserted_id
        except DuplicateKeyError:
            raise HTTPException(409, "Your family already has an active order in this pool")

        reserve_idem = f"order-reserve:{idempotency_key or oid}"
        wallet_res = wallet_svc.reserve_for_order(
            d,
            household_id=fam["household_id"],
            user_id=user["_id"],
            order_id=oid,
            pool_id=pid,
            amount_paise=reserved_paise,
            idempotency_key=reserve_idem,
            description=f"Reserved for Pool #{pid} ({prod.get('name_en') or 'Product'} x {qty} {prod.get('unit') or ''})",
            session=session,
        )

        pay_model = PaymentDoc(
            order_line_id=oid,
            pool_id=pid,
            household_id=fam["household_id"],
            family_id=fam["_id"],
            hold_amount=hold,
            charged_amount=0.0,
            refunded_amount=0.0,
            status=PaymentStatus.HELD,
            idempotency_key=idempotency_key,
            transactions=[
                PaymentTx(
                    event="hold_placed",
                    amount=hold,
                    idempotency_key=idempotency_key or f"hold-{oid}",
                    note="Wallet reservation for collective pool order",
                )
            ],
        )
        pay_doc = pay_model.to_mongo()
        try:
            pay_id = d.payments.insert_one(pay_doc, session=session).inserted_id
        except DuplicateKeyError:
            existing_pay = d.payments.find_one({"order_line_id": oid}, session=session)
            pay_id = existing_pay["_id"] if existing_pay else None

        return {
            "oid": oid,
            "pay_id": pay_id,
            "order_doc": order_doc,
            "pay_doc": pay_doc,
            "wallet": wallet_res["wallet"],
        }

    tx_out = db.run_in_transaction(_txn)
    oid = tx_out["oid"]
    pay_id = tx_out["pay_id"]
    order_doc = tx_out["order_doc"]
    pay_doc = tx_out["pay_doc"]

    ledger.append(
        d,
        "order_held",
        {"pool": str(pid), "household": str(fam["household_id"]), "family": str(fam["_id"]), "qty": qty, "hold": hold},
        related_pool_id=pid,
        related_order_id=oid,
    )

    from .. import ws
    from . import supplier_pools as sp_svc
    sp_svc.evaluate_pool_target_reached(d, pid)
    ws.emit_pool_update(d, pid, event="pool_updated")
    wallet_serialized = wallet_svc.serialize_wallet(tx_out["wallet"])
    ws.emit_wallet_update(fam["household_id"], wallet_serialized)

    order_doc["_id"] = oid
    pay_doc["_id"] = pay_id
    return {
        "ok": True,
        "idempotent_replay": False,
        "order_id": str(oid),
        "payment_id": str(pay_id) if pay_id else None,
        "hold_amount": hold,
        "wallet": wallet_serialized,
        "order": OrderLineDoc(**order_doc).to_contract().model_dump(),
        "payment": PaymentDoc(**pay_doc).to_contract().model_dump() if pay_id else None,
    }


def get_family_order_in_pool(d: Database, user: dict[str, Any], pool_id: str) -> Optional[dict[str, Any]]:
    fam = find_user_family(d, user["_id"])
    if not fam:
        return None
    pid = auth.parse_entity_id(pool_id)
    order = d.orders.find_one(
        {"pool_id": pid, "family_id": fam["_id"]},
        sort=[("created_at", -1)],
    )
    if not order:
        return None
    pay = d.payments.find_one({"order_line_id": order["_id"]})
    return {
        "order": OrderLineDoc(**order).to_contract().model_dump(),
        "payment": PaymentDoc(**pay).to_contract().model_dump() if pay else None,
        "charged_amount": order.get("charged", 0.0),
        "refunded_amount": order.get("refunded", 0.0),
    }


def get_order_detail(d: Database, user: dict[str, Any], order_id: str) -> dict[str, Any]:
    fam = find_user_family(d, user["_id"])
    if not fam:
        raise HTTPException(403, "No family found for user")
    oid = auth.parse_entity_id(order_id)
    order = d.orders.find_one({"_id": oid})
    if not order:
        raise HTTPException(404, "Order not found")
    if order.get("family_id") != fam["_id"]:
        raise HTTPException(403, "You are not authorized to view this order")

    pay = d.payments.find_one({"order_line_id": oid})
    pool = d.pools.find_one({"_id": order["pool_id"]}) or {}
    prod = d.products.find_one({"_id": pool.get("product_id")}) or {}
    return {
        "order": OrderLineDoc(**order).to_contract().model_dump(),
        "payment": PaymentDoc(**pay).to_contract().model_dump() if pay else None,
        "pool": {
            "id": _id_str(pool.get("_id")),
            "state": str(pool.get("state", "")).upper(),
            "village": pool.get("village"),
            "brand": pool.get("brand") or prod.get("brand"),
            "product": prod.get("name_en") or prod.get("name"),
            "unit": prod.get("unit"),
            "shop_price": pool.get("shop_price"),
            "award": pool.get("award") if str(pool.get("state", "")).upper() in ("AWARDED", "IN_DELIVERY", "SETTLED", "CONFIRMED", "COMPLETED") else None,
        },
    }


def cancel_family_order(d: Database, user: dict[str, Any], order_id: str) -> dict[str, Any]:
    """Allow a verified family to cancel an order before supplier confirmation and release its wallet reservation."""
    fam = find_user_family(d, user["_id"])
    if not fam:
        raise HTTPException(403, "No family found for user")
    oid = auth.parse_entity_id(order_id)
    order = d.orders.find_one({"_id": oid})
    if not order:
        raise HTTPException(404, "Order not found")
    if order.get("family_id") != fam["_id"]:
        raise HTTPException(403, "You are not authorized to cancel this order")
    if order.get("status") != "held":
        raise HTTPException(409, f"Cannot cancel order in status '{order.get('status')}'")

    pool = d.pools.find_one({"_id": order["pool_id"]})
    if pool and str(pool.get("state", "")).upper() in ("CONFIRMED", "IN_DELIVERY", "COMPLETED", "SETTLED"):
        raise HTTPException(409, "Cannot cancel order after supplier has confirmed the pool")

    now = datetime.now(timezone.utc)
    res_paise = int(order.get("reserved_paise") or rupees_to_paise(order.get("hold", 0)))

    def _txn(session: Optional[ClientSession]) -> dict[str, Any]:
        upd = d.orders.find_one_and_update(
            {"_id": oid, "status": "held"},
            {"$set": {"status": "cancelled", "refunded": float(order.get("hold", 0)), "updated_at": now}},
            session=session,
        )
        if not upd:
            raise HTTPException(409, "Order was already cancelled or confirmed")

        w_res = None
        if res_paise > 0 and order.get("wallet_reserved"):
            w_res = wallet_svc.release_reservation_for_order(
                d,
                household_id=order["household_id"],
                user_id=user["_id"],
                order_id=oid,
                pool_id=order["pool_id"],
                release_paise=res_paise,
                idempotency_key=f"order-cancel-{oid}:release",
                description=f"Reservation released on order cancellation (Pool #{order['pool_id']})",
                session=session,
            )
        d.payments.update_one(
            {"order_line_id": oid, "status": "held"},
            {"$set": {"refunded_amount": float(order.get("hold", 0)), "status": "refunded", "updated_at": now}},
            session=session,
        )
        return {"wallet": w_res["wallet"] if w_res else wallet_svc.get_or_create_wallet(d, order["household_id"], session=session)}

    tx_out = db.run_in_transaction(_txn)
    ledger.append(
        d,
        "order_cancelled_by_household",
        {"pool": str(order["pool_id"]), "order_id": str(oid), "released_amount": float(order.get("hold", 0))},
        related_pool_id=order["pool_id"],
        related_order_id=oid,
    )
    return {
        "ok": True,
        "order_id": str(oid),
        "status": "cancelled",
        "released_amount": float(order.get("hold", 0)),
        "wallet": wallet_svc.serialize_wallet(tx_out["wallet"]),
    }


def get_order_invoice(d: Database, user: dict[str, Any], order_id_raw: str) -> dict[str, Any]:
    """Return structured invoice details for a completed and paid family order."""
    oid = auth.parse_entity_id(order_id_raw)
    order = d.orders.find_one({"_id": oid})
    if not order:
        raise HTTPException(404, "Order not found")

    fam = find_user_family(d, user["_id"])
    owns_order = (
        order.get("user_id") == user["_id"]
        or (fam is not None and order.get("family_id") == fam["_id"])
        or (fam is not None and order.get("household_id") == fam.get("household_id"))
    )
    if not owns_order:
        raise HTTPException(403, "You are not authorized to access this invoice")

    if str(order.get("status", "")).lower() not in ("completed", "charged"):
        raise HTTPException(409, "Invoice is only available after delivery completion and payment capture")

    pool = d.pools.find_one({"_id": order["pool_id"]}) or {}
    prod = d.products.find_one({"_id": pool.get("product_id")}) or {}
    sup = d.suppliers.find_one({"_id": pool.get("supplier_id")}) or {}
    deliv = d.deliveries.find_one({"order_line_id": oid}) or {}
    pay = d.payments.find_one({"order_line_id": oid}) or {}
    hh = d.households.find_one({"_id": order.get("household_id")}) or {}
    if not fam and order.get("family_id") is not None:
        fam = d.families.find_one({"_id": order["family_id"]})

    qty = float(order.get("qty", 0))
    shop_unit = float(order.get("shop_price_snapshot") or pool.get("shop_price") or order.get("limit_price") or 0)
    final_unit = float(order.get("unit_price_snapshot") or (float(order.get("charged", 0)) / qty if qty > 0 else shop_unit))
    charged = float(order.get("charged") or pay.get("charged_amount") or 0)
    refunded = float(order.get("refunded") or pay.get("refunded_amount") or 0)
    hold_amt = float(order.get("hold") or pay.get("hold_amount") or 0)
    savings = max(0.0, round(shop_unit * qty - charged, 2))
    delivered_at = order.get("delivered_at") or deliv.get("delivered_at")

    return {
        "invoice_number": f"HS-INV-{str(oid)[-8:].upper()}",
        "issued_at": (delivered_at.isoformat() if isinstance(delivered_at, datetime) else datetime.now(timezone.utc).isoformat()),
        "order_id": str(oid),
        "pool_id": str(order["pool_id"]),
        "product_name": prod.get("name_en") or prod.get("name") or "Product",
        "brand": pool.get("brand") or prod.get("brand") or "Standard",
        "unit": order.get("unit") or pool.get("quantity_unit") or prod.get("unit") or "unit",
        "qty": qty,
        "shop_unit_price": shop_unit,
        "final_unit_price": round(final_unit, 2),
        "hold_amount": hold_amt,
        "charged_amount": charged,
        "refunded_amount": refunded,
        "savings_amount": savings,
        "payment_status": "COMPLETED",
        "delivery_status": deliv.get("delivery_status") or "DELIVERED",
        "delivered_at": delivered_at.isoformat() if isinstance(delivered_at, datetime) else None,
        "pickup_location": deliv.get("delivery_location") or pool.get("village") or hh.get("village"),
        "supplier_name": sup.get("business_name") or sup.get("name") or "Verified Supplier",
        "family_name": (fam.get("family_name") if fam else None) or hh.get("name") or f"Household #{order.get('household_id')}",
        "village_name": pool.get("village") or hh.get("village") or "",
    }
