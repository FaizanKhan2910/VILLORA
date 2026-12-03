"""Supplier dashboard analytics, incoming orders, active deliveries, settlements, and order history."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from bson import ObjectId
from pymongo.database import Database

from .onboarding import _serialize
from .supplier import get_supplier_for_user


def get_supplier_dashboard_overview(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    sup = get_supplier_for_user(d, user, required=True)
    assert sup is not None
    sid = sup["_id"]

    products = list(d.supplier_products.find({"supplier_id": sid}))
    total_products = len(products)
    active_products = sum(1 for p in products if p.get("is_active", True) and not p.get("out_of_stock", False))

    assignments = list(d.supplier_assignments.find({"supplier_id": sid}).sort("created_at", -1))
    pending_requests = sum(1 for a in assignments if a.get("status") == "PENDING_ACCEPTANCE")
    active_deliveries = sum(1 for a in assignments if a.get("status") in ("ACCEPTED", "IN_DELIVERY"))
    completed_orders = sum(1 for a in assignments if a.get("status") == "COMPLETED")

    total_earnings = round(sum(float(a.get("released_amount", 0.0)) for a in assignments), 2)
    pending_settlements = round(sum(float(a.get("pending_amount", 0.0)) for a in assignments if a.get("status") in ("IN_DELIVERY", "COMPLETED")), 2)

    return {
        "supplier": _serialize(sup),
        "metrics": {
            "total_products": total_products,
            "active_products": active_products,
            "pending_fulfilment_requests": pending_requests,
            "active_deliveries": active_deliveries,
            "completed_orders": completed_orders,
            "total_earnings": total_earnings,
            "pending_settlements": pending_settlements,
            "rating": float(sup.get("rating", 4.5)),
            "reliability_score": float(sup.get("reliability_score", 100.0)),
        },
    }


def list_supplier_orders(
    d: Database,
    user: dict[str, Any],
    *,
    status: Optional[str] = None,
    product: Optional[str] = None,
    village: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
) -> list[dict[str, Any]]:
    sup = get_supplier_for_user(d, user, required=True)
    assert sup is not None
    query: dict[str, Any] = {"supplier_id": sup["_id"]}
    if status and status.upper() != "ALL":
        query["status"] = status.upper()

    rows = list(d.supplier_assignments.find(query).sort("created_at", -1))

    # Optionally include failed pools in history if requested
    out: list[dict[str, Any]] = []
    for a in rows:
        if product and product.strip().lower() not in f"{a.get('product_name', '')} {a.get('brand', '')}".lower():
            continue
        if village and village.strip().lower() not in str(a.get("village", "")).lower():
            continue
        created = a.get("created_at")
        if isinstance(created, datetime):
            iso_date = created.date().isoformat()
            if date_from and iso_date < date_from:
                continue
            if date_to and iso_date > date_to:
                continue

        sp = d.supplier_products.find_one({"_id": a.get("supplier_product_id")}, {"available_stock": 1})
        item = _serialize(a)
        assert item is not None
        item["current_available_stock"] = float(sp.get("available_stock", 0)) if sp else 0.0
        item["can_accept"] = (
            a.get("status") == "PENDING_ACCEPTANCE"
            and (sp is not None and float(sp.get("available_stock", 0)) >= float(a["total_qty"]))
        )
        out.append(item)
    return out


def list_supplier_active_deliveries(d: Database, user: dict[str, Any]) -> list[dict[str, Any]]:
    sup = get_supplier_for_user(d, user, required=True)
    assert sup is not None
    sid = sup["_id"]

    assignments = list(d.supplier_assignments.find(
        {"supplier_id": sid, "status": {"$in": ["ACCEPTED", "IN_DELIVERY", "COMPLETED"]}},
    ).sort("created_at", -1))

    out: list[dict[str, Any]] = []
    for a in assignments:
        pid = a["pool_id"]
        delivs = list(d.deliveries.find({"pool_id": pid, "supplier_id": sid}).sort("_id", 1))
        if not delivs:
            continue
        hh_ids = [dv.get("household_id") for dv in delivs if dv.get("household_id") is not None]
        fam_ids = [dv.get("family_id") for dv in delivs if dv.get("family_id") is not None]
        hhs = {h["_id"]: h for h in d.households.find({"_id": {"$in": hh_ids}})} if hh_ids else {}
        fams = {f["_id"]: f for f in d.families.find({"_id": {"$in": fam_ids}})} if fam_ids else {}

        items = []
        collected_qty = 0.0
        collected_count = 0
        for dv in delivs:
            is_done = dv.get("delivery_status") == "DELIVERED"
            q = float(dv.get("qty", 0))
            if is_done:
                collected_count += 1
                collected_qty += q
            fam = fams.get(dv.get("family_id")) or {}
            hh = hhs.get(dv.get("household_id")) or {}
            items.append({
                "delivery_id": str(dv["_id"]) if isinstance(dv["_id"], ObjectId) else dv["_id"],
                "order_line_id": str(dv["order_line_id"]),
                "household_name": fam.get("family_name") or hh.get("name") or f"Household #{dv.get('household_id')}",
                "qty": q,
                "unit": dv.get("unit") or a.get("unit"),
                "delivery_status": dv.get("delivery_status"),
                "otp_verified_at": dv.get("otp_verified_at"),
            })

        total_count = len(delivs)
        out.append({
            "assignment_id": str(a["_id"]) if isinstance(a["_id"], ObjectId) else a["_id"],
            "pool_id": str(pid) if isinstance(pid, ObjectId) else pid,
            "product_name": a.get("product_name"),
            "brand": a.get("brand"),
            "unit": a.get("unit"),
            "village": a.get("village"),
            "total_qty": a.get("total_qty"),
            "collected_qty": round(collected_qty, 2),
            "collected_count": collected_count,
            "total_households": total_count,
            "progress_pct": round((collected_count / total_count) * 100, 1) if total_count else 0.0,
            "settlement_status": a.get("settlement_status"),
            "households": items,
        })
    return out


def get_supplier_earnings_and_settlements(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    sup = get_supplier_for_user(d, user, required=True)
    assert sup is not None
    sid = sup["_id"]
    assignments = list(d.supplier_assignments.find(
        {"supplier_id": sid, "status": {"$in": ["IN_DELIVERY", "COMPLETED"]}},
    ).sort("created_at", -1))

    total_order_value = round(sum(float(a.get("total_amount", 0.0)) for a in assignments), 2)
    amount_released = round(sum(float(a.get("released_amount", 0.0)) for a in assignments), 2)
    pending_amount = round(sum(float(a.get("pending_amount", 0.0)) for a in assignments), 2)

    breakdown = []
    for a in assignments:
        breakdown.append({
            "assignment_id": str(a["_id"]) if isinstance(a["_id"], ObjectId) else a["_id"],
            "pool_id": str(a["pool_id"]) if isinstance(a["pool_id"], ObjectId) else a["pool_id"],
            "product_name": a.get("product_name"),
            "brand": a.get("brand"),
            "village": a.get("village"),
            "total_qty": a.get("total_qty"),
            "unit": a.get("unit"),
            "unit_price": a.get("unit_price"),
            "delivery_fee": a.get("delivery_fee", 0.0),
            "total_amount": a.get("total_amount", 0.0),
            "released_amount": a.get("released_amount", 0.0),
            "pending_amount": a.get("pending_amount", 0.0),
            "settlement_status": a.get("settlement_status", "PENDING"),
            "accepted_at": a.get("accepted_at"),
        })

    # Related ledger transactions for this supplier
    txs = []
    for entry in d.ledger.find({"payload.supplier_id": sid}).sort("seq", -1).limit(50):
        txs.append({
            "seq": entry["seq"],
            "etype": entry["etype"],
            "payload": entry["payload"],
            "ts": entry["ts"],
            "hash": entry["hash"],
        })

    return {
        "summary": {
            "total_order_value": total_order_value,
            "amount_released": amount_released,
            "pending_amount": pending_amount,
        },
        "orders": breakdown,
        "transactions": txs,
    }
