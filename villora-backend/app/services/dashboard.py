"""Villager dashboard aggregation service (pools, orders, real savings, family, notifications)."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Optional

from bson import ObjectId
from pymongo.database import Database

from ..auction import next_tier, unit_price
from .onboarding import (
    _serialize,
    _serialize_public_household,
    compute_dashboard_state,
    find_user_family,
)
from ..auth import sanitize_user

LIVE_ORDER_STATUSES = ["held", "confirmed", "in_delivery", "delivered", "completed", "charged"]


def _pool_baskets_map(d: Database, pool_ids: list[Any]) -> dict[Any, tuple[float, int, int]]:
    if not pool_ids:
        return {}
    out: dict[Any, tuple[float, int, int]] = {}
    for row in d.orders.aggregate([
        {"$match": {"pool_id": {"$in": pool_ids}, "status": {"$in": LIVE_ORDER_STATUSES}}},
        {"$group": {"_id": "$pool_id", "total_qty": {"$sum": "$qty"}, "order_count": {"$sum": 1}, "hset": {"$addToSet": "$household_id"}}},
    ]):
        out[row["_id"]] = (float(row["total_qty"]), len(row["hset"]), int(row["order_count"]))
    return out


def list_villager_pools(d: Database, village_name: Optional[str] = None) -> list[dict[str, Any]]:
    query: dict[str, Any] = {}
    if village_name:
        query["village"] = {"$regex": f"^{re.escape(village_name.strip())}$", "$options": "i"}
    pools = list(d.pools.find(query).sort("_id", 1))
    if not pools:
        return []

    pool_ids = [p["_id"] for p in pools]
    prod_ids = list({p["product_id"] for p in pools})
    sup_ids = list({p["supplier_id"] for p in pools if p.get("supplier_id") is not None})
    baskets = _pool_baskets_map(d, pool_ids)
    prods = {pr["_id"]: pr for pr in d.products.find({"_id": {"$in": prod_ids}})}
    sups = {s["_id"]: s for s in d.suppliers.find({"_id": {"$in": sup_ids}}, {"business_name": 1, "name": 1})} if sup_ids else {}

    items = []
    for p in pools:
        q, n, oc = baskets.get(p["_id"], (0.0, 0, 0))
        prod = prods.get(p["product_id"], {})
        sup = sups.get(p.get("supplier_id"), {})
        tiers = p.get("tiers", [])
        cur_price = unit_price(tiers, q)
        nq, npz = next_tier(tiers, q)
        remaining = max(0.0, round(nq - q, 2)) if nq is not None else None
        moq = float(p.get("minimum_demand", 0))
        items.append({
            "id": str(p["_id"]) if isinstance(p["_id"], ObjectId) else p["_id"],
            "village": p.get("village"),
            "cluster_id": str(p["cluster_id"]) if isinstance(p.get("cluster_id"), ObjectId) else p.get("cluster_id"),
            "product_id": str(p["product_id"]) if isinstance(p["product_id"], ObjectId) else p["product_id"],
            "supplier_id": str(p["supplier_id"]) if isinstance(p.get("supplier_id"), ObjectId) else p.get("supplier_id"),
            "supplier_name": sup.get("business_name") or sup.get("name"),
            "parent_offering_id": str(p["parent_offering_id"]) if isinstance(p.get("parent_offering_id"), ObjectId) else p.get("parent_offering_id"),
            "is_area_instance": bool(p.get("is_area_instance", False)),
            "product": prod.get("name_en") or prod.get("name"),
            "product_kn": prod.get("name_kn"),
            "brand": p.get("brand") or prod.get("brand") or "Standard",
            "category": prod.get("category", "groceries"),
            "unit": p.get("quantity_unit") or prod.get("unit", "unit"),
            "images": prod.get("images", []),
            "state": str(p.get("state", "open")).upper(),
            "opens_at": p.get("opens_at"),
            "closes_at": p.get("closes_at"),
            "minimum_quantity": moq,
            "maximum_quantity": p.get("maximum_demand"),
            "progress_pct": round(min(100.0, (q / moq) * 100), 1) if moq > 0 else 100.0,
            "moq_reached": q >= moq if moq > 0 else True,
            "target_reached_at": p.get("target_reached_at"),
            "additional_collection_days": p.get("additional_collection_days", 0),
            "supplier_decision": p.get("supplier_decision"),
            "expected_delivery_at": p.get("expected_delivery_at"),
            "delivery_stage": p.get("delivery_stage"),
            "instructions": p.get("instructions"),
            "shop_price": p.get("shop_price"),
            "total_qty": q,
            "households": n,
            "order_count": oc,
            "current_unit_price": cur_price,
            "next_tier_qty": nq,
            "next_tier_price": npz,
            "remaining_to_next_tier": remaining,
            "tiers": tiers,
        })
    return items


def list_family_orders(d: Database, user: dict[str, Any], family: Optional[dict[str, Any]]) -> list[dict[str, Any]]:
    if not family:
        return []
    or_clauses: list[dict[str, Any]] = [{"family_id": family["_id"]}]
    if family.get("household_id") is not None:
        or_clauses.append({"household_id": family["household_id"], "family_id": {"$exists": False}})
    orders = list(d.orders.find({"$or": or_clauses}).sort("created_at", -1))
    if not orders:
        return []

    pool_ids = list({o["pool_id"] for o in orders})
    pools = {p["_id"]: p for p in d.pools.find({"_id": {"$in": pool_ids}})}
    prod_ids = list({p["product_id"] for p in pools.values()})
    prods = {pr["_id"]: pr for pr in d.products.find({"_id": {"$in": prod_ids}})}
    order_ids = [o["_id"] for o in orders]
    deliveries = {deliv["order_line_id"]: deliv for deliv in d.deliveries.find({"order_line_id": {"$in": order_ids}})}
    payments = {pay["order_line_id"]: pay for pay in d.payments.find({"order_line_id": {"$in": order_ids}})}

    out = []
    for o in orders:
        p = pools.get(o["pool_id"], {})
        prod = prods.get(p.get("product_id"), {})
        deliv = deliveries.get(o["_id"])
        pay = payments.get(o["_id"])
        award = p.get("award") or {}
        eff_price = award.get("effective") or award.get("effective_unit_price")
        raw_pay_status = str(pay.get("status", "")).lower() if pay else ""
        if raw_pay_status in ("charged", "released"):
            derived_payment_status = "captured"
        elif raw_pay_status in ("refunded", "failed", "cancelled"):
            derived_payment_status = raw_pay_status
        elif o["status"] in ("refunded", "cancelled", "dropped", "failed"):
            derived_payment_status = "refunded" if o["status"] in ("refunded", "cancelled", "dropped") else "failed"
        elif o["status"] in ("charged", "completed"):
            derived_payment_status = "captured"
        else:
            derived_payment_status = "reserved"

        shop_price_val = o.get("shop_price_snapshot") if o.get("shop_price_snapshot") is not None else p.get("shop_price", o["limit_price"])
        out.append({
            "id": str(o["_id"]) if isinstance(o["_id"], ObjectId) else o["_id"],
            "pool_id": str(o["pool_id"]) if isinstance(o["pool_id"], ObjectId) else o["pool_id"],
            "product": prod.get("name_en") or prod.get("name") or "Product",
            "brand": p.get("brand") or prod.get("brand") or "Standard",
            "unit": o.get("unit") or prod.get("unit") or "unit",
            "qty": o["qty"],
            "limit_price": o["limit_price"],
            "shop_price": shop_price_val,
            "hold_amount": o["hold"],
            "reserved_amount": o["hold"] if o["status"] in ("held", "confirmed", "in_delivery") else 0,
            "final_amount": o.get("final_amount") or o.get("charged", 0),
            "charged_amount": o.get("charged", 0),
            "refunded_amount": o.get("refunded", 0),
            "expected_unit_price": unit_price(p.get("tiers", []), o["qty"]) or shop_price_val,
            "final_unit_price": o.get("unit_price_snapshot") or eff_price,
            "status": o["status"],
            "pool_state": str(p.get("state", "open")).upper(),
            "expected_delivery_at": p.get("expected_delivery_at"),
            "delivery_stage": p.get("delivery_stage"),
            "payment_status": derived_payment_status,
            "delivery_status": deliv.get("delivery_status") if deliv else ("PENDING" if o["status"] in ("charged", "confirmed", "in_delivery") else None),
            "delivery_id": str(deliv["_id"]) if deliv and isinstance(deliv.get("_id"), ObjectId) else (deliv.get("_id") if deliv else None),
            "pickup_otp": deliv.get("pickup_otp_demo") if deliv and deliv.get("delivery_status") != "DELIVERED" else None,
            "pickup_location": deliv.get("delivery_location") if deliv else (f"{p.get('village', 'Village')} Collection Point" if o["status"] in ("charged", "completed") else None),
            "delivered_at": o.get("delivered_at") or (deliv.get("delivered_at") if deliv else None),
            "created_at": o.get("created_at"),
        })
    return out


def compute_family_savings(orders: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute real savings from completed/charged and paid orders (shop_price vs final charged amount)."""
    now = datetime.now(timezone.utc)
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc)
    total_savings = 0.0
    monthly_savings = 0.0
    completed_orders = 0
    by_product: dict[str, dict[str, Any]] = {}

    for o in orders:
        status = str(o.get("status", "")).lower()
        pay_status = str(o.get("payment_status", "")).lower()
        paid_total = float(o.get("charged_amount") or 0.0)
        if status not in ("completed", "charged"):
            continue
        if pay_status not in ("captured", "charged", "released"):
            continue
        if paid_total <= 0:
            continue

        completed_orders += 1
        shop_unit = float(o.get("shop_price_snapshot") or o.get("shop_price") or o.get("limit_price") or 0.0)
        shop_total = shop_unit * float(o["qty"])
        saved = max(0.0, round(shop_total - paid_total, 2))
        total_savings = round(total_savings + saved, 2)

        ts = o.get("delivered_at") or o.get("created_at")
        is_this_month = False
        if isinstance(ts, (int, float)):
            is_this_month = datetime.fromtimestamp(ts, tz=timezone.utc) >= month_start
        elif isinstance(ts, datetime):
            c_aware = ts if ts.tzinfo else ts.replace(tzinfo=timezone.utc)
            is_this_month = c_aware >= month_start
        if is_this_month:
            monthly_savings = round(monthly_savings + saved, 2)

        key = f"{o['product']} ({o['brand']})"
        if key not in by_product:
            by_product[key] = {"product": o["product"], "brand": o["brand"], "orders": 0, "saved": 0.0, "shop_total": 0.0, "paid_total": 0.0}
        by_product[key]["orders"] += 1
        by_product[key]["saved"] = round(by_product[key]["saved"] + saved, 2)
        by_product[key]["shop_total"] = round(by_product[key]["shop_total"] + shop_total, 2)
        by_product[key]["paid_total"] = round(by_product[key]["paid_total"] + paid_total, 2)

    return {
        "total_savings": total_savings,
        "monthly_savings": monthly_savings,
        "completed_orders": completed_orders,
        "by_product": list(by_product.values()),
    }


