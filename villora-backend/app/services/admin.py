"""Platform Administration oversight service (read-only analytics + authorized governance actions)."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException
from pymongo.database import Database

from .. import auth, ledger
from ..auction import unit_price
from . import dashboard as dashboard_svc
from . import supplier as supplier_svc
from .onboarding import _serialize


def _id_str(val: Any) -> Any:
    return str(val) if isinstance(val, ObjectId) else val


def _count(col: Any, query: Optional[dict[str, Any]] = None) -> int:
    q = query or {}
    if hasattr(col, "count_documents"):
        return int(col.count_documents(q))
    return len(list(col.find(q, {"_id": 1})))


def _as_utc(dt: Any) -> Optional[datetime]:
    if not isinstance(dt, datetime):
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def _iso(dt: Any) -> Optional[str]:
    if isinstance(dt, datetime):
        return _as_utc(dt).isoformat()  # type: ignore[union-attr]
    if isinstance(dt, (int, float)):
        return datetime.fromtimestamp(dt, tz=timezone.utc).isoformat()
    return None


def _otp_status_label(deliv: dict[str, Any], now: datetime) -> str:
    if deliv.get("delivery_status") == "DELIVERED" or deliv.get("otp_verified_at") is not None:
        return "VERIFIED"
    locked = _as_utc(deliv.get("otp_locked_until"))
    if locked and now < locked:
        return "LOCKED"
    exp = _as_utc(deliv.get("otp_expires_at"))
    if exp and now > exp:
        return "EXPIRED"
    if int(deliv.get("otp_attempts") or 0) > 0:
        return "FAILED_ATTEMPTS"
    return "PENDING"


def _complaint_window_status(
    assignment: dict[str, Any],
    delivs: list[dict[str, Any]],
    has_open_complaint: bool,
    now: datetime,
) -> tuple[str, Optional[str], Optional[str]]:
    sett_status = str(assignment.get("settlement_status", "PENDING")).upper()
    if sett_status == "RELEASED_100":
        return "SETTLED", _iso(assignment.get("final_released_at") or assignment.get("updated_at")), None
    if has_open_complaint:
        return "ON_HOLD_COMPLAINT", None, None
    if not delivs or any(x.get("delivery_status") != "DELIVERED" for x in delivs):
        return "AWAITING_DELIVERY", None, None
    delivered_times = [_as_utc(x.get("delivered_at")) for x in delivs if isinstance(x.get("delivered_at"), datetime)]
    completed_at = max([t for t in delivered_times if t is not None], default=None) or _as_utc(assignment.get("updated_at"))
    if completed_at is None:
        return "AWAITING_DELIVERY", None, None
    window_ends = completed_at + timedelta(hours=supplier_svc.SETTLEMENT_COMPLAINT_WINDOW_HOURS)
    if now < window_ends:
        return "WITHIN_COMPLAINT_WINDOW", completed_at.isoformat(), window_ends.isoformat()
    return "ELIGIBLE_FOR_SETTLEMENT", completed_at.isoformat(), window_ends.isoformat()


def get_overview(d: Database) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    users = list(d.users.find({}, {"role": 1, "village_id": 1, "name": 1, "village_name": 1, "created_at": 1}))
    families = list(d.families.find({}, {"verification_status": 1, "is_active": 1}))
    shg_groups = list(d.shg_groups.find({}, {"is_active": 1}))
    shg_members = list(d.shg_members.find({}, {"is_active": 1}))
    suppliers = list(d.suppliers.find({}, {"verification_status": 1, "is_active": 1}))
    sp_rows = list(d.supplier_products.find({}, {"is_active": 1}))
    pools = list(d.pools.find({}, {"state": 1, "village_id": 1, "village": 1, "brand": 1, "shop_price": 1, "product_id": 1, "created_at": 1}))
    orders = list(d.orders.find({}, {"status": 1, "pool_id": 1, "qty": 1, "hold": 1, "charged": 1, "shop_price_snapshot": 1, "limit_price": 1, "delivered_at": 1, "created_at": 1}))
    delivs = list(d.deliveries.find({}, {"delivery_status": 1, "complaint_status": 1}))
    assignments = list(d.supplier_assignments.find({}, {"settlement_status": 1}))
    complaints = list(d.complaints.find({}, {"status": 1}))
    households = list(d.households.find({}, {"village_id": 1, "village": 1}))
    villages = list(d.villages.find().sort("_id", 1))

    total_villagers = sum(1 for u in users if u.get("role") == "VILLAGER")
    verified_families = sum(1 for f in families if f.get("verification_status") == "VERIFIED" and f.get("is_active") is True)
    pending_families = sum(1 for f in families if f.get("verification_status") in ("PENDING", "NEEDS_CORRECTION") and f.get("is_active") is True)
    total_shgs = sum(1 for g in shg_groups if g.get("is_active") is not False)
    total_shg_members = sum(1 for m in shg_members if m.get("is_active") is True)

    total_suppliers = len(suppliers)
    active_suppliers = sum(1 for s in suppliers if s.get("verification_status") == "VERIFIED" and s.get("is_active") is not False)
    pending_suppliers = sum(1 for s in suppliers if s.get("verification_status") == "PENDING")
    suspended_suppliers = sum(1 for s in suppliers if s.get("verification_status") == "SUSPENDED")

    total_products = len(sp_rows)
    moderated_products = sum(1 for sp in sp_rows if sp.get("is_active") is False)

    active_pool_states = {"OPEN", "TARGET_REACHED", "EXTENDED", "AWAITING_SUPPLIER", "CONFIRMED", "IN_DELIVERY"}
    completed_pool_states = {"COMPLETED", "SETTLED"}
    active_pools = sum(1 for p in pools if str(p.get("state", "")).upper() in active_pool_states)
    completed_pools = sum(1 for p in pools if str(p.get("state", "")).upper() in completed_pool_states)

    active_orders = sum(1 for o in orders if o.get("status") in ("held", "confirmed", "in_delivery"))
    completed_orders_list = [o for o in orders if o.get("status") in ("completed", "charged")]
    completed_orders = len(completed_orders_list)
    pending_deliveries = sum(1 for dv in delivs if dv.get("delivery_status") not in ("DELIVERED", "CANCELLED"))
    pending_settlements = sum(1 for a in assignments if a.get("settlement_status") in ("PENDING", "PARTIAL_70"))

    open_deliv_complaints = sum(1 for dv in delivs if dv.get("complaint_status") in ("OPEN", "ESCALATED", "PENDING"))
    open_complaint_docs = sum(1 for c in complaints if c.get("status") in ("OPEN", "IN_REVIEW", "ESCALATED", "PENDING"))
    open_complaints = open_deliv_complaints + open_complaint_docs

    pool_map = {p["_id"]: p for p in pools}
    prod_map = {pr["_id"]: pr for pr in d.products.find({}, {"name_en": 1, "name": 1})}
    comp_oids = [o["_id"] for o in completed_orders_list]
    pay_map = {py["order_line_id"]: py for py in d.payments.find({"order_line_id": {"$in": comp_oids}})} if comp_oids else {}
    savings_input = []
    for o in completed_orders_list:
        p = pool_map.get(o.get("pool_id"), {})
        pr = prod_map.get(p.get("product_id"), {})
        py = pay_map.get(o["_id"])
        raw_ps = str(py.get("status", "")).lower() if py else "captured"
        ps = "captured" if raw_ps in ("charged", "released", "captured") else raw_ps
        savings_input.append({
            "product": pr.get("name_en") or pr.get("name") or "Product",
            "brand": p.get("brand") or "Standard",
            "qty": float(o.get("qty", 0)),
            "shop_price": float(o.get("shop_price_snapshot") or p.get("shop_price") or o.get("limit_price") or 0),
            "shop_price_snapshot": o.get("shop_price_snapshot"),
            "charged_amount": float(o.get("charged") or (py.get("charged_amount") if py else 0) or 0),
            "status": o.get("status"),
            "payment_status": ps,
            "delivered_at": o.get("delivered_at"),
            "created_at": o.get("created_at"),
        })
    savings_summary = dashboard_svc.compute_family_savings(savings_input)

    village_stats = []
    for v in villages:
        vid = v["_id"]
        vname = v.get("name")
        v_hh = sum(1 for h in households if h.get("village_id") == vid or h.get("village") == vname)
        v_ver = sum(1 for u in users if u.get("village_id") == vid and u.get("role") == "VILLAGER")
        v_pools = sum(1 for p in pools if p.get("village_id") == vid or p.get("village") == vname)
        village_stats.append({
            "id": _id_str(vid),
            "name": vname,
            "district": v.get("district"),
            "households": v_hh,
            "villagers": v_ver,
            "pools": v_pools,
        })

    def _sort_ts(doc: dict[str, Any]) -> float:
        c = doc.get("created_at")
        if isinstance(c, (int, float)):
            return float(c)
        if isinstance(c, datetime):
            return _as_utc(c).timestamp()  # type: ignore[union-attr]
        return 0.0

    recent_users = [
        {"id": _id_str(u["_id"]), "name": u.get("name"), "role": u.get("role"), "village": u.get("village_name"), "created_at": _iso(u.get("created_at"))}
        for u in sorted(users, key=_sort_ts, reverse=True)[:5]
    ]
    recent_pools = [
        {"id": _id_str(p["_id"]), "village": p.get("village"), "brand": p.get("brand"), "state": str(p.get("state", "")).upper(), "created_at": _iso(p.get("created_at"))}
        for p in sorted(pools, key=_sort_ts, reverse=True)[:5]
    ]
    recent_orders = [
        {"id": _id_str(o["_id"]), "pool_id": _id_str(o.get("pool_id")), "qty": o.get("qty"), "hold": o.get("hold"), "status": o.get("status"), "created_at": _iso(o.get("created_at"))}
        for o in sorted(orders, key=_sort_ts, reverse=True)[:5]
    ]

    return {
        "kpis": {
            "total_villagers": total_villagers,
            "verified_households": verified_families,
            "pending_verifications": pending_families,
            "total_shgs": total_shgs,
            "total_shg_members": total_shg_members,
            "registered_suppliers": total_suppliers,
            "active_suppliers": active_suppliers,
            "pending_suppliers": pending_suppliers,
            "suspended_suppliers": suspended_suppliers,
            "total_products": total_products,
            "moderated_products": moderated_products,
            "active_pools": active_pools,
            "completed_pools": completed_pools,
            "active_orders": active_orders,
            "completed_orders": completed_orders,
            "pending_deliveries": pending_deliveries,
            "pending_settlements": pending_settlements,
            "open_complaints": open_complaints,
            "total_savings": savings_summary["total_savings"],
            "monthly_savings": savings_summary["monthly_savings"],
        },
        "pending_actions": {
            "household_verifications": pending_families,
            "supplier_approvals": pending_suppliers,
            "open_complaints": open_complaints,
            "pending_settlements": pending_settlements,
            "moderated_products": moderated_products,
        },
        "recent_activity": {
            "registrations": recent_users,
            "pools": recent_pools,
            "orders": recent_orders,
            "generated_at": now.isoformat(),
        },
        "village_participation": village_stats,
        "savings_summary": savings_summary,
    }


def list_shgs(d: Database, *, search: Optional[str] = None, village_id: Optional[str] = None) -> dict[str, Any]:
    query: dict[str, Any] = {}
    if village_id:
        query["village_id"] = auth.parse_entity_id(village_id)
    if search and search.strip():
        rx = {"$regex": search.strip(), "$options": "i"}
        query["$or"] = [{"name": rx}, {"leader_name": rx}, {"village_name": rx}]
    groups = list(d.shg_groups.find(query).sort("created_at", -1))
    items = []
    for g in groups:
        gid = g["_id"]
        members_count = _count(d.shg_members, {"shg_id": gid, "is_active": True})
        vid = g.get("village_id")
        linked_hh = _count(d.households, {"village_id": vid}) if vid is not None else 0
        items.append({
            "id": _id_str(gid),
            "name": g.get("name"),
            "village_id": _id_str(vid),
            "village_name": g.get("village_name"),
            "leader_name": g.get("leader_name"),
            "leader_phone": g.get("leader_phone"),
            "member_count": members_count,
            "linked_households": linked_hh,
            "is_active": g.get("is_active", True),
            "created_at": _iso(g.get("created_at")),
        })
    return {"shgs": items, "total": len(items)}


def get_shg_detail(d: Database, shg_id_raw: str) -> dict[str, Any]:
    gid = auth.parse_entity_id(shg_id_raw)
    g = d.shg_groups.find_one({"_id": gid})
    if not g:
        raise HTTPException(404, "SHG not found")
    members = [_serialize(m) for m in d.shg_members.find({"shg_id": gid}).sort("created_at", -1)]
    logs = [_serialize(l) for l in d.shg_activity_logs.find({"shg_id": gid}).sort("created_at", -1).limit(30)]
    return {"shg": _serialize(g), "members": members, "activity_logs": logs}


def update_shg_status(d: Database, admin: dict[str, Any], shg_id_raw: str, *, active: bool, reason: str) -> dict[str, Any]:
    gid = auth.parse_entity_id(shg_id_raw)
    g = d.shg_groups.find_one({"_id": gid})
    if not g:
        raise HTTPException(404, "SHG not found")
    now = datetime.now(timezone.utc)
    d.shg_groups.update_one({"_id": gid}, {"$set": {"is_active": active, "updated_at": now}})
    d.shg_activity_logs.insert_one({
        "shg_id": gid,
        "actor_user_id": admin["_id"],
        "action": "SHG_REACTIVATED" if active else "SHG_SUSPENDED",
        "details": reason.strip(),
        "created_at": now,
    })
    ledger.append(d, "admin_shg_status_updated", {"shg_id": str(gid), "active": active, "admin_id": str(admin["_id"]), "reason": reason.strip()})
    return {"ok": True, "shg": _serialize(d.shg_groups.find_one({"_id": gid}))}


def list_suppliers(d: Database, *, status: Optional[str] = None, search: Optional[str] = None, category: Optional[str] = None) -> dict[str, Any]:
    from .supplier import is_farmer_supplier
    query: dict[str, Any] = {}
    if status and status.upper() != "ALL":
        query["verification_status"] = status.upper()
    if search and search.strip():
        rx = {"$regex": search.strip(), "$options": "i"}
        query["$or"] = [{"name": rx}, {"business_name": rx}, {"phone": rx}, {"village_or_town": rx}]
    sups = list(d.suppliers.find(query).sort("_id", -1))
    items = []
    for s in sups:
        farmer_flag = is_farmer_supplier(s)
        if category and category.upper() == "FARMER" and not farmer_flag:
            continue
        if category and category.upper() == "STANDARD" and farmer_flag:
            continue
        sid = s["_id"]
        prod_count = _count(d.supplier_products, {"supplier_id": sid})
        pool_count = _count(d.pools, {"supplier_id": sid})
        order_count = _count(d.supplier_assignments, {"supplier_id": sid})
        farmer_orders_count = _count(d.farmer_orders, {"farmer_supplier_id": sid}) if farmer_flag else 0
        out = _serialize(s) or {}
        out["is_farmer"] = farmer_flag
        out["products_count"] = prod_count
        out["pools_count"] = pool_count
        out["assignments_count"] = order_count
        out["farmer_orders_count"] = farmer_orders_count
        items.append(out)
    return {"suppliers": items, "total": len(items)}


def get_supplier_detail(d: Database, supplier_id_raw: str) -> dict[str, Any]:
    from .supplier import is_farmer_supplier
    sid = auth.parse_entity_id(supplier_id_raw)
    sup = d.suppliers.find_one({"_id": sid})
    if not sup:
        raise HTTPException(404, "Supplier not found")
    farmer_flag = is_farmer_supplier(sup)
    products = [_serialize(p) for p in d.supplier_products.find({"supplier_id": sid}).sort("_id", -1)]
    pools = [_serialize(p) for p in d.pools.find({"supplier_id": sid}).sort("created_at", -1).limit(50)]
    assignments = [_serialize(a) for a in d.supplier_assignments.find({"supplier_id": sid}).sort("created_at", -1).limit(50)]
    farmer_orders = [_serialize(o) for o in d.farmer_orders.find({"farmer_supplier_id": sid}).sort("created_at", -1).limit(50)] if farmer_flag else []
    complaints = [_serialize(c) for c in d.deliveries.find({"supplier_id": sid, "complaint_status": {"$ne": "NONE"}}).limit(30)]
    return {
        "supplier": _serialize(sup),
        "is_farmer": farmer_flag,
        "products": products,
        "pools": pools,
        "assignments": assignments,
        "farmer_orders": farmer_orders,
        "complaints": complaints,
    }


def update_supplier_status(d: Database, admin: dict[str, Any], supplier_id_raw: str, *, active: bool, reason: str) -> dict[str, Any]:
    sid = auth.parse_entity_id(supplier_id_raw)
    sup = d.suppliers.find_one({"_id": sid})
    if not sup:
        raise HTTPException(404, "Supplier not found")
    now = datetime.now(timezone.utc)
    next_ver = "VERIFIED" if active and sup.get("is_verified") else ("PENDING" if active else "SUSPENDED")
    entry = {
        "admin_id": str(admin["_id"]),
        "admin_name": admin.get("name"),
        "action": "REACTIVATED" if active else "SUSPENDED",
        "reason": reason.strip(),
        "timestamp": now.isoformat(),
    }
    d.suppliers.update_one(
        {"_id": sid},
        {
            "$set": {
                "is_active": active,
                "verification_status": next_ver,
                "rejection_reason": None if active else reason.strip(),
                "updated_at": now,
            },
            "$push": {"admin_history": entry},
        },
    )
    ledger.append(d, "admin_supplier_status_updated", {"supplier_id": str(sid), "active": active, "admin_id": str(admin["_id"]), "reason": reason.strip()})
    return {"ok": True, "supplier": _serialize(d.suppliers.find_one({"_id": sid}))}


def add_supplier_note(d: Database, admin: dict[str, Any], supplier_id_raw: str, *, note: str) -> dict[str, Any]:
    sid = auth.parse_entity_id(supplier_id_raw)
    sup = d.suppliers.find_one({"_id": sid})
    if not sup:
        raise HTTPException(404, "Supplier not found")
    now = datetime.now(timezone.utc)
    entry = {"admin_id": str(admin["_id"]), "admin_name": admin.get("name"), "note": note.strip(), "timestamp": now.isoformat()}
    d.suppliers.update_one({"_id": sid}, {"$push": {"admin_notes": entry}, "$set": {"updated_at": now}})
    ledger.append(d, "admin_supplier_note", {"supplier_id": str(sid), "admin_id": str(admin["_id"]), "note": note.strip()})
    return {"ok": True, "entry": entry}


def list_catalogue_products(d: Database, *, search: Optional[str] = None, category: Optional[str] = None, status: Optional[str] = None) -> dict[str, Any]:
    query: dict[str, Any] = {}
    if category and category.upper() != "ALL":
        query["category"] = category
    if status == "ACTIVE":
        query["is_active"] = {"$ne": False}
    elif status == "RESTRICTED":
        query["is_active"] = False
    if search and search.strip():
        rx = {"$regex": search.strip(), "$options": "i"}
        query["$or"] = [{"name": rx}, {"brand": rx}, {"category": rx}]
    sps = list(d.supplier_products.find(query).sort("_id", -1).limit(200))
    sup_ids = list({sp.get("supplier_id") for sp in sps if sp.get("supplier_id") is not None})
    sups = {s["_id"]: s for s in d.suppliers.find({"_id": {"$in": sup_ids}})} if sup_ids else {}
    items = []
    for sp in sps:
        s = sups.get(sp.get("supplier_id"), {})
        row = _serialize(sp) or {}
        row["supplier_name"] = s.get("business_name") or s.get("name") or f"Supplier #{sp.get('supplier_id')}"
        items.append(row)
    return {"products": items, "total": len(items)}


def moderate_product(d: Database, admin: dict[str, Any], sp_id_raw: str, *, is_active: bool, reason: str) -> dict[str, Any]:
    sp_id = auth.parse_entity_id(sp_id_raw)
    sp = d.supplier_products.find_one({"_id": sp_id})
    if not sp:
        raise HTTPException(404, "Catalogue product not found")
    now = datetime.now(timezone.utc)
    hist_entry = {
        "admin_id": str(admin["_id"]),
        "admin_name": admin.get("name"),
        "action": "RESTORED" if is_active else "RESTRICTED",
        "reason": reason.strip(),
        "timestamp": now.isoformat(),
    }
    d.supplier_products.update_one(
        {"_id": sp_id},
        {"$set": {"is_active": is_active, "moderation_reason": None if is_active else reason.strip(), "updated_at": now}, "$push": {"moderation_history": hist_entry}},
    )
    ledger.append(d, "admin_product_moderated", {"supplier_product_id": str(sp_id), "is_active": is_active, "admin_id": str(admin["_id"]), "reason": reason.strip()})
    return {"ok": True, "product": _serialize(d.supplier_products.find_one({"_id": sp_id}))}


def list_pools(d: Database, *, state: Optional[str] = None, search: Optional[str] = None) -> dict[str, Any]:
    query: dict[str, Any] = {}
    if state and state.upper() != "ALL":
        query["state"] = {"$in": [state.upper(), state.lower()]}
    pools = list(d.pools.find(query).sort("created_at", -1).limit(200))
    sup_ids = list({p.get("supplier_id") for p in pools if p.get("supplier_id") is not None})
    prod_ids = list({p.get("product_id") for p in pools if p.get("product_id") is not None})
    sups = {s["_id"]: s for s in d.suppliers.find({"_id": {"$in": sup_ids}})} if sup_ids else {}
    prods = {pr["_id"]: pr for pr in d.products.find({"_id": {"$in": prod_ids}})} if prod_ids else {}

    items = []
    for p in pools:
        pid = p["_id"]
        agg = next(d.orders.aggregate([
            {"$match": {"pool_id": pid, "status": {"$in": ["held", "confirmed", "in_delivery", "delivered", "completed", "charged"]}}},
            {"$group": {"_id": None, "qty": {"$sum": "$qty"}, "hhs": {"$addToSet": "$household_id"}}},
        ]), None)
        total_qty = float(agg["qty"]) if agg else 0.0
        hh_count = len(agg["hhs"]) if agg else 0
        s = sups.get(p.get("supplier_id"), {})
        pr = prods.get(p.get("product_id"), {})
        prod_name = pr.get("name_en") or pr.get("name") or "Product"
        if search and search.strip():
            q = search.strip().lower()
            if q not in prod_name.lower() and q not in str(p.get("brand", "")).lower() and q not in str(p.get("village", "")).lower() and q not in str(pid).lower():
                continue
        tiers = p.get("tiers") or []
        cur_price = unit_price(tiers, total_qty) if tiers else p.get("shop_price")
        items.append({
            "id": _id_str(pid),
            "supplier_id": _id_str(p.get("supplier_id")),
            "supplier_name": s.get("business_name") or s.get("name") or "Unassigned",
            "product": prod_name,
            "brand": p.get("brand") or pr.get("brand") or "Standard",
            "village": p.get("village"),
            "unit": p.get("quantity_unit") or pr.get("unit") or "unit",
            "total_qty": total_qty,
            "minimum_demand": float(p.get("minimum_demand", 0)),
            "maximum_demand": p.get("maximum_demand"),
            "current_unit_price": cur_price,
            "shop_price": p.get("shop_price"),
            "households": hh_count,
            "state": str(p.get("state", "OPEN")).upper(),
            "created_at": _iso(p.get("created_at")),
            "closes_at": _iso(p.get("closes_at")),
        })
    return {"pools": items, "total": len(items)}


def get_pool_detail(d: Database, pool_id_raw: str) -> dict[str, Any]:
    pid = auth.parse_entity_id(pool_id_raw)
    p = d.pools.find_one({"_id": pid})
    if not p:
        raise HTTPException(404, "Pool not found")
    sup = d.suppliers.find_one({"_id": p.get("supplier_id")}) if p.get("supplier_id") is not None else None
    prod = d.products.find_one({"_id": p.get("product_id")}) or {}
    orders = [_serialize(o) for o in d.orders.find({"pool_id": pid}).sort("created_at", -1)]
    events = [_serialize(l) for l in d.ledger.find({"related_pool_id": pid}).sort("seq", -1).limit(30)]
    return {"pool": _serialize(p), "supplier": _serialize(sup), "product": _serialize(prod), "orders": orders, "events": events}


def list_orders(d: Database, *, status: Optional[str] = None, search: Optional[str] = None) -> dict[str, Any]:
    query: dict[str, Any] = {}
    if status and status.upper() != "ALL":
        query["status"] = status.lower()
    orders = list(d.orders.find(query).sort("created_at", -1).limit(200))
    pool_ids = list({o.get("pool_id") for o in orders if o.get("pool_id") is not None})
    pools = {p["_id"]: p for p in d.pools.find({"_id": {"$in": pool_ids}})} if pool_ids else {}
    prod_ids = list({p.get("product_id") for p in pools.values() if p.get("product_id") is not None})
    prods = {pr["_id"]: pr for pr in d.products.find({"_id": {"$in": prod_ids}})} if prod_ids else {}
    sup_ids = list({p.get("supplier_id") for p in pools.values() if p.get("supplier_id") is not None})
    sups = {s["_id"]: s for s in d.suppliers.find({"_id": {"$in": sup_ids}})} if sup_ids else {}
    hh_ids = list({o.get("household_id") for o in orders if o.get("household_id") is not None})
    hhs = {h["_id"]: h for h in d.households.find({"_id": {"$in": hh_ids}})} if hh_ids else {}
    oids = [o["_id"] for o in orders]
    pays = {py["order_line_id"]: py for py in d.payments.find({"order_line_id": {"$in": oids}})} if oids else {}
    delivs = {dv["order_line_id"]: dv for dv in d.deliveries.find({"order_line_id": {"$in": oids}})} if oids else {}
    now = datetime.now(timezone.utc)

    items = []
    for o in orders:
        p = pools.get(o.get("pool_id"), {})
        pr = prods.get(p.get("product_id"), {})
        s = sups.get(p.get("supplier_id"), {})
        hh = hhs.get(o.get("household_id"), {})
        py = pays.get(o["_id"], {})
        dv = delivs.get(o["_id"], {})
        prod_name = pr.get("name_en") or pr.get("name") or "Product"
        hh_name = hh.get("name") or f"Household #{o.get('household_id')}"
        if search and search.strip():
            q = search.strip().lower()
            if q not in str(o["_id"]).lower() and q not in prod_name.lower() and q not in hh_name.lower():
                continue
        items.append({
            "id": _id_str(o["_id"]),
            "pool_id": _id_str(o.get("pool_id")),
            "household_id": _id_str(o.get("household_id")),
            "household_name": hh_name,
            "supplier_name": s.get("business_name") or s.get("name") or "Unassigned",
            "product": prod_name,
            "qty": float(o.get("qty", 0)),
            "unit": o.get("unit") or pr.get("unit") or "unit",
            "hold_amount": float(o.get("hold", 0)),
            "charged_amount": float(o.get("charged", 0)),
            "refunded_amount": float(o.get("refunded", 0)),
            "status": o.get("status"),
            "payment_status": py.get("status") or ("charged" if o.get("status") in ("completed", "charged") else "held"),
            "delivery_status": dv.get("delivery_status") if dv else None,
            "otp_status": _otp_status_label(dv, now) if dv else None,
            "created_at": _iso(o.get("created_at")),
        })
    return {"orders": items, "total": len(items)}


def get_order_detail(d: Database, order_id_raw: str) -> dict[str, Any]:
    oid = auth.parse_entity_id(order_id_raw)
    o = d.orders.find_one({"_id": oid})
    if not o:
        raise HTTPException(404, "Order not found")
    pool = d.pools.find_one({"_id": o.get("pool_id")}) or {}
    prod = d.products.find_one({"_id": pool.get("product_id")}) or {}
    sup = d.suppliers.find_one({"_id": pool.get("supplier_id")}) or {}
    hh = d.households.find_one({"_id": o.get("household_id")}) or {}
    fam = d.families.find_one({"_id": o.get("family_id")}) if o.get("family_id") is not None else None
    pay = d.payments.find_one({"order_line_id": oid})
    deliv = d.deliveries.find_one({"order_line_id": oid})
    now = datetime.now(timezone.utc)
    safe_deliv = None
    if deliv:
        safe_deliv = _serialize({k: v for k, v in deliv.items() if k not in ("pickup_otp_hash", "pickup_otp_demo")})
        safe_deliv["otp_status"] = _otp_status_label(deliv, now)
    return {
        "order": _serialize(o),
        "pool": _serialize(pool),
        "product": _serialize(prod),
        "supplier": _serialize(sup),
        "household": _serialize(hh),
        "family": _serialize(fam),
        "payment": _serialize(pay),
        "delivery": safe_deliv,
    }


def get_wallet_oversight(d: Database, *, tx_type: Optional[str] = None) -> dict[str, Any]:
    wallets = list(d.wallets.find())
    total_bal = sum(int(w.get("total_balance_paise", 0)) for w in wallets) / 100.0
    total_res = sum(int(w.get("reserved_balance_paise", 0)) for w in wallets) / 100.0
    total_avail = sum(int(w.get("available_balance_paise", 0)) for w in wallets) / 100.0

    tx_query: dict[str, Any] = {}
    if tx_type and tx_type.upper() != "ALL":
        tx_query["type"] = tx_type.upper()
    txs = list(d.wallet_transactions.find(tx_query).sort("created_at", -1).limit(150))
    captured_total = sum(int(t.get("amount_paise", 0)) for t in d.wallet_transactions.find({"type": "CAPTURE", "status": "COMPLETED"})) / 100.0
    refunded_total = sum(int(t.get("amount_paise", 0)) for t in d.wallet_transactions.find({"type": {"$in": ["RELEASE", "REFUND"]}, "status": "COMPLETED"})) / 100.0
    failed_count = _count(d.wallet_transactions, {"status": "FAILED"})

    return {
        "summary": {
            "wallet_count": len(wallets),
            "total_balance": round(total_bal, 2),
            "total_reserved": round(total_res, 2),
            "total_available": round(total_avail, 2),
            "completed_captures": round(captured_total, 2),
            "total_refunds_releases": round(refunded_total, 2),
            "failed_transactions": failed_count,
        },
        "transactions": [
            {
                "id": _id_str(t["_id"]),
                "household_id": _id_str(t.get("household_id")),
                "order_id": _id_str(t.get("order_id")),
                "pool_id": _id_str(t.get("pool_id")),
                "type": t.get("type"),
                "amount": round(int(t.get("amount_paise", 0)) / 100.0, 2),
                "status": t.get("status"),
                "description": t.get("description"),
                "idempotency_key": t.get("idempotency_key"),
                "created_at": _iso(t.get("created_at")),
            }
            for t in txs
        ],
    }


def list_deliveries_and_settlements(d: Database) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    delivs = list(d.deliveries.find().sort("updated_at", -1).limit(150))
    sup_ids = list({dv.get("supplier_id") for dv in delivs if dv.get("supplier_id") is not None})
    sups = {s["_id"]: s for s in d.suppliers.find({"_id": {"$in": sup_ids}})} if sup_ids else {}
    hh_ids = list({dv.get("household_id") for dv in delivs if dv.get("household_id") is not None})
    hhs = {h["_id"]: h for h in d.households.find({"_id": {"$in": hh_ids}})} if hh_ids else {}

    deliv_rows = []
    for dv in delivs:
        s = sups.get(dv.get("supplier_id"), {})
        h = hhs.get(dv.get("household_id"), {})
        deliv_rows.append({
            "id": _id_str(dv["_id"]),
            "order_id": _id_str(dv.get("order_line_id")),
            "pool_id": _id_str(dv.get("pool_id")),
            "supplier_name": s.get("business_name") or s.get("name") or f"Supplier #{dv.get('supplier_id')}",
            "household_name": h.get("name") or f"Household #{dv.get('household_id')}",
            "delivery_status": dv.get("delivery_status"),
            "otp_status": _otp_status_label(dv, now),
            "otp_attempts": int(dv.get("otp_attempts") or 0),
            "delivered_at": _iso(dv.get("delivered_at")),
            "complaint_status": dv.get("complaint_status") or "NONE",
        })

    assignments = list(d.supplier_assignments.find().sort("updated_at", -1).limit(100))
    sett_rows = []
    for a in assignments:
        pid = a.get("pool_id")
        pool_delivs = [dv for dv in delivs if dv.get("pool_id") == pid]
        if not pool_delivs:
            pool_delivs = list(d.deliveries.find({"pool_id": pid}))
        has_open_comp = (
            d.deliveries.find_one({"pool_id": pid, "complaint_status": {"$in": ["OPEN", "ESCALATED", "PENDING"]}}) is not None
            or d.complaints.find_one({"pool_id": pid, "status": {"$in": ["OPEN", "IN_REVIEW", "ESCALATED", "PENDING"]}}) is not None
        )
        win_status, completed_at, window_ends = _complaint_window_status(a, pool_delivs, has_open_comp, now)
        s = sups.get(a.get("supplier_id"), {})
        sett_rows.append({
            "id": _id_str(a["_id"]),
            "pool_id": _id_str(pid),
            "supplier_name": s.get("business_name") or s.get("name") or f"Supplier #{a.get('supplier_id')}",
            "product_name": a.get("product_name"),
            "total_amount": float(a.get("total_amount", 0)),
            "released_amount": float(a.get("released_amount", 0)),
            "pending_amount": float(a.get("pending_amount", 0)),
            "settlement_status": a.get("settlement_status"),
            "complaint_window_status": win_status,
            "delivery_completed_at": completed_at,
            "window_ends_at": window_ends,
        })
    return {"deliveries": deliv_rows, "settlements": sett_rows}


def list_complaints(d: Database, *, status: Optional[str] = None) -> dict[str, Any]:
    rows = []
    for c in d.complaints.find().sort("created_at", -1).limit(100):
        st = str(c.get("status", "OPEN")).upper()
        if status and status.upper() != "ALL" and st != status.upper():
            continue
        rows.append({
            "id": _id_str(c["_id"]),
            "source": "complaints",
            "order_id": _id_str(c.get("order_id")),
            "pool_id": _id_str(c.get("pool_id")),
            "category": c.get("category") or "Delivery / Quality",
            "description": c.get("description") or c.get("reason") or "",
            "status": st,
            "admin_notes": c.get("admin_notes") or [],
            "created_at": _iso(c.get("created_at")),
        })
    for dv in d.deliveries.find({"complaint_status": {"$ne": "NONE"}}).sort("updated_at", -1).limit(100):
        st = str(dv.get("complaint_status", "OPEN")).upper()
        if status and status.upper() != "ALL" and st != status.upper():
            continue
        rows.append({
            "id": f"deliv-{_id_str(dv['_id'])}",
            "source": "deliveries",
            "order_id": _id_str(dv.get("order_line_id")),
            "pool_id": _id_str(dv.get("pool_id")),
            "category": "Delivery Complaint",
            "description": dv.get("complaint_reason") or "Delivery dispute flagged",
            "status": st,
            "admin_notes": dv.get("admin_notes") or [],
            "created_at": _iso(dv.get("updated_at") or dv.get("created_at")),
        })
    return {"complaints": rows, "total": len(rows)}


def update_complaint_status(d: Database, admin: dict[str, Any], complaint_id_raw: str, *, status: str, note: str) -> dict[str, Any]:
    target = status.strip().upper()
    if target not in ("OPEN", "IN_REVIEW", "RESOLVED", "ESCALATED"):
        raise HTTPException(422, "Invalid complaint status")
    now = datetime.now(timezone.utc)
    note_entry = {"admin_id": str(admin["_id"]), "admin_name": admin.get("name"), "note": note.strip(), "status": target, "timestamp": now.isoformat()}
    if complaint_id_raw.startswith("deliv-"):
        did = auth.parse_entity_id(complaint_id_raw.replace("deliv-", "", 1))
        deliv_status = "RESOLVED" if target == "RESOLVED" else "OPEN"
        upd = d.deliveries.update_one({"_id": did}, {"$set": {"complaint_status": deliv_status, "updated_at": now}, "$push": {"admin_notes": note_entry}})
        if upd.matched_count == 0:
            raise HTTPException(404, "Complaint record not found")
    else:
        cid = auth.parse_entity_id(complaint_id_raw)
        upd = d.complaints.update_one({"_id": cid}, {"$set": {"status": target, "updated_at": now}, "$push": {"admin_notes": note_entry}})
        if upd.matched_count == 0:
            raise HTTPException(404, "Complaint record not found")
    ledger.append(d, "admin_complaint_updated", {"complaint_id": complaint_id_raw, "status": target, "admin_id": str(admin["_id"]), "note": note.strip()})
    return {"ok": True, "complaint_id": complaint_id_raw, "status": target}


def list_villages_and_verifiers(d: Database) -> dict[str, Any]:
    all_villages = list(d.villages.find().sort("_id", 1))
    all_hhs = list(d.households.find({}, {"village_id": 1, "village": 1}))
    all_villagers = list(d.users.find({"role": "VILLAGER"}, {"village_id": 1}))
    all_shgs = list(d.shg_groups.find({}, {"village_id": 1}))
    all_pools = list(d.pools.find({}, {"_id": 1, "village_id": 1, "village": 1, "state": 1}))
    all_orders = list(d.orders.find({}, {"pool_id": 1}))
    all_ver_logs = list(d.verification_audit_logs.find({}, {"verifier_id": 1}))

    active_pool_states = {"OPEN", "TARGET_REACHED", "EXTENDED"}
    villages = []
    for v in all_villages:
        vid = v["_id"]
        vname = v.get("name")
        v_pools = [p for p in all_pools if p.get("village_id") == vid or p.get("village") == vname]
        v_pool_ids = {p["_id"] for p in v_pools}
        villages.append({
            "id": _id_str(vid),
            "name": vname,
            "district": v.get("district"),
            "state": v.get("state"),
            "cluster_id": _id_str(v.get("cluster_id")),
            "households": sum(1 for h in all_hhs if h.get("village_id") == vid or h.get("village") == vname),
            "villagers": sum(1 for u in all_villagers if u.get("village_id") == vid),
            "shgs": sum(1 for g in all_shgs if g.get("village_id") == vid),
            "active_pools": sum(1 for p in v_pools if str(p.get("state", "")).upper() in active_pool_states),
            "orders": sum(1 for o in all_orders if o.get("pool_id") in v_pool_ids),
        })

    verifiers = []
    for u in d.users.find({"role": {"$in": ["SHG", "GRAM_SEVAK", "CAPTAIN"]}}).sort("_id", 1):
        uid = u["_id"]
        ver_count = sum(1 for l in all_ver_logs if l.get("verifier_id") == uid)
        verifiers.append({
            "id": _id_str(uid),
            "name": u.get("name"),
            "phone": u.get("phone"),
            "role": u.get("role"),
            "village_id": _id_str(u.get("village_id")),
            "village_name": u.get("village_name"),
            "assigned_village_ids": [_id_str(x) for x in (u.get("assigned_village_ids") or [])],
            "is_authorized_verifier": bool(u.get("is_authorized_verifier", u.get("role") == "CAPTAIN")),
            "is_active": u.get("is_active", True),
            "verification_actions": ver_count,
        })

    village_requests = [_serialize(r) for r in d.village_requests.find().sort("created_at", -1).limit(50)]
    return {"villages": villages, "verifiers": verifiers, "village_requests": village_requests}


def update_verifier_access(
    d: Database,
    admin: dict[str, Any],
    verifier_id_raw: str,
    *,
    is_authorized_verifier: Optional[bool] = None,
    assigned_village_ids: Optional[list[Any]] = None,
    reason: str = "",
) -> dict[str, Any]:
    uid = auth.parse_entity_id(verifier_id_raw)
    u = d.users.find_one({"_id": uid, "role": {"$in": ["SHG", "GRAM_SEVAK", "CAPTAIN"]}})
    if not u:
        raise HTTPException(404, "Field verifier account not found")
    updates: dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
    if is_authorized_verifier is not None:
        updates["is_authorized_verifier"] = is_authorized_verifier
    if assigned_village_ids is not None:
        updates["assigned_village_ids"] = [auth.parse_entity_id(v) for v in assigned_village_ids]
    d.users.update_one({"_id": uid}, {"$set": updates})
    ledger.append(d, "admin_verifier_updated", {"verifier_id": str(uid), "admin_id": str(admin["_id"]), "reason": reason.strip()})
    return {"ok": True, "user": auth.sanitize_user(d.users.find_one({"_id": uid}) or {})}


def list_audit_logs(d: Database, *, source: Optional[str] = None, limit: int = 100) -> dict[str, Any]:
    logs = []
    if not source or source in ("ALL", "ledger"):
        for r in d.ledger.find().sort("seq", -1).limit(limit):
            logs.append({
                "id": f"ledger-{r['seq']}",
                "source": "ledger",
                "action": r.get("etype"),
                "actor": (r.get("payload") or {}).get("admin_id") or (r.get("payload") or {}).get("verifier_id") or "system",
                "details": r.get("payload"),
                "timestamp": _iso(r.get("ts")),
            })
    if not source or source in ("ALL", "verification"):
        for r in d.verification_audit_logs.find().sort("timestamp", -1).limit(limit):
            logs.append({
                "id": f"ver-{_id_str(r['_id'])}",
                "source": "verification",
                "action": r.get("action"),
                "actor": _id_str(r.get("verifier_id")),
                "details": {"family_id": _id_str(r.get("family_id")), "notes": r.get("notes"), "previous": r.get("previous_status"), "new": r.get("new_status")},
                "timestamp": _iso(r.get("timestamp")),
            })
    if not source or source in ("ALL", "shg"):
        for r in d.shg_activity_logs.find().sort("created_at", -1).limit(limit):
            logs.append({
                "id": f"shg-{_id_str(r['_id'])}",
                "source": "shg",
                "action": r.get("action"),
                "actor": _id_str(r.get("actor_user_id")),
                "details": r.get("details"),
                "timestamp": _iso(r.get("created_at")),
            })
    integrity = ledger.verify(d)
    return {"logs": logs[:limit], "ledger_integrity": integrity}


def export_report_csv(d: Database, report_type: str) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    rt = report_type.lower()
    if rt == "orders":
        res = list_orders(d)
        writer.writerow(["Order ID", "Pool ID", "Household", "Supplier", "Product", "Qty", "Unit", "Hold", "Charged", "Refunded", "Status", "Payment", "Delivery"])
        for o in res["orders"]:
            writer.writerow([o["id"], o["pool_id"], o["household_name"], o["supplier_name"], o["product"], o["qty"], o["unit"], o["hold_amount"], o["charged_amount"], o["refunded_amount"], o["status"], o["payment_status"], o["delivery_status"] or ""])
    elif rt == "settlements":
        res = list_deliveries_and_settlements(d)
        writer.writerow(["Assignment ID", "Pool ID", "Supplier", "Product", "Total", "Released", "Pending", "Settlement Status", "Complaint Window"])
        for s in res["settlements"]:
            writer.writerow([s["id"], s["pool_id"], s["supplier_name"], s["product_name"], s["total_amount"], s["released_amount"], s["pending_amount"], s["settlement_status"], s["complaint_window_status"]])
    else:
        ov = get_overview(d)
        writer.writerow(["Village", "District", "Households", "Villagers", "Pools"])
        for v in ov["village_participation"]:
            writer.writerow([v["name"], v["district"], v["households"], v["villagers"], v["pools"]])
    return buf.getvalue()
