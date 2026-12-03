"""SHG profile, member management, activity audit logs, and reports/analytics services."""
from __future__ import annotations

import csv
import io
import secrets
from datetime import datetime, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from ..auth import (
    can_revoke_verification,
    get_verifier_village_scope,
    is_authorized_verifier,
    normalize_indian_phone,
    parse_entity_id,
)
from .onboarding import _serialize

ALLOWED_SHG_ROLES = {"COORDINATOR", "SECRETARY", "TREASURER", "VERIFIER", "MEMBER"}
ALLOWED_PROFILE_FIELDS = {
    "name",
    "gram_panchayat",
    "coordinator_name",
    "contact_number",
    "meeting_schedule",
    "description",
}
PROTECTED_PROFILE_FIELDS = {
    "shg_code",
    "verification_status",
    "village_id",
    "village_name",
    "district",
    "registration_date",
    "created_at",
    "is_active",
    "id",
    "_id",
}


def can_manage_shg_members(user: dict[str, Any]) -> bool:
    """Only ADMIN, CAPTAIN, or senior SHG leaders (can_revoke=True or coordinator) may manage SHG membership."""
    if not is_authorized_verifier(user):
        return False
    role = str(user.get("role", "")).upper()
    if role in ("ADMIN", "CAPTAIN"):
        return True
    if user.get("can_revoke") is True or user.get("can_manage_members") is True:
        return True
    return str(user.get("shg_role", "")).upper() in ("COORDINATOR", "LEADER")


def record_shg_activity(
    d: Database,
    *,
    shg_id: Any,
    village_id: Any,
    action_type: str,
    target_type: str,
    target_id: Any,
    target_label: str,
    actor: dict[str, Any],
    previous_state: Optional[str] = None,
    new_state: Optional[str] = None,
    reason: Optional[str] = None,
    now: Optional[datetime] = None,
) -> dict[str, Any]:
    """Append an immutable SHG activity/audit log entry."""
    ts = now or datetime.now(timezone.utc)
    doc = {
        "shg_id": shg_id,
        "village_id": village_id,
        "action_type": action_type,
        "target_type": target_type,
        "target_id": str(target_id) if isinstance(target_id, ObjectId) else target_id,
        "target_label": target_label,
        "actor_id": actor["_id"],
        "actor_name": actor.get("name") or "Verifier",
        "actor_role": actor.get("role") or "SHG",
        "previous_state": previous_state,
        "new_state": new_state,
        "reason": reason,
        "timestamp": ts,
    }
    res = d.shg_activity_logs.insert_one(doc)
    doc["_id"] = res.inserted_id
    return _serialize(doc)


