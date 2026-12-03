"""Community & SHG / Captain / Admin family verification workflow service."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.database import Database

from .. import ledger
from ..auth import (
    can_revoke_verification,
    get_verifier_village_scope,
    is_authorized_verifier,
    parse_entity_id,
)
from ..models import VerificationAuditEntry, VerificationStatus
from .onboarding import _serialize, _serialize_public_household

PENDING_STATUSES = [
    VerificationStatus.PENDING.value,
    VerificationStatus.UNDER_REVIEW.value,
    VerificationStatus.NEEDS_CORRECTION.value,
    VerificationStatus.NEEDS_REVIEW.value,
]

REVIEWABLE_STATUSES = [
    VerificationStatus.PENDING.value,
    VerificationStatus.UNDER_REVIEW.value,
    VerificationStatus.NEEDS_CORRECTION.value,
    VerificationStatus.NEEDS_REVIEW.value,
    VerificationStatus.REJECTED.value,
    VerificationStatus.REVOKED.value,
]


def _scoped_household_ids(d: Database, verifier: dict[str, Any], village_filter: Optional[Any] = None) -> Optional[list[Any]]:
    """Return allowed household_ids for the verifier's village scope, or None if unrestricted."""
    scope = get_verifier_village_scope(verifier)
    if village_filter is not None and village_filter != "":
        vf = parse_entity_id(village_filter)
        if scope is not None and vf not in scope:
            return []
        hh_rows = list(d.households.find({"village_id": vf}, {"_id": 1}))
        return [h["_id"] for h in hh_rows]
    if scope is None:
        return None
    if not scope:
        return []
    hh_rows = list(d.households.find({"village_id": {"$in": scope}}, {"_id": 1}))
    return [h["_id"] for h in hh_rows]


def _assert_family_in_scope(d: Database, verifier: dict[str, Any], fam: dict[str, Any]) -> dict[str, Any]:
    hh = d.households.find_one({"_id": fam.get("household_id")})
    scope = get_verifier_village_scope(verifier)
    if scope is not None:
        hh_vid = hh.get("village_id") if hh else None
        if hh_vid not in scope:
            raise HTTPException(403, "You are not authorized to access families outside your assigned village")
    return hh or {}


def _enrich_families(d: Database, families: list[dict[str, Any]]) -> list[dict[str, Any]]:
    if not families:
        return []
    hh_ids = list({f["household_id"] for f in families if f.get("household_id") is not None})
    user_ids = list({f["primary_contact_user_id"] for f in families if f.get("primary_contact_user_id") is not None})

    hh_map = {h["_id"]: h for h in d.households.find({"_id": {"$in": hh_ids}})}
    user_map = {u["_id"]: u for u in d.users.find({"_id": {"$in": user_ids}}, {"password_hash": 0})}
    village_ids = list({h["village_id"] for h in hh_map.values() if h.get("village_id") is not None})
    village_map = {v["_id"]: v for v in d.villages.find({"_id": {"$in": village_ids}})}

    # Sibling families at the same physical household (non-sensitive identifiers only)
    siblings_by_hh: dict[Any, list[dict[str, Any]]] = {}
    for s in d.families.find(
        {"household_id": {"$in": hh_ids}, "is_active": True},
        {"_id": 1, "household_id": 1, "family_code": 1, "family_name": 1, "verification_status": 1},
    ):
        siblings_by_hh.setdefault(s["household_id"], []).append({
            "id": str(s["_id"]) if isinstance(s["_id"], ObjectId) else s["_id"],
            "family_code": s.get("family_code"),
            "family_name": s.get("family_name"),
            "verification_status": s.get("verification_status"),
        })

    now = datetime.now(timezone.utc)
    results = []
    for f in families:
        hh = hh_map.get(f["household_id"])
        vil = village_map.get(hh.get("village_id")) if hh else None
        contact = user_map.get(f["primary_contact_user_id"])
        siblings = siblings_by_hh.get(f["household_id"], [])
        fid_str = str(f["_id"]) if isinstance(f["_id"], ObjectId) else f["_id"]
        other_siblings = [s for s in siblings if s["id"] != fid_str]

        created_at = f.get("created_at")
        hours_pending = None
        if isinstance(created_at, datetime):
            c_aware = created_at if created_at.tzinfo else created_at.replace(tzinfo=timezone.utc)
            hours_pending = round(max(0.0, (now - c_aware).total_seconds() / 3600.0), 1)

        item = _serialize(f)
        item["household"] = _serialize_public_household(hh)
        item["village"] = _serialize(vil)
        item["sibling_family_count"] = len(siblings) or 1
        item["sibling_families"] = other_siblings
        item["hours_pending"] = hours_pending
        item["primary_contact"] = {
            "id": str(contact["_id"]) if contact and isinstance(contact["_id"], ObjectId) else (contact["_id"] if contact else None),
            "name": contact.get("name") if contact else None,
            "phone": contact.get("phone") if contact else None,
        }
        results.append(item)
    return results


