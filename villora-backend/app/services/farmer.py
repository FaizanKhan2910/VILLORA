"""Farmer categorisation, produce listings, direct marketplace, and direct farmer-to-buyer orders."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from .. import auth, ledger
from ..models import SupplierPriceTier, SupplierProductDoc, paise_to_rupees, rupees_to_paise
from . import catalog as catalog_svc
from . import supplier as supplier_svc
from . import wallet as wallet_svc
from .onboarding import _serialize

FARMER_PRODUCT_CATEGORIES: list[str] = [
    "Vegetables",
    "Fruits",
    "Grains and Cereals",
    "Pulses and Legumes",
    "Spices",
    "Oilseeds",
    "Dairy and Farm Produce",
    "Other Agricultural Produce",
]

FARMER_UNITS: list[str] = [
    "kg",
    "quintal",
    "ton",
    "gram",
    "dozen",
    "bunch",
    "crate",
    "piece",
    "litre",
]

DIRECT_ORDER_STATUSES = {
    "PENDING",
    "CONFIRMED",
    "PREPARING",
    "READY_FOR_PICKUP",
    "DISPATCHED",
    "COMPLETED",
    "REJECTED",
    "CANCELLED",
}


def require_farmer_supplier(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    """Return the supplier document iff the authenticated supplier is categorised as FARMER."""
    sup = supplier_svc.get_supplier_for_user(d, user, required=True)
    if not supplier_svc.is_farmer_supplier(sup):
        raise HTTPException(
            403,
            "Farmer dashboard access requires an active supplier account categorised as FARMER.",
        )
    assert sup is not None
    return sup


def _serialize_produce(doc: dict[str, Any], sup: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    out = _serialize(doc) or {}
    tiers = out.get("pricing_tiers") or []
    price = out.get("selling_price")
    if price is None and tiers:
        price = tiers[0].get("price_per_unit")
    out["selling_price"] = float(price or 0)
    avail_stock = float(out.get("available_stock", 0))
    is_active = bool(out.get("is_active", True))
    avail_status = out.get("availability_status")
    if not avail_status:
        if not is_active:
            avail_status = "PAUSED"
        elif avail_stock <= 0 or out.get("out_of_stock"):
            avail_status = "UNAVAILABLE"
        else:
            avail_status = "AVAILABLE"
    out["availability_status"] = avail_status
    if sup is not None:
        out["farmer_name"] = sup.get("owner_name") or sup.get("name") or sup.get("business_name")
        out["farm_name"] = sup.get("business_name") or sup.get("name")
        out["farmer_village"] = out.get("farm_location") or sup.get("village_or_town") or sup.get("district") or ""
        out["farmer_district"] = sup.get("district") or ""
        out["farmer_verification_status"] = sup.get("verification_status", "PENDING")
        out["farmer_is_verified"] = bool(
            sup.get("is_verified") or sup.get("verification_status") == "VERIFIED"
        )
    return out


def get_farmer_dashboard_overview(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    sid = sup["_id"]

    listings = list(d.supplier_products.find({"supplier_id": sid, "listing_type": "FARMER_PRODUCE"}))
    total_listings = len(listings)
    active_listings = sum(
        1
        for p in listings
        if p.get("is_active", True)
        and not p.get("out_of_stock", False)
        and p.get("availability_status", "AVAILABLE") == "AVAILABLE"
        and float(p.get("available_stock", 0)) > 0
    )
    available_quantity = round(
        sum(float(p.get("available_stock", 0)) for p in listings if p.get("is_active", True)),
        2,
    )

    orders = list(d.farmer_orders.find({"farmer_supplier_id": sid}).sort("created_at", -1))
    total_orders = len(orders)
    pending_orders = sum(1 for o in orders if o.get("status") == "PENDING")
    confirmed_orders = sum(
        1 for o in orders if o.get("status") in ("CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "DISPATCHED")
    )
    completed_orders_list = [o for o in orders if o.get("status") == "COMPLETED"]
    completed_orders = len(completed_orders_list)
    sold_quantity = round(sum(float(o.get("qty", 0)) for o in completed_orders_list), 2)

    # Revenue computed strictly from completed orders with captured payment records
    revenue_paise = sum(
        int(o.get("total_paise", rupees_to_paise(o.get("total_amount", 0))))
        for o in completed_orders_list
        if o.get("payment_status") == "CAPTURED"
    )

    return {
        "farmer": _serialize(sup),
        "metrics": {
            "total_listings": total_listings,
            "active_listings": active_listings,
            "available_quantity": available_quantity,
            "total_orders": total_orders,
            "pending_orders": pending_orders,
            "confirmed_orders": confirmed_orders,
            "completed_orders": completed_orders,
            "sold_quantity": sold_quantity,
            "revenue": paise_to_rupees(revenue_paise),
        },
    }


def list_farmer_produce(
    d: Database,
    user: dict[str, Any],
    *,
    q: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    query: dict[str, Any] = {"supplier_id": sup["_id"], "listing_type": "FARMER_PRODUCE"}
    if category and category.lower() != "all":
        query["category"] = category
    rows = list(d.supplier_products.find(query).sort("_id", -1))

    items: list[dict[str, Any]] = []
    for r in rows:
        item = _serialize_produce(r, sup)
        if status and status.upper() != "ALL" and item["availability_status"] != status.upper():
            continue
        if q and q.strip():
            needle = q.strip().lower()
            hay = f"{item.get('name', '')} {item.get('category', '')} {item.get('description', '')}".lower()
            if needle not in hay:
                continue
        items.append(item)
    return {"items": items, "total": len(items)}


def create_farmer_produce(d: Database, user: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    if sup.get("verification_status") == "SUSPENDED" or not sup.get("is_active", True):
        raise HTTPException(403, "Suspended or inactive farmer accounts cannot create listings")

    unit = supplier_svc._normalize_unit(payload["unit"])
    selling_price = float(payload["selling_price"])
    if selling_price <= 0:
        raise HTTPException(422, "Selling price must be greater than 0")
    stock = float(payload.get("available_stock", 0))
    if stock < 0:
        raise HTTPException(422, "Available quantity cannot be negative")

    category = (payload.get("category") or "Other Agricultural Produce").strip()
    if category not in FARMER_PRODUCT_CATEGORIES:
        raise HTTPException(422, f"Unsupported agricultural category '{category}'")

    avail_status = (payload.get("availability_status") or ("AVAILABLE" if stock > 0 else "UNAVAILABLE")).upper()
    if avail_status not in ("AVAILABLE", "PAUSED", "UNAVAILABLE"):
        raise HTTPException(422, "Invalid availability_status")
    is_active = avail_status != "PAUSED"
    out_of_stock = stock <= 0 or avail_status == "UNAVAILABLE"

    sp_id = supplier_svc._next_int_id(d, "supplier_products")
    clusters = sup.get("serviceable_clusters") or [1]
    model = SupplierProductDoc(
        _id=sp_id,
        supplier_id=sup["_id"],
        user_id=user["_id"],
        product_id=None,
        name=payload["name"].strip(),
        name_kn=payload.get("name_kn"),
        category=category,
        brand="Farm Direct",
        unit=unit,
        description=payload.get("description"),
        images=payload.get("images") or [],
        available_stock=stock,
        reserved_stock=0.0,
        min_order_qty=float(payload.get("min_order_qty", 1.0)),
        max_supply_qty=max(stock, float(payload.get("max_supply_qty", max(10000.0, stock)))),
        delivery_available=bool(payload.get("delivery_available", True)),
        delivery_fee=float(payload.get("delivery_fee", 0.0)),
        serviceable_clusters=clusters,
        serviceable_villages=sup.get("available_delivery_locations") or [],
        pricing_tiers=[SupplierPriceTier(min_qty=1, price_per_unit=selling_price)],
        is_active=is_active,
        out_of_stock=out_of_stock,
        listing_type="FARMER_PRODUCE",
        selling_price=selling_price,
        harvest_date=payload.get("harvest_date"),
        expected_availability_date=payload.get("expected_availability_date"),
        availability_status=avail_status,
        farm_location=(payload.get("farm_location") or sup.get("village_or_town") or "").strip() or None,
    )
    doc = model.to_mongo()
    d.supplier_products.insert_one(doc)
    ledger.append(
        d,
        "farmer_produce_created",
        {"farmer_supplier_id": str(sup["_id"]), "produce_id": str(sp_id), "name": model.name, "unit": unit, "price": selling_price},
    )
    return _serialize_produce(doc, sup)


def update_farmer_produce(d: Database, user: dict[str, Any], produce_id_raw: str, updates: dict[str, Any]) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    sp_id = auth.parse_entity_id(produce_id_raw)
    existing = d.supplier_products.find_one({"_id": sp_id, "supplier_id": sup["_id"], "listing_type": "FARMER_PRODUCE"})
    if not existing:
        raise HTTPException(404, "Produce listing not found")

    patch: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
    for field in ("name", "name_kn", "description", "images", "harvest_date", "expected_availability_date", "farm_location", "delivery_available", "delivery_fee"):
        if field in updates and updates[field] is not None:
            patch[field] = updates[field]

    if "category" in updates and updates["category"] is not None:
        cat = updates["category"].strip()
        if cat not in FARMER_PRODUCT_CATEGORIES:
            raise HTTPException(422, f"Unsupported agricultural category '{cat}'")
        patch["category"] = cat

    if "unit" in updates and updates["unit"] is not None:
        patch["unit"] = supplier_svc._normalize_unit(updates["unit"])

    if "selling_price" in updates and updates["selling_price"] is not None:
        price = float(updates["selling_price"])
        if price <= 0:
            raise HTTPException(422, "Selling price must be greater than 0")
        patch["selling_price"] = price
        patch["pricing_tiers"] = [SupplierPriceTier(min_qty=1, price_per_unit=price).model_dump()]

    new_stock = float(existing.get("available_stock", 0))
    if "available_stock" in updates and updates["available_stock"] is not None:
        new_stock = float(updates["available_stock"])
        if new_stock < 0:
            raise HTTPException(422, "Available quantity cannot be negative")
        patch["available_stock"] = new_stock
        if new_stock > float(existing.get("max_supply_qty", 10000.0)):
            patch["max_supply_qty"] = new_stock

    if "availability_status" in updates and updates["availability_status"] is not None:
        st = updates["availability_status"].strip().upper()
        if st not in ("AVAILABLE", "PAUSED", "UNAVAILABLE"):
            raise HTTPException(422, "Invalid availability_status")
        patch["availability_status"] = st
        patch["is_active"] = st != "PAUSED"
        patch["out_of_stock"] = st == "UNAVAILABLE" or new_stock <= 0
    elif "available_stock" in updates:
        if new_stock <= 0:
            patch["out_of_stock"] = True
            if existing.get("availability_status") == "AVAILABLE":
                patch["availability_status"] = "UNAVAILABLE"
        else:
            patch["out_of_stock"] = False
            if existing.get("availability_status") == "UNAVAILABLE":
                patch["availability_status"] = "AVAILABLE"

    d.supplier_products.update_one({"_id": sp_id}, {"$set": patch})
    updated = d.supplier_products.find_one({"_id": sp_id})
    assert updated is not None
    return _serialize_produce(updated, sup)


def delete_farmer_produce(d: Database, user: dict[str, Any], produce_id_raw: str) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    sp_id = auth.parse_entity_id(produce_id_raw)
    existing = d.supplier_products.find_one({"_id": sp_id, "supplier_id": sup["_id"], "listing_type": "FARMER_PRODUCE"})
    if not existing:
        raise HTTPException(404, "Produce listing not found")
    active_orders = d.farmer_orders.count_documents({
        "produce_id": sp_id,
        "status": {"$in": ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "DISPATCHED"]},
    })
    if active_orders > 0:
        raise HTTPException(409, "Cannot delete produce with active orders. Pause the listing instead.")
    d.supplier_products.delete_one({"_id": sp_id})
    return {"ok": True, "deleted": True}


def list_farmer_marketplace_produce(
    d: Database,
    *,
    q: Optional[str] = None,
    category: Optional[str] = None,
    location: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    availability: Optional[str] = None,
) -> dict[str, Any]:
    """Return active produce listings belonging exclusively to categorised FARMER suppliers."""
    farmers = list(
        d.suppliers.find({
            "is_active": True,
            "verification_status": {"$nin": ["REJECTED", "SUSPENDED"]},
            "$or": [
                {"is_categorised": True, "supplier_category": "FARMER"},
                {"isCategorised": True, "category": "FARMER"},
            ],
        })
    )
    farmer_map = {f["_id"]: f for f in farmers if supplier_svc.is_farmer_supplier(f)}
    if not farmer_map:
        return {"items": [], "total": 0, "categories": FARMER_PRODUCT_CATEGORIES}

    query: dict[str, Any] = {
        "supplier_id": {"$in": list(farmer_map.keys())},
        "listing_type": "FARMER_PRODUCE",
        "is_active": True,
    }
    if category and category.lower() != "all":
        query["category"] = category

    rows = list(d.supplier_products.find(query).sort("_id", -1))
    items: list[dict[str, Any]] = []
    for r in rows:
        sup = farmer_map.get(r["supplier_id"])
        if not sup:
            continue
        item = _serialize_produce(r, sup)
        if availability and availability.upper() == "AVAILABLE":
            if item["availability_status"] != "AVAILABLE" or float(item.get("available_stock", 0)) <= 0:
                continue
        elif availability and availability.upper() != "ALL":
            if item["availability_status"] != availability.upper():
                continue
        else:
            # By default in marketplace, hide PAUSED listings
            if item["availability_status"] == "PAUSED":
                continue

        if q and q.strip():
            needle = q.strip().lower()
            hay = f"{item.get('name', '')} {item.get('category', '')} {item.get('farmer_name', '')} {item.get('farmer_village', '')}".lower()
            if needle not in hay:
                continue
        if location and location.strip():
            loc_needle = location.strip().lower()
            loc_hay = f"{item.get('farmer_village', '')} {item.get('farmer_district', '')}".lower()
            if loc_needle not in loc_hay:
                continue
        price = float(item.get("selling_price", 0))
        if min_price is not None and price < min_price:
            continue
        if max_price is not None and price > max_price:
            continue
        items.append(item)

    return {"items": items, "total": len(items), "categories": FARMER_PRODUCT_CATEGORIES}


def get_farmer_marketplace_produce_detail(d: Database, produce_id_raw: str) -> dict[str, Any]:
    sp_id = auth.parse_entity_id(produce_id_raw)
    sp = d.supplier_products.find_one({"_id": sp_id, "listing_type": "FARMER_PRODUCE"})
    if not sp:
        raise HTTPException(404, "Farm produce listing not found")
    sup = d.suppliers.find_one({"_id": sp["supplier_id"]})
    if not sup or not supplier_svc.is_farmer_supplier(sup) or not sup.get("is_active", True):
        raise HTTPException(404, "Farmer listing is unavailable")
    if sup.get("verification_status") in ("REJECTED", "SUSPENDED"):
        raise HTTPException(404, "Farmer listing is unavailable")
    return {"item": _serialize_produce(sp, sup)}


def place_direct_farmer_order(
    d: Database,
    *,
    user: dict[str, Any],
    produce_id_raw: str,
    qty: float,
    fulfilment_mode: str = "PICKUP",
    delivery_address: Optional[str] = None,
    notes: Optional[str] = None,
    idempotency_key: Optional[str] = None,
) -> dict[str, Any]:
    if qty <= 0:
        raise HTTPException(422, "Quantity must be greater than 0")

    ctx = catalog_svc.resolve_user_cluster_context(d, user)
    fam = ctx["family"]
    if ctx["dashboard_state"] != "FAMILY_VERIFIED" or not fam:
        raise HTTPException(
            403,
            f"Your family must be verified before placing direct farmer orders (current state: {ctx['dashboard_state']})",
        )
    household_id = fam["household_id"]

    if idempotency_key:
        existing_order = d.farmer_orders.find_one(
            {"idempotency_key": idempotency_key, "buyer_user_id": user["_id"]}
        )
        if existing_order:
            return {"ok": True, "idempotent_replay": True, "order": _serialize(existing_order)}

    sp_id = auth.parse_entity_id(produce_id_raw)
    sp = d.supplier_products.find_one({"_id": sp_id, "listing_type": "FARMER_PRODUCE"})
    if not sp:
        raise HTTPException(404, "Farm produce listing not found")

    sup = d.suppliers.find_one({"_id": sp["supplier_id"]})
    if not sup or not supplier_svc.is_farmer_supplier(sup) or not sup.get("is_active", True):
        raise HTTPException(404, "Farmer account is not active")
    if sup.get("verification_status") in ("REJECTED", "SUSPENDED"):
        raise HTTPException(403, "This farmer account is currently not eligible for orders")
    if sup.get("user_id") == user["_id"]:
        raise HTTPException(400, "Farmers cannot place buyer orders on their own produce")

    if not sp.get("is_active", True) or sp.get("availability_status") in ("PAUSED", "UNAVAILABLE"):
        raise HTTPException(409, "This produce listing is currently paused or unavailable")

    unit_price = float(sp.get("selling_price") or (sp.get("pricing_tiers") or [{}])[0].get("price_per_unit") or 0)
    if unit_price <= 0:
        raise HTTPException(409, "Produce price is not configured")

    total_amount = round(qty * unit_price, 2)
    total_paise = rupees_to_paise(total_amount)
    if total_paise <= 0:
        raise HTTPException(422, "Order total must be greater than ₹0")

    now = datetime.now(timezone.utc)
    # Atomic stock reservation prevents concurrent overselling and negative stock
    updated_sp = d.supplier_products.find_one_and_update(
        {
            "_id": sp_id,
            "listing_type": "FARMER_PRODUCE",
            "is_active": True,
            "available_stock": {"$gte": qty},
        },
        {
            "$inc": {"available_stock": -qty, "reserved_stock": qty},
            "$set": {"updated_at": now},
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated_sp:
        raise HTTPException(409, "Insufficient produce stock available for the requested quantity")

    if float(updated_sp.get("available_stock", 0)) <= 0:
        d.supplier_products.update_one(
            {"_id": sp_id, "available_stock": {"$lte": 0}},
            {"$set": {"out_of_stock": True, "availability_status": "UNAVAILABLE"}},
        )

    order_id = supplier_svc._next_int_id(d, "farmer_orders")
    order_number = f"FO-{order_id:05d}"

    try:
        wallet_svc.reserve_for_order(
            d,
            household_id=household_id,
            user_id=user["_id"],
            order_id=order_id,
            pool_id=None,
            amount_paise=total_paise,
            idempotency_key=f"farmer-order-res:{order_id}:{uuid.uuid4().hex[:8]}",
            description=f"Direct farmer order {order_number}: {sp['name']} ({qty} {sp['unit']})",
        )
    except Exception:
        # Roll back stock reservation if wallet reservation fails
        d.supplier_products.update_one(
            {"_id": sp_id},
            {
                "$inc": {"available_stock": qty, "reserved_stock": -qty},
                "$set": {"out_of_stock": False, "availability_status": "AVAILABLE", "updated_at": datetime.now(timezone.utc)},
            },
        )
        raise

    mode = fulfilment_mode.strip().upper()
    if mode not in ("PICKUP", "DELIVERY"):
        mode = "PICKUP"

    order_doc: dict[str, Any] = {
        "_id": order_id,
        "order_type": "DIRECT_FARMER",
        "order_number": order_number,
        "produce_id": sp_id,
        "produce_name": sp["name"],
        "category": sp.get("category"),
        "unit": sp["unit"],
        "qty": qty,
        "unit_price": unit_price,
        "total_amount": total_amount,
        "total_paise": total_paise,
        "farmer_supplier_id": sup["_id"],
        "farmer_user_id": sup.get("user_id"),
        "farmer_name": sup.get("owner_name") or sup.get("name") or sup.get("business_name"),
        "farmer_village": sp.get("farm_location") or sup.get("village_or_town") or "",
        "buyer_user_id": user["_id"],
        "buyer_name": user.get("name") or fam.get("family_name"),
        "buyer_household_id": household_id,
        "buyer_family_id": fam["_id"],
        "buyer_village": ctx.get("village_name") or "",
        "fulfilment_mode": mode,
        "delivery_address": delivery_address.strip() if delivery_address else None,
        "notes": notes.strip() if notes else None,
        "status": "PENDING",
        "payment_status": "RESERVED",
        "created_at": now,
        "updated_at": now,
    }
    if idempotency_key:
        order_doc["idempotency_key"] = idempotency_key

    try:
        d.farmer_orders.insert_one(order_doc)
    except DuplicateKeyError:
        # Concurrent duplicate request with same idempotency_key: roll back stock & release wallet
        d.supplier_products.update_one(
            {"_id": sp_id},
            {"$inc": {"available_stock": qty, "reserved_stock": -qty}, "$set": {"out_of_stock": False, "availability_status": "AVAILABLE"}},
        )
        wallet_svc.release_reservation_for_order(
            d,
            household_id=household_id,
            user_id=user["_id"],
            order_id=order_id,
            pool_id=None,
            release_paise=total_paise,
            idempotency_key=f"farmer-order-dup-rel:{order_id}",
            description=f"Duplicate request release for {order_number}",
        )
        existing_order = d.farmer_orders.find_one({"idempotency_key": idempotency_key, "buyer_user_id": user["_id"]})
        if existing_order:
            return {"ok": True, "idempotent_replay": True, "order": _serialize(existing_order)}
        raise HTTPException(409, "Duplicate order request")

    ledger.append(
        d,
        "farmer_order_placed",
        {
            "order_id": str(order_id),
            "order_number": order_number,
            "farmer_supplier_id": str(sup["_id"]),
            "buyer_user_id": str(user["_id"]),
            "produce_id": str(sp_id),
            "qty": qty,
            "total_amount": total_amount,
        },
    )
    return {"ok": True, "idempotent_replay": False, "order": _serialize(order_doc)}


def list_farmer_orders(
    d: Database,
    user: dict[str, Any],
    *,
    status: Optional[str] = None,
) -> list[dict[str, Any]]:
    sup = require_farmer_supplier(d, user)
    query: dict[str, Any] = {"farmer_supplier_id": sup["_id"]}
    if status and status.upper() != "ALL":
        query["status"] = status.upper()
    rows = list(d.farmer_orders.find(query).sort("created_at", -1))
    return [_serialize(r) for r in rows]  # type: ignore[misc]


def list_buyer_farmer_orders(d: Database, user: dict[str, Any]) -> list[dict[str, Any]]:
    rows = list(d.farmer_orders.find({"buyer_user_id": user["_id"]}).sort("created_at", -1))
    return [_serialize(r) for r in rows]  # type: ignore[misc]


def _get_owned_farmer_order(d: Database, sup: dict[str, Any], order_id_raw: str) -> dict[str, Any]:
    oid = auth.parse_entity_id(order_id_raw)
    order = d.farmer_orders.find_one({"_id": oid})
    if not order:
        raise HTTPException(404, "Direct farmer order not found")
    if order.get("farmer_supplier_id") != sup["_id"]:
        raise HTTPException(403, "You do not have permission to manage another farmer's order")
    return order


def accept_farmer_order(d: Database, user: dict[str, Any], order_id_raw: str) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    order = _get_owned_farmer_order(d, sup, order_id_raw)
    if order.get("status") != "PENDING":
        raise HTTPException(409, f"Order cannot be accepted from status {order.get('status')}")
    now = datetime.now(timezone.utc)
    d.farmer_orders.update_one(
        {"_id": order["_id"], "status": "PENDING"},
        {"$set": {"status": "CONFIRMED", "confirmed_at": now, "updated_at": now}},
    )
    ledger.append(d, "farmer_order_accepted", {"order_id": str(order["_id"]), "farmer_supplier_id": str(sup["_id"])})
    return {"ok": True, "order": _serialize(d.farmer_orders.find_one({"_id": order["_id"]}))}


def reject_farmer_order(d: Database, user: dict[str, Any], order_id_raw: str, reason: str) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    order = _get_owned_farmer_order(d, sup, order_id_raw)
    if order.get("status") != "PENDING":
        raise HTTPException(409, f"Order cannot be rejected from status {order.get('status')}")

    now = datetime.now(timezone.utc)
    qty = float(order["qty"])
    total_paise = int(order["total_paise"])

    wallet_svc.release_reservation_for_order(
        d,
        household_id=order["buyer_household_id"],
        user_id=order["buyer_user_id"],
        order_id=order["_id"],
        pool_id=None,
        release_paise=total_paise,
        idempotency_key=f"farmer-order-rej:{order['_id']}",
        description=f"Refunded direct farmer order {order.get('order_number')} (rejected by farmer)",
    )
    d.supplier_products.update_one(
        {"_id": order["produce_id"]},
        {
            "$inc": {"available_stock": qty, "reserved_stock": -qty},
            "$set": {"out_of_stock": False, "availability_status": "AVAILABLE", "updated_at": now},
        },
    )
    d.farmer_orders.update_one(
        {"_id": order["_id"]},
        {
            "$set": {
                "status": "REJECTED",
                "payment_status": "REFUNDED",
                "rejection_reason": reason.strip(),
                "rejected_at": now,
                "updated_at": now,
            }
        },
    )
    ledger.append(d, "farmer_order_rejected", {"order_id": str(order["_id"]), "farmer_supplier_id": str(sup["_id"]), "reason": reason.strip()})
    return {"ok": True, "order": _serialize(d.farmer_orders.find_one({"_id": order["_id"]}))}


def update_farmer_order_status(d: Database, user: dict[str, Any], order_id_raw: str, next_status: str) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    order = _get_owned_farmer_order(d, sup, order_id_raw)
    target = next_status.strip().upper()
    cur = str(order.get("status", "")).upper()

    allowed_transitions = {
        "CONFIRMED": {"PREPARING", "READY_FOR_PICKUP", "DISPATCHED", "COMPLETED"},
        "PREPARING": {"READY_FOR_PICKUP", "DISPATCHED", "COMPLETED"},
        "READY_FOR_PICKUP": {"COMPLETED"},
        "DISPATCHED": {"COMPLETED"},
    }
    if target not in allowed_transitions.get(cur, set()):
        raise HTTPException(409, f"Cannot transition order from {cur} to {target}")

    now = datetime.now(timezone.utc)
    updates: dict[str, Any] = {"status": target, "updated_at": now}

    if target == "COMPLETED":
        total_paise = int(order["total_paise"])
        qty = float(order["qty"])
        wallet_svc.capture_and_release_for_order(
            d,
            household_id=order["buyer_household_id"],
            user_id=order["buyer_user_id"],
            order_id=order["_id"],
            pool_id=None,
            reserved_paise=total_paise,
            capture_paise=total_paise,
            idempotency_prefix=f"farmer-order-cap:{order['_id']}",
            description=f"Completed direct farmer order {order.get('order_number')}",
        )
        d.supplier_products.update_one(
            {"_id": order["produce_id"], "reserved_stock": {"$gte": qty}},
            {"$inc": {"reserved_stock": -qty}, "$set": {"updated_at": now}},
        )
        d.suppliers.update_one(
            {"_id": sup["_id"]},
            {"$inc": {"completed_orders": 1}, "$set": {"updated_at": now}},
        )
        updates["payment_status"] = "CAPTURED"
        updates["completed_at"] = now
        ledger.append(
            d,
            "farmer_order_completed",
            {
                "order_id": str(order["_id"]),
                "order_number": order.get("order_number"),
                "farmer_supplier_id": str(sup["_id"]),
                "amount": order.get("total_amount"),
            },
        )

    d.farmer_orders.update_one({"_id": order["_id"]}, {"$set": updates})
    return {"ok": True, "order": _serialize(d.farmer_orders.find_one({"_id": order["_id"]}))}


def cancel_buyer_farmer_order(d: Database, user: dict[str, Any], order_id_raw: str) -> dict[str, Any]:
    oid = auth.parse_entity_id(order_id_raw)
    order = d.farmer_orders.find_one({"_id": oid})
    if not order:
        raise HTTPException(404, "Order not found")
    if order.get("buyer_user_id") != user["_id"]:
        raise HTTPException(403, "You cannot cancel another buyer's order")
    if order.get("status") != "PENDING":
        raise HTTPException(409, f"Order cannot be cancelled from status {order.get('status')}")

    now = datetime.now(timezone.utc)
    qty = float(order["qty"])
    total_paise = int(order["total_paise"])
    wallet_svc.release_reservation_for_order(
        d,
        household_id=order["buyer_household_id"],
        user_id=order["buyer_user_id"],
        order_id=order["_id"],
        pool_id=None,
        release_paise=total_paise,
        idempotency_key=f"farmer-order-cancel:{order['_id']}",
        description=f"Cancelled direct farmer order {order.get('order_number')}",
    )
    d.supplier_products.update_one(
        {"_id": order["produce_id"]},
        {
            "$inc": {"available_stock": qty, "reserved_stock": -qty},
            "$set": {"out_of_stock": False, "availability_status": "AVAILABLE", "updated_at": now},
        },
    )
    d.farmer_orders.update_one(
        {"_id": order["_id"]},
        {"$set": {"status": "CANCELLED", "payment_status": "REFUNDED", "cancelled_at": now, "updated_at": now}},
    )
    return {"ok": True, "order": _serialize(d.farmer_orders.find_one({"_id": order["_id"]}))}


def get_farmer_earnings(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    sup = require_farmer_supplier(d, user)
    sid = sup["_id"]
    completed = list(
        d.farmer_orders.find(
            {"farmer_supplier_id": sid, "status": "COMPLETED", "payment_status": "CAPTURED"}
        ).sort("completed_at", -1)
    )
    total_revenue_paise = sum(int(o.get("total_paise", rupees_to_paise(o.get("total_amount", 0)))) for o in completed)
    pending_escrow_orders = list(
        d.farmer_orders.find(
            {"farmer_supplier_id": sid, "status": {"$in": ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "DISPATCHED"]}, "payment_status": "RESERVED"}
        )
    )
    pending_paise = sum(int(o.get("total_paise", rupees_to_paise(o.get("total_amount", 0)))) for o in pending_escrow_orders)
    return {
        "summary": {
            "completed_revenue": paise_to_rupees(total_revenue_paise),
            "pending_order_value": paise_to_rupees(pending_paise),
            "completed_orders_count": len(completed),
        },
        "completed_orders": [_serialize(o) for o in completed],
    }