def resolve_shg_for_verifier(d: Database, verifier: dict[str, Any]) -> dict[str, Any]:
    """Resolve the SHG group for the authenticated verifier, enforcing village/SHG isolation."""
    if not is_authorized_verifier(verifier):
        raise HTTPException(403, "Unauthorized verifier account")

    if verifier.get("shg_id") is not None:
        shg_id = parse_entity_id(verifier["shg_id"])
        shg = d.shg_groups.find_one({"_id": shg_id, "is_active": True})
        if shg:
            return shg

    scope = get_verifier_village_scope(verifier)
    if scope is not None:
        if not scope:
            raise HTTPException(403, "No village or SHG assigned to your account")
        shg = d.shg_groups.find_one({"village_id": {"$in": scope}, "is_active": True})
        if shg:
            return shg
        # Auto-provision a real persisted SHG group for this verifier's primary village
        vid = scope[0]
        village = d.villages.find_one({"_id": vid})
        if not village:
            raise HTTPException(404, "Assigned village not found")
        now = datetime.now(timezone.utc)
        v_code = str(village.get("village_code") or "VLG").upper()[:6]
        shg_code = f"SHG-{v_code}-{secrets.randbelow(90) + 10}"
        new_shg = {
            "shg_code": shg_code,
            "name": f"{village['name']} Mahila SHG",
            "village_id": village["_id"],
            "village_name": village["name"],
            "gram_panchayat": f"{village['name']} Gram Panchayat",
            "district": village.get("district", "Kolar"),
            "coordinator_user_id": verifier["_id"],
            "coordinator_name": verifier.get("name") or "SHG Coordinator",
            "coordinator_role": "SHG Coordinator",
            "contact_number": verifier.get("phone"),
            "verification_status": "VERIFIED",
            "meeting_schedule": "Weekly",
            "description": f"Registered Self-Help Group for {village['name']}.",
            "is_active": True,
            "created_at": now,
            "updated_at": now,
        }
        res = d.shg_groups.insert_one(new_shg)
        new_shg["_id"] = res.inserted_id
        # Ensure verifier is recorded as coordinator in shg_members
        try:
            d.shg_members.insert_one({
                "shg_id": new_shg["_id"],
                "user_id": verifier["_id"],
                "member_code": f"SHG-MEM-{secrets.randbelow(900) + 100}",
                "name": verifier.get("name") or "SHG Coordinator",
                "phone": verifier.get("phone") or "",
                "shg_role": "COORDINATOR",
                "status": "ACTIVE",
                "can_verify": True,
                "can_manage_members": True,
                "joined_at": now,
                "created_at": now,
                "updated_at": now,
            })
        except DuplicateKeyError:
            pass
        return new_shg

    # Unrestricted ADMIN/CAPTAIN: return first active SHG
    shg = d.shg_groups.find_one({"is_active": True}, sort=[("_id", 1)])
    if not shg:
        raise HTTPException(404, "No registered SHG found")
    return shg


def get_shg_profile(d: Database, verifier: dict[str, Any]) -> dict[str, Any]:
    shg = resolve_shg_for_verifier(d, verifier)
    members = list(d.shg_members.find({"shg_id": shg["_id"]}).sort("created_at", 1))
    active_members = [m for m in members if m.get("status", "ACTIVE") == "ACTIVE"]

    out = _serialize(shg)
    out["registration_date"] = out.get("created_at")
    out["associated_members_count"] = len(active_members)
    out["total_members_count"] = len(members)
    out["can_edit_profile"] = can_manage_shg_members(verifier)
    out["can_manage_members"] = can_manage_shg_members(verifier)
    out["members_summary"] = [
        {
            "id": str(m["_id"]) if isinstance(m["_id"], ObjectId) else m["_id"],
            "member_code": m.get("member_code"),
            "name": m.get("name"),
            "shg_role": m.get("shg_role", "MEMBER"),
            "status": m.get("status", "ACTIVE"),
        }
        for m in active_members[:10]
    ]
    return out


def update_shg_profile(
    d: Database,
    verifier: dict[str, Any],
    payload: dict[str, Any],
) -> dict[str, Any]:
    if not can_manage_shg_members(verifier):
        raise HTTPException(403, "You are not authorized to edit the SHG profile")

    attempted_protected = [k for k in payload.keys() if k in PROTECTED_PROFILE_FIELDS]
    if attempted_protected:
        raise HTTPException(
            403,
            f"Protected SHG identity or verification fields cannot be modified directly: {', '.join(attempted_protected)}",
        )

    shg = resolve_shg_for_verifier(d, verifier)
    updates: dict[str, Any] = {}
    prev_summary: dict[str, Any] = {}
    new_summary: dict[str, Any] = {}

    for field in ALLOWED_PROFILE_FIELDS:
        if field in payload and payload[field] is not None:
            val = str(payload[field]).strip()
            if field in ("name", "coordinator_name") and len(val) < 2:
                raise HTTPException(422, f"{field.replace('_', ' ').title()} must be at least 2 characters")
            if field == "contact_number" and val:
                val = normalize_indian_phone(val)
            if shg.get(field) != val:
                prev_summary[field] = shg.get(field)
                new_summary[field] = val
                updates[field] = val

    if not updates:
        return get_shg_profile(d, verifier)

    now = datetime.now(timezone.utc)
    updates["updated_at"] = now
    d.shg_groups.update_one({"_id": shg["_id"]}, {"$set": updates})

    record_shg_activity(
        d,
        shg_id=shg["_id"],
        village_id=shg.get("village_id"),
        action_type="SHG_PROFILE_UPDATED",
        target_type="SHG_PROFILE",
        target_id=shg["_id"],
        target_label=updates.get("name") or shg.get("name") or shg.get("shg_code", "SHG"),
        actor=verifier,
        previous_state=", ".join(f"{k}={v}" for k, v in prev_summary.items()) or "unchanged",
        new_state=", ".join(f"{k}={v}" for k, v in new_summary.items()),
        reason="Permitted SHG profile fields updated",
        now=now,
    )
    return get_shg_profile(d, verifier)