def list_pending_verifications(d: Database, verifier: Optional[dict[str, Any]] = None) -> list[dict[str, Any]]:
    """Return pending / under-review / correction-requested family registrations within verifier scope."""
    query: dict[str, Any] = {"verification_status": {"$in": PENDING_STATUSES}, "is_active": True}
    if verifier is not None:
        allowed_hh = _scoped_household_ids(d, verifier)
        if allowed_hh is not None:
            query["household_id"] = {"$in": allowed_hh}
    families = list(d.families.find(query).sort("created_at", 1))
    return _enrich_families(d, families)


def list_families_filtered(
    d: Database,
    verifier: dict[str, Any],
    *,
    status: Optional[str] = None,
    search: Optional[str] = None,
    village_id: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    sort_order: str = "oldest",
    page: int = 1,
    page_size: int = 20,
) -> dict[str, Any]:
    """List families in verifier's scope with status, search, village filter, date filter, sort, and pagination."""
    query: dict[str, Any] = {"is_active": True}
    if status == "PENDING_GROUP":
        query["verification_status"] = {"$in": PENDING_STATUSES}
    elif status and status.upper() != "ALL":
        query["verification_status"] = status.upper()

    allowed_hh = _scoped_household_ids(d, verifier, village_id)
    if allowed_hh is not None:
        query["household_id"] = {"$in": allowed_hh}

    if search and search.strip():
        q = search.strip()
        matching_hh_ids = [
            h["_id"]
            for h in d.households.find(
                {
                    "$or": [
                        {"household_code": {"$regex": q, "$options": "i"}},
                        {"name": {"$regex": q, "$options": "i"}},
                        {"head_of_household": {"$regex": q, "$options": "i"}},
                    ]
                },
                {"_id": 1},
            )
        ]
        matching_user_ids = [
            u["_id"]
            for u in d.users.find(
                {
                    "$or": [
                        {"name": {"$regex": q, "$options": "i"}},
                        {"phone": {"$regex": q, "$options": "i"}},
                    ]
                },
                {"_id": 1},
            )
        ]
        or_clauses: list[dict[str, Any]] = [
            {"family_name": {"$regex": q, "$options": "i"}},
            {"family_code": {"$regex": q, "$options": "i"}},
        ]
        if matching_hh_ids:
            or_clauses.append({"household_id": {"$in": matching_hh_ids}})
        if matching_user_ids:
            or_clauses.append({"primary_contact_user_id": {"$in": matching_user_ids}})
        query["$or"] = or_clauses

    direction = -1 if sort_order == "newest" else 1
    all_matches = list(d.families.find(query).sort("created_at", direction))

    if date_from or date_to:
        date_filtered = []
        for f in all_matches:
            ts = f.get("verified_at") or f.get("updated_at") or f.get("created_at")
            if not isinstance(ts, datetime):
                continue
            day = ts.strftime("%Y-%m-%d")
            if date_from and day < date_from:
                continue
            if date_to and day > date_to:
                continue
            date_filtered.append(f)
        all_matches = date_filtered

    total = len(all_matches)
    start = max(0, (page - 1) * page_size)
    sliced = all_matches[start : start + page_size]
    return {
        "items": _enrich_families(d, sliced),
        "total": total,
        "page": page,
        "page_size": page_size,
    }