def get_villager_dashboard(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    uid = user["_id"]
    family = find_user_family(d, uid)
    state = compute_dashboard_state(user, family)

    household = None
    if family and family.get("household_id") is not None:
        household = d.households.find_one({"_id": family["household_id"]})
    elif user.get("household_id") is not None:
        household = d.households.find_one({"_id": user["household_id"]})

    village = None
    vid = user.get("village_id") or (household.get("village_id") if household else None)
    if vid is not None:
        village = d.villages.find_one({"_id": vid})

    village_name = village.get("name") if village else user.get("village_name")
    pools = list_villager_pools(d, village_name)
    orders = list_family_orders(d, user, family) if state == "FAMILY_VERIFIED" else []
    savings = compute_family_savings(orders)

    notifications = [_serialize(n) for n in d.notifications.find({"user_id": uid}).sort("created_at", -1).limit(20)]

    pending_requests = []
    if family and family.get("primary_contact_user_id") == uid:
        pending_requests = [_serialize(r) for r in d.family_join_requests.find({"family_id": family["_id"], "status": "PENDING"})]

    return {
        "dashboard_state": state,
        "user": sanitize_user(user),
        "village": _serialize(village),
        "household": _serialize_public_household(household),
        "family": _serialize(family),
        "pending_member_requests": pending_requests,
        "pools": pools,
        "orders": orders,
        "savings": savings,
        "notifications": notifications,
    }