def list_shg_members(
    d: Database,
    verifier: dict[str, Any],
    *,
    status: Optional[str] = None,
    search: Optional[str] = None,
) -> dict[str, Any]:
    shg = resolve_shg_for_verifier(d, verifier)
    query: dict[str, Any] = {"shg_id": shg["_id"]}
    if status and status.upper() != "ALL":
        query["status"] = status.upper()
    if search and search.strip():
        q = search.strip()
        query["$or"] = [
            {"name": {"$regex": q, "$options": "i"}},
            {"member_code": {"$regex": q, "$options": "i"}},
            {"phone": {"$regex": q, "$options": "i"}},
        ]

    rows = list(d.shg_members.find(query).sort("created_at", -1))
    return {
        "shg_id": str(shg["_id"]) if isinstance(shg["_id"], ObjectId) else shg["_id"],
        "shg_code": shg.get("shg_code"),
        "can_manage_members": can_manage_shg_members(verifier),
        "items": [_serialize(r) for r in rows],
        "total": len(rows),
    }


def add_shg_member(
    d: Database,
    verifier: dict[str, Any],
    *,
    name: str,
    phone: str,
    shg_role: str = "MEMBER",
    notes: Optional[str] = None,
) -> dict[str, Any]:
    if not can_manage_shg_members(verifier):
        raise HTTPException(403, "You are not authorized to add SHG members")

    shg = resolve_shg_for_verifier(d, verifier)
    clean_name = name.strip()
    if len(clean_name) < 2:
        raise HTTPException(422, "Member name must be at least 2 characters")
    clean_phone = normalize_indian_phone(phone)
    role_upper = shg_role.strip().upper()
    if role_upper not in ALLOWED_SHG_ROLES:
        raise HTTPException(422, f"Invalid SHG role. Must be one of: {', '.join(sorted(ALLOWED_SHG_ROLES))}")

    now = datetime.now(timezone.utc)
    member_code = f"SHG-MEM-{secrets.randbelow(9000) + 1000}"
    linked_user = d.users.find_one({"phone": clean_phone}, {"_id": 1})
    doc = {
        "shg_id": shg["_id"],
        "user_id": linked_user["_id"] if linked_user else None,
        "member_code": member_code,
        "name": clean_name,
        "phone": clean_phone,
        "shg_role": role_upper,
        "status": "ACTIVE",
        "can_verify": role_upper in ("COORDINATOR", "VERIFIER", "SECRETARY"),
        "can_manage_members": role_upper == "COORDINATOR",
        "notes": notes.strip() if notes else None,
        "joined_at": now,
        "created_at": now,
        "updated_at": now,
    }
    try:
        res = d.shg_members.insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(409, "A member with this mobile number already exists in this SHG")
    doc["_id"] = res.inserted_id

    record_shg_activity(
        d,
        shg_id=shg["_id"],
        village_id=shg.get("village_id"),
        action_type="MEMBER_ADDED",
        target_type="MEMBER",
        target_id=doc["_id"],
        target_label=f"{clean_name} ({member_code})",
        actor=verifier,
        previous_state="NONE",
        new_state=f"ACTIVE ({role_upper})",
        reason=notes.strip() if notes else f"Added to {shg.get('name')}",
        now=now,
    )
    return _serialize(doc)