def get_family_verification_detail(d: Database, verifier: dict[str, Any], family_id: Any) -> dict[str, Any]:
    fid = parse_entity_id(family_id)
    fam = d.families.find_one({"_id": fid})
    if not fam:
        raise HTTPException(404, "Family registration not found")
    _assert_family_in_scope(d, verifier, fam)

    enriched = _enrich_families(d, [fam])[0]
    members = [_serialize(m) for m in d.household_members.find({"family_id": fam["_id"]})]
    audit_logs = [
        _serialize(log)
        for log in d.verification_audit_logs.find({"family_id": fam["_id"]}).sort("timestamp", -1)
    ]
    enriched["members"] = members
    enriched["audit_logs"] = audit_logs
    enriched["can_revoke"] = can_revoke_verification(verifier) and fam.get("verification_status") == VerificationStatus.VERIFIED.value
    return enriched


def _record_audit_log(
    d: Database,
    *,
    fam: dict[str, Any],
    hh: dict[str, Any],
    verifier: dict[str, Any],
    action: str,
    previous_status: str,
    new_status: str,
    reason: Optional[str],
    method: str,
    now: datetime,
) -> None:
    d.verification_audit_logs.insert_one({
        "family_id": fam["_id"],
        "family_code": fam.get("family_code"),
        "family_name": fam.get("family_name"),
        "household_id": fam.get("household_id"),
        "household_code": hh.get("household_code") or f"HH-{fam.get('household_id')}",
        "village_id": hh.get("village_id"),
        "village_name": hh.get("village"),
        "verifier_id": verifier["_id"],
        "verifier_name": verifier.get("name"),
        "verifier_role": verifier.get("role"),
        "action": action,
        "previous_status": previous_status,
        "new_status": new_status,
        "reason": reason,
        "method": method,
        "timestamp": now,
    })