def update_shg_member(
    d: Database,
    verifier: dict[str, Any],
    member_id: str,
    *,
    name: Optional[str] = None,
    phone: Optional[str] = None,
    shg_role: Optional[str] = None,
    notes: Optional[str] = None,
) -> dict[str, Any]:
    if not can_manage_shg_members(verifier):
        raise HTTPException(403, "You are not authorized to update SHG members")

    shg = resolve_shg_for_verifier(d, verifier)
    mid = parse_entity_id(member_id)
    member = d.shg_members.find_one({"_id": mid})
    if not member or member.get("shg_id") != shg["_id"]:
        raise HTTPException(404, "SHG member not found in your SHG")

    updates: dict[str, Any] = {}
    if name is not None:
        clean_name = name.strip()
        if len(clean_name) < 2:
            raise HTTPException(422, "Member name must be at least 2 characters")
        updates["name"] = clean_name
    if phone is not None:
        updates["phone"] = normalize_indian_phone(phone)
    if shg_role is not None:
        role_upper = shg_role.strip().upper()
        if role_upper not in ALLOWED_SHG_ROLES:
            raise HTTPException(422, f"Invalid SHG role. Must be one of: {', '.join(sorted(ALLOWED_SHG_ROLES))}")
        updates["shg_role"] = role_upper
        updates["can_verify"] = role_upper in ("COORDINATOR", "VERIFIER", "SECRETARY")
        updates["can_manage_members"] = role_upper == "COORDINATOR"
    if notes is not None:
        updates["notes"] = notes.strip() or None

    if not updates:
        return _serialize(member)

    now = datetime.now(timezone.utc)
    updates["updated_at"] = now
    try:
        updated = d.shg_members.find_one_and_update(
            {"_id": mid, "shg_id": shg["_id"]},
            {"$set": updates},
            return_document=ReturnDocument.AFTER,
        )
    except DuplicateKeyError:
        raise HTTPException(409, "Another member in this SHG already uses this phone number")

    record_shg_activity(
        d,
        shg_id=shg["_id"],
        village_id=shg.get("village_id"),
        action_type="MEMBER_UPDATED",
        target_type="MEMBER",
        target_id=mid,
        target_label=f"{updated.get('name')} ({updated.get('member_code')})",
        actor=verifier,
        previous_state=f"{member.get('name')} ({member.get('shg_role')})",
        new_state=f"{updated.get('name')} ({updated.get('shg_role')})",
        reason="Permitted member fields updated",
        now=now,
    )
    return _serialize(updated)


def set_shg_member_status(
    d: Database,
    verifier: dict[str, Any],
    member_id: str,
    *,
    active: bool,
    reason: Optional[str] = None,
) -> dict[str, Any]:
    if not can_manage_shg_members(verifier):
        raise HTTPException(403, "You are not authorized to change SHG member status")

    shg = resolve_shg_for_verifier(d, verifier)
    mid = parse_entity_id(member_id)
    member = d.shg_members.find_one({"_id": mid})
    if not member or member.get("shg_id") != shg["_id"]:
        raise HTTPException(404, "SHG member not found in your SHG")

    if not active and member.get("user_id") == verifier["_id"]:
        raise HTTPException(409, "You cannot deactivate your own SHG coordinator account")

    target_status = "ACTIVE" if active else "INACTIVE"
    prev_status = member.get("status", "ACTIVE")
    if prev_status == target_status:
        raise HTTPException(409, f"Member is already {target_status}")

    clean_reason = (reason or "").strip()
    if not active and len(clean_reason) < 3:
        raise HTTPException(422, "A reason (at least 3 characters) is required to deactivate a member")

    now = datetime.now(timezone.utc)
    updated = d.shg_members.find_one_and_update(
        {"_id": mid, "shg_id": shg["_id"]},
        {"$set": {"status": target_status, "deactivation_reason": None if active else clean_reason, "updated_at": now}},
        return_document=ReturnDocument.AFTER,
    )

    record_shg_activity(
        d,
        shg_id=shg["_id"],
        village_id=shg.get("village_id"),
        action_type="MEMBER_REACTIVATED" if active else "MEMBER_DEACTIVATED",
        target_type="MEMBER",
        target_id=mid,
        target_label=f"{member.get('name')} ({member.get('member_code')})",
        actor=verifier,
        previous_state=prev_status,
        new_state=target_status,
        reason=clean_reason or "Member status updated",
        now=now,
    )
    return _serialize(updated)


def get_shg_member_activity(d: Database, verifier: dict[str, Any], member_id: str) -> dict[str, Any]:
    shg = resolve_shg_for_verifier(d, verifier)
    mid = parse_entity_id(member_id)
    member = d.shg_members.find_one({"_id": mid})
    if not member or member.get("shg_id") != shg["_id"]:
        raise HTTPException(404, "SHG member not found in your SHG")

    logs: list[dict[str, Any]] = []
    for row in d.shg_activity_logs.find({"shg_id": shg["_id"], "target_id": str(mid) if isinstance(mid, ObjectId) else mid}).sort("timestamp", -1).limit(30):
        logs.append(_serialize(row))

    if member.get("user_id") is not None:
        for vrow in d.verification_audit_logs.find({"verifier_id": member["user_id"]}).sort("timestamp", -1).limit(30):
            s = _serialize(vrow)
            s["action_type"] = s.get("action")
            s["target_label"] = f"{s.get('family_name')} ({s.get('family_code')})"
            logs.append(s)

    logs.sort(key=lambda x: str(x.get("timestamp") or ""), reverse=True)
    return {
        "member": _serialize(member),
        "activity": logs[:40],
    }


def list_shg_audit_logs(
    d: Database,
    verifier: dict[str, Any],
    *,
    action_type: Optional[str] = None,
    search: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    page: int = 1,
    page_size: int = 25,
) -> dict[str, Any]:
    """Return unified, immutable SHG audit logs scoped to the verifier's authorized village/SHG."""
    scope = get_verifier_village_scope(verifier)
    shg = None
    try:
        shg = resolve_shg_for_verifier(d, verifier)
    except HTTPException:
        shg = None

    v_query: dict[str, Any] = {}
    s_query: dict[str, Any] = {}
    if scope is not None:
        v_query["village_id"] = {"$in": scope}
        s_query["village_id"] = {"$in": scope}
    elif shg is not None:
        s_query["shg_id"] = shg["_id"]

    combined: list[dict[str, Any]] = []
    for row in d.verification_audit_logs.find(v_query):
        combined.append({
            "id": f"ver-{row['_id']}",
            "action_type": row.get("action"),
            "target_type": "FAMILY",
            "target_id": str(row["family_id"]) if isinstance(row.get("family_id"), ObjectId) else row.get("family_id"),
            "target_label": f"{row.get('family_name') or 'Family'} ({row.get('family_code') or ''})",
            "household_code": row.get("household_code"),
            "village_name": row.get("village_name"),
            "actor_name": row.get("verifier_name") or "Verifier",
            "actor_role": row.get("verifier_role") or "SHG",
            "previous_state": row.get("previous_status"),
            "new_state": row.get("new_status"),
            "reason": row.get("reason"),
            "timestamp": row.get("timestamp"),
        })

    for row in d.shg_activity_logs.find(s_query):
        combined.append({
            "id": f"shg-{row['_id']}",
            "action_type": row.get("action_type"),
            "target_type": row.get("target_type"),
            "target_id": str(row["target_id"]) if isinstance(row.get("target_id"), ObjectId) else row.get("target_id"),
            "target_label": row.get("target_label") or "SHG",
            "household_code": None,
            "village_name": shg.get("village_name") if shg else None,
            "actor_name": row.get("actor_name") or "Verifier",
            "actor_role": row.get("actor_role") or "SHG",
            "previous_state": row.get("previous_state"),
            "new_state": row.get("new_state"),
            "reason": row.get("reason"),
            "timestamp": row.get("timestamp"),
        })

    if action_type and action_type != "ALL":
        target_act = action_type.upper()
        combined = [c for c in combined if str(c.get("action_type", "")).upper() == target_act]

    if search and search.strip():
        needle = search.strip().lower()
        combined = [
            c for c in combined
            if needle in str(c.get("target_label") or "").lower()
            or needle in str(c.get("actor_name") or "").lower()
            or needle in str(c.get("reason") or "").lower()
            or needle in str(c.get("household_code") or "").lower()
        ]

    if date_from or date_to:
        filtered = []
        for c in combined:
            ts = c.get("timestamp")
            if not isinstance(ts, datetime):
                continue
            day = ts.strftime("%Y-%m-%d")
            if date_from and day < date_from:
                continue
            if date_to and day > date_to:
                continue
            filtered.append(c)
        combined = filtered

    combined.sort(key=lambda c: c["timestamp"].isoformat() if isinstance(c.get("timestamp"), datetime) else str(c.get("timestamp") or ""), reverse=True)
    total = len(combined)
    start = max(0, (page - 1) * page_size)
    sliced = combined[start : start + page_size]
    return {
        "items": sliced,
        "total": total,
        "page": page,
        "page_size": page_size,
    }