def decide_verification(
    d: Database,
    verifier: dict[str, Any],
    *,
    family_id: Any,
    decision: VerificationStatus,
    notes: Optional[str] = None,
    method: str = "CAPTAIN_REVIEW",
) -> dict[str, Any]:
    if not is_authorized_verifier(verifier):
        raise HTTPException(403, "Unauthorized verifier account")

    fid = parse_entity_id(family_id)
    fam = d.families.find_one({"_id": fid})
    if not fam:
        raise HTTPException(404, "Family registration not found")

    hh = _assert_family_in_scope(d, verifier, fam)

    if fam.get("primary_contact_user_id") == verifier["_id"] and verifier.get("role") != "ADMIN":
        raise HTTPException(403, "You cannot approve or verify your own family registration")

    clean_notes = notes.strip() if notes else None
    if decision in (VerificationStatus.REJECTED, VerificationStatus.NEEDS_CORRECTION) and not clean_notes:
        raise HTTPException(422, f"A reason/note is required when setting status to {decision.value}")

    prev_status = fam.get("verification_status", VerificationStatus.PENDING.value)
    if prev_status == decision.value:
        raise HTTPException(409, f"Family is already {decision.value}")

    if prev_status not in REVIEWABLE_STATUSES:
        raise HTTPException(409, f"Cannot transition family from {prev_status} to {decision.value}")

    now = datetime.now(timezone.utc)
    is_reverification = decision == VerificationStatus.VERIFIED and prev_status in (
        VerificationStatus.REJECTED.value,
        VerificationStatus.REVOKED.value,
        VerificationStatus.NEEDS_CORRECTION.value,
        VerificationStatus.NEEDS_REVIEW.value,
    )
    action_label = "REVERIFIED" if is_reverification else decision.value

    audit = VerificationAuditEntry(
        status=decision,
        actor_id=verifier["_id"],
        actor_role=verifier.get("role"),
        method=method,
        notes=clean_notes,
        timestamp=now,
    ).model_dump()

    update_fields: dict[str, Any] = {
        "verification_status": decision.value,
        "verification_notes": clean_notes,
        "updated_at": now,
    }
    if decision == VerificationStatus.VERIFIED:
        update_fields["verified_by"] = verifier["_id"]
        update_fields["verified_at"] = now

    updated = d.families.find_one_and_update(
        {"_id": fam["_id"], "verification_status": prev_status},
        {"$set": update_fields, "$push": {"verification_history": audit}},
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(409, "Verification state changed concurrently; please refresh and try again")

    if decision == VerificationStatus.VERIFIED:
        d.households.update_one(
            {"_id": fam["household_id"], "verification_status": {"$ne": "VERIFIED"}},
            {"$set": {"verification_status": "VERIFIED", "verified_by": verifier["_id"], "verified_at": now}},
        )

    _record_audit_log(
        d,
        fam=fam,
        hh=hh,
        verifier=verifier,
        action=action_label,
        previous_status=prev_status,
        new_status=decision.value,
        reason=clean_notes,
        method=method,
        now=now,
    )

    title_map = {
        VerificationStatus.VERIFIED: "Family verified!",
        VerificationStatus.REJECTED: "Family registration rejected",
        VerificationStatus.NEEDS_CORRECTION: "Correction requested for family registration",
    }
    msg_map = {
        VerificationStatus.VERIFIED: f"Your family {fam['family_name']} ({fam['family_code']}) is now verified for collective purchasing.",
        VerificationStatus.REJECTED: f"Your family registration was rejected. Reason: {clean_notes or 'Please contact your village captain.'}",
        VerificationStatus.NEEDS_CORRECTION: f"Please update your family details: {clean_notes or 'Additional verification info needed.'}",
    }
    d.notifications.insert_one({
        "user_id": fam["primary_contact_user_id"],
        "channel": "in_app",
        "title": title_map.get(decision, "Family verification update"),
        "message": msg_map.get(decision, f"Status updated to {decision.value}"),
        "is_read": False,
        "created_at": now,
        "expires_at": now + timedelta(days=30),
    })

    ledger.append(
        d,
        f"family_{action_label.lower()}",
        {"family_id": str(fam["_id"]), "family_code": fam["family_code"], "verifier_id": str(verifier["_id"])},
    )

    return _serialize(updated)


def revoke_verification(
    d: Database,
    verifier: dict[str, Any],
    *,
    family_id: Any,
    reason: str,
    category: str = "OTHER",
) -> dict[str, Any]:
    """Revoke an earlier VERIFIED decision without deleting the family or erasing prior history."""
    if not can_revoke_verification(verifier):
        raise HTTPException(403, "You do not have permission to revoke family verifications")

    clean_reason = (reason or "").strip()
    if len(clean_reason) < 3:
        raise HTTPException(422, "A mandatory reason is required to revoke verification")

    fid = parse_entity_id(family_id)
    fam = d.families.find_one({"_id": fid})
    if not fam:
        raise HTTPException(404, "Family registration not found")

    hh = _assert_family_in_scope(d, verifier, fam)
    if fam.get("verification_status") != VerificationStatus.VERIFIED.value:
        raise HTTPException(409, "Only currently VERIFIED families can be revoked")

    now = datetime.now(timezone.utc)
    full_reason = f"[{category}] {clean_reason}" if category else clean_reason
    audit = VerificationAuditEntry(
        status=VerificationStatus.REVOKED,
        actor_id=verifier["_id"],
        actor_role=verifier.get("role"),
        method="REVOCATION",
        notes=full_reason,
        timestamp=now,
    ).model_dump()

    updated = d.families.find_one_and_update(
        {"_id": fam["_id"], "verification_status": VerificationStatus.VERIFIED.value},
        {
            "$set": {
                "verification_status": VerificationStatus.REVOKED.value,
                "verification_notes": full_reason,
                "revoked_by": verifier["_id"],
                "revoked_at": now,
                "updated_at": now,
            },
            "$push": {"verification_history": audit},
        },
        return_document=ReturnDocument.AFTER,
    )
    if not updated:
        raise HTTPException(409, "Family status changed concurrently; please refresh")

    _record_audit_log(
        d,
        fam=fam,
        hh=hh,
        verifier=verifier,
        action="REVOKED",
        previous_status=VerificationStatus.VERIFIED.value,
        new_status=VerificationStatus.REVOKED.value,
        reason=full_reason,
        method="REVOCATION",
        now=now,
    )

    d.notifications.insert_one({
        "user_id": fam["primary_contact_user_id"],
        "channel": "in_app",
        "title": "Family verification revoked",
        "message": f"Your family verification ({fam['family_code']}) was revoked. Reason: {full_reason}",
        "is_read": False,
        "created_at": now,
        "expires_at": now + timedelta(days=30),
    })

    ledger.append(
        d,
        "family_revoked",
        {"family_id": str(fam["_id"]), "family_code": fam["family_code"], "verifier_id": str(verifier["_id"])},
    )

    return _serialize(updated)


def get_shg_overview(d: Database, verifier: dict[str, Any]) -> dict[str, Any]:
    """Compute real overview counts and recent activity within the verifier's authorized scope."""
    query: dict[str, Any] = {"is_active": True}
    allowed_hh = _scoped_household_ids(d, verifier)
    if allowed_hh is not None:
        query["household_id"] = {"$in": allowed_hh}

    families = list(d.families.find(query, {"_id": 1, "verification_status": 1}))
    counts = {
        "total_assigned": len(families),
        "pending_count": 0,
        "needs_review_count": 0,
        "verified_count": 0,
        "rejected_count": 0,
        "revoked_count": 0,
    }
    for f in families:
        st = f.get("verification_status", "PENDING")
        if st in (VerificationStatus.PENDING.value, VerificationStatus.UNDER_REVIEW.value):
            counts["pending_count"] += 1
        elif st in (VerificationStatus.NEEDS_CORRECTION.value, VerificationStatus.NEEDS_REVIEW.value):
            counts["needs_review_count"] += 1
        elif st == VerificationStatus.VERIFIED.value:
            counts["verified_count"] += 1
        elif st == VerificationStatus.REJECTED.value:
            counts["rejected_count"] += 1
        elif st == VerificationStatus.REVOKED.value:
            counts["revoked_count"] += 1

    counts["total_completed"] = counts["verified_count"] + counts["rejected_count"]

    scope = get_verifier_village_scope(verifier)
    audit_query: dict[str, Any] = {}
    if scope is not None:
        audit_query["village_id"] = {"$in": scope}

    recent = [_serialize(r) for r in d.verification_audit_logs.find(audit_query).sort("timestamp", -1).limit(10)]

    by_date: dict[str, int] = {}
    for row in d.verification_audit_logs.find(audit_query, {"timestamp": 1}):
        ts = row.get("timestamp")
        if isinstance(ts, datetime):
            day = ts.strftime("%Y-%m-%d")
            by_date[day] = by_date.get(day, 0) + 1

    # Additional real-DB SHG metrics
    shg_query: dict[str, Any] = {"is_active": True}
    hh_count_query: dict[str, Any] = {}
    pool_query: dict[str, Any] = {"state": {"$in": ["open", "OPEN", "bidding", "BIDDING"]}}
    if scope is not None:
        shg_query["village_id"] = {"$in": scope}
        hh_count_query["village_id"] = {"$in": scope}
        village_names = [v.get("name") for v in d.villages.find({"_id": {"$in": scope}}, {"name": 1}) if v.get("name")]
        if village_names:
            pool_query["village"] = {"$in": village_names}

    shg_docs = list(d.shg_groups.find(shg_query, {"_id": 1}))
    total_shgs = len(shg_docs)
    total_households = len(list(d.households.find(hh_count_query, {"_id": 1})))
    shg_ids = [s["_id"] for s in shg_docs]
    total_active_members = len(list(d.shg_members.find(
        {"shg_id": {"$in": shg_ids}, "status": "ACTIVE"} if shg_ids else {"status": "ACTIVE"},
        {"_id": 1},
    )))

    recent_fam_docs = list(d.families.find(query).sort("created_at", -1).limit(5))
    recent_registrations = _enrich_families(d, recent_fam_docs)

    village_pools = []
    for p in d.pools.find(pool_query).limit(5):
        prod = d.products.find_one({"_id": p.get("product_id")}, {"name_en": 1, "unit": 1}) or {}
        village_pools.append({
            "id": str(p["_id"]) if isinstance(p["_id"], ObjectId) else p["_id"],
            "village": p.get("village"),
            "product": prod.get("name_en") or "Pool",
            "brand": p.get("brand") or "",
            "unit": prod.get("unit") or "unit",
            "state": str(p.get("state", "OPEN")).upper(),
            "shop_price": p.get("shop_price"),
        })

    return {
        **counts,
        "total_shgs": total_shgs,
        "total_households": total_households,
        "total_active_members": total_active_members,
        "can_revoke": can_revoke_verification(verifier),
        "recent_activity": recent,
        "recent_registrations": recent_registrations,
        "village_pools": village_pools,
        "activity_by_date": [{"date": k, "count": v} for k, v in sorted(by_date.items(), reverse=True)[:14]],
    }


def list_verification_history(
    d: Database,
    verifier: dict[str, Any],
    *,
    action: Optional[str] = None,
    family_code: Optional[str] = None,
    village_id: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    page: int = 1,
    page_size: int = 25,
) -> dict[str, Any]:
    query: dict[str, Any] = {}
    scope = get_verifier_village_scope(verifier)
    if village_id:
        vf = parse_entity_id(village_id)
        if scope is not None and vf not in scope:
            return {"items": [], "total": 0, "page": page, "page_size": page_size}
        query["village_id"] = vf
    elif scope is not None:
        query["village_id"] = {"$in": scope}

    if action and action != "ALL":
        query["action"] = action.upper()
    if family_code and family_code.strip():
        q = family_code.strip()
        query["$or"] = [
            {"family_code": {"$regex": q, "$options": "i"}},
            {"family_name": {"$regex": q, "$options": "i"}},
        ]

    all_rows = list(d.verification_audit_logs.find(query).sort("timestamp", -1))
    if date_from or date_to:
        filtered = []
        for r in all_rows:
            ts = r.get("timestamp")
            if not isinstance(ts, datetime):
                continue
            day = ts.strftime("%Y-%m-%d")
            if date_from and day < date_from:
                continue
            if date_to and day > date_to:
                continue
            filtered.append(r)
        all_rows = filtered

    total = len(all_rows)
    start = max(0, (page - 1) * page_size)
    sliced = all_rows[start : start + page_size]
    return {
        "items": [_serialize(r) for r in sliced],
        "total": total,
        "page": page,
        "page_size": page_size,
    }


def get_verifier_activity(d: Database, verifier: dict[str, Any]) -> dict[str, Any]:
    """Return activity metrics for the authenticated verifier only."""
    my_logs = list(d.verification_audit_logs.find({"verifier_id": verifier["_id"]}).sort("timestamp", -1))
    stats = {
        "total_reviewed": len(my_logs),
        "verified_count": 0,
        "reverified_count": 0,
        "rejected_count": 0,
        "revoked_count": 0,
        "correction_count": 0,
    }
    by_date: dict[str, int] = {}
    for r in my_logs:
        act = r.get("action")
        if act == "VERIFIED":
            stats["verified_count"] += 1
        elif act == "REVERIFIED":
            stats["reverified_count"] += 1
        elif act == "REJECTED":
            stats["rejected_count"] += 1
        elif act == "REVOKED":
            stats["revoked_count"] += 1
        elif act == "NEEDS_CORRECTION":
            stats["correction_count"] += 1
        ts = r.get("timestamp")
        if isinstance(ts, datetime):
            day = ts.strftime("%Y-%m-%d")
            by_date[day] = by_date.get(day, 0) + 1

    overview = get_shg_overview(d, verifier)
    return {
        **stats,
        "currently_verified_in_scope": overview["verified_count"],
        "pending_in_scope": overview["pending_count"] + overview["needs_review_count"],
        "activity_by_date": [{"date": k, "count": v} for k, v in sorted(by_date.items(), reverse=True)[:14]],
        "recent_actions": [_serialize(r) for r in my_logs[:15]],
    }