def get_shg_reports(
    d: Database,
    verifier: dict[str, Any],
    *,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    village_id: Optional[str] = None,
) -> dict[str, Any]:
    """Compute real analytics and trends within the verifier's authorized scope."""
    scope = get_verifier_village_scope(verifier)
    hh_query: dict[str, Any] = {}
    audit_query: dict[str, Any] = {}

    if village_id:
        vf = parse_entity_id(village_id)
        if scope is not None and vf not in scope:
            return {
                "summary": {
                    "total_families": 0,
                    "verified_count": 0,
                    "pending_count": 0,
                    "needs_correction_count": 0,
                    "rejected_count": 0,
                    "revoked_count": 0,
                    "active_shg_members": 0,
                    "total_decisions_in_range": 0,
                },
                "monthly_trends": [],
                "verification_by_date": [],
                "member_activity": [],
            }
        hh_query["village_id"] = vf
        audit_query["village_id"] = vf
    elif scope is not None:
        hh_query["village_id"] = {"$in": scope}
        audit_query["village_id"] = {"$in": scope}

    hh_ids = [h["_id"] for h in d.households.find(hh_query, {"_id": 1})]
    fam_query: dict[str, Any] = {"is_active": True}
    if hh_query:
        fam_query["household_id"] = {"$in": hh_ids}

    families = list(d.families.find(fam_query, {"_id": 1, "verification_status": 1, "created_at": 1}))
    summary = {
        "total_families": len(families),
        "verified_count": sum(1 for f in families if f.get("verification_status") == "VERIFIED"),
        "pending_count": sum(1 for f in families if f.get("verification_status") in ("PENDING", "UNDER_REVIEW")),
        "needs_correction_count": sum(1 for f in families if f.get("verification_status") in ("NEEDS_CORRECTION", "NEEDS_REVIEW")),
        "rejected_count": sum(1 for f in families if f.get("verification_status") == "REJECTED"),
        "revoked_count": sum(1 for f in families if f.get("verification_status") == "REVOKED"),
        "active_shg_members": 0,
        "total_decisions_in_range": 0,
    }

    try:
        shg = resolve_shg_for_verifier(d, verifier)
        summary["active_shg_members"] = len(list(d.shg_members.find({"shg_id": shg["_id"], "status": "ACTIVE"}, {"_id": 1})))
    except HTTPException:
        pass

    logs = list(d.verification_audit_logs.find(audit_query).sort("timestamp", -1))
    filtered_logs: list[dict[str, Any]] = []
    for r in logs:
        ts = r.get("timestamp")
        if date_from or date_to:
            if not isinstance(ts, datetime):
                continue
            day = ts.strftime("%Y-%m-%d")
            if date_from and day < date_from:
                continue
            if date_to and day > date_to:
                continue
        filtered_logs.append(r)

    summary["total_decisions_in_range"] = len(filtered_logs)

    by_date: dict[str, int] = {}
    monthly: dict[str, dict[str, Any]] = {}
    by_member: dict[str, dict[str, Any]] = {}

    for r in filtered_logs:
        ts = r.get("timestamp")
        act = r.get("action", "")
        if isinstance(ts, datetime):
            day = ts.strftime("%Y-%m-%d")
            month = ts.strftime("%Y-%m")
            by_date[day] = by_date.get(day, 0) + 1
            m_bucket = monthly.setdefault(month, {"month": month, "verified": 0, "rejected": 0, "revoked": 0, "correction": 0, "total": 0})
            m_bucket["total"] += 1
            if act in ("VERIFIED", "REVERIFIED"):
                m_bucket["verified"] += 1
            elif act == "REJECTED":
                m_bucket["rejected"] += 1
            elif act == "REVOKED":
                m_bucket["revoked"] += 1
            elif act == "NEEDS_CORRECTION":
                m_bucket["correction"] += 1

        v_name = r.get("verifier_name") or "Verifier"
        v_key = str(r.get("verifier_id") or v_name)
        mb = by_member.setdefault(v_key, {
            "verifier_name": v_name,
            "verifier_role": r.get("verifier_role") or "SHG",
            "total_actions": 0,
            "verified": 0,
            "rejected": 0,
            "revoked": 0,
        })
        mb["total_actions"] += 1
        if act in ("VERIFIED", "REVERIFIED"):
            mb["verified"] += 1
        elif act == "REJECTED":
            mb["rejected"] += 1
        elif act == "REVOKED":
            mb["revoked"] += 1

    return {
        "summary": summary,
        "monthly_trends": [monthly[k] for k in sorted(monthly.keys(), reverse=True)],
        "verification_by_date": [{"date": k, "count": by_date[k]} for k in sorted(by_date.keys(), reverse=True)[:30]],
        "member_activity": sorted(by_member.values(), key=lambda x: x["total_actions"], reverse=True),
    }


def export_shg_reports_csv(
    d: Database,
    verifier: dict[str, Any],
    *,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    village_id: Optional[str] = None,
) -> str:
    report = get_shg_reports(d, verifier, date_from=date_from, date_to=date_to, village_id=village_id)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Section", "Metric / Period", "Value / Verified", "Rejected", "Revoked", "Correction", "Total"])
    s = report["summary"]
    writer.writerow(["Summary", "Total Families", s["total_families"], "", "", "", ""])
    writer.writerow(["Summary", "Verified Families", s["verified_count"], "", "", "", ""])
    writer.writerow(["Summary", "Pending Applications", s["pending_count"], "", "", "", ""])
    writer.writerow(["Summary", "Needs Correction", s["needs_correction_count"], "", "", "", ""])
    writer.writerow(["Summary", "Rejected Applications", s["rejected_count"], "", "", "", ""])
    writer.writerow(["Summary", "Revoked Verifications", s["revoked_count"], "", "", "", ""])
    writer.writerow(["Summary", "Active SHG Members", s["active_shg_members"], "", "", "", ""])
    for m in report["monthly_trends"]:
        writer.writerow(["Monthly Trend", m["month"], m["verified"], m["rejected"], m["revoked"], m["correction"], m["total"]])
    for ma in report["member_activity"]:
        writer.writerow(["Member Activity", f"{ma['verifier_name']} ({ma['verifier_role']})", ma["verified"], ma["rejected"], ma["revoked"], "", ma["total_actions"]])
    return buf.getvalue()
