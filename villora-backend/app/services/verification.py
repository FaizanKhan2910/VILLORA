"""Community & captain/admin family verification workflow service."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException
from pymongo.database import Database

from .. import ledger
from ..auth import parse_entity_id
from ..models import VerificationAuditEntry, VerificationStatus
from .onboarding import _serialize, _serialize_public_household


def list_pending_verifications(d: Database) -> list[dict[str, Any]]:
    """Return pending / under-review / correction-requested family registrations for verifiers."""
    statuses = [
        VerificationStatus.PENDING.value,
        VerificationStatus.UNDER_REVIEW.value,
        VerificationStatus.NEEDS_CORRECTION.value,
        VerificationStatus.NEEDS_REVIEW.value,
    ]
    families = list(d.families.find({"verification_status": {"$in": statuses}, "is_active": True}).sort("created_at", 1))
    if not families:
        return []

    hh_ids = list({f["household_id"] for f in families if f.get("household_id") is not None})
    user_ids = list({f["primary_contact_user_id"] for f in families if f.get("primary_contact_user_id") is not None})

    hh_map = {h["_id"]: h for h in d.households.find({"_id": {"$in": hh_ids}})}
    user_map = {u["_id"]: u for u in d.users.find({"_id": {"$in": user_ids}}, {"password_hash": 0})}

    # Count how many families exist at each household so verifiers can spot multi-family houses
    hh_counts: dict[Any, int] = {}
    for row in d.families.aggregate([
        {"$match": {"household_id": {"$in": hh_ids}, "is_active": True}},
        {"$group": {"_id": "$household_id", "count": {"$sum": 1}}},
    ]):
        hh_counts[row["_id"]] = row["count"]

    results = []
    for f in families:
        hh = hh_map.get(f["household_id"])
        contact = user_map.get(f["primary_contact_user_id"])
        item = _serialize(f)
        item["household"] = _serialize_public_household(hh)
        item["sibling_family_count"] = hh_counts.get(f["household_id"], 1)
        item["primary_contact"] = {
            "id": str(contact["_id"]) if contact and isinstance(contact["_id"], ObjectId) else (contact["_id"] if contact else None),
            "name": contact.get("name") if contact else None,
            "phone": contact.get("phone") if contact else None,
        }
        results.append(item)
    return results


def decide_verification(
    d: Database,
    verifier: dict[str, Any],
    *,
    family_id: Any,
    decision: VerificationStatus,
    notes: Optional[str] = None,
    method: str = "CAPTAIN_REVIEW",
) -> dict[str, Any]:
    role = verifier.get("role")
    is_authorized = role in ("CAPTAIN", "ADMIN") or (
        role == "GRAM_SEVAK" and verifier.get("is_authorized_verifier") is True
    )
    if not is_authorized:
        raise HTTPException(403, "Unauthorized verifier account")

    fid = parse_entity_id(family_id)
    fam = d.families.find_one({"_id": fid})
    if not fam:
        raise HTTPException(404, "Family registration not found")

    if fam.get("primary_contact_user_id") == verifier["_id"] and role != "ADMIN":
        raise HTTPException(403, "You cannot approve or verify your own family registration")

    now = datetime.now(timezone.utc)
    audit = VerificationAuditEntry(
        status=decision,
        actor_id=verifier["_id"],
        actor_role=role,
        method=method,
        notes=notes.strip() if notes else None,
        timestamp=now,
    ).model_dump()

    update_fields: dict[str, Any] = {
        "verification_status": decision.value,
        "verification_notes": notes.strip() if notes else None,
        "updated_at": now,
    }
    if decision == VerificationStatus.VERIFIED:
        update_fields["verified_by"] = verifier["_id"]
        update_fields["verified_at"] = now

    d.families.update_one(
        {"_id": fam["_id"]},
        {"$set": update_fields, "$push": {"verification_history": audit}},
    )

    if decision == VerificationStatus.VERIFIED:
        d.households.update_one(
            {"_id": fam["household_id"], "verification_status": {"$ne": "VERIFIED"}},
            {"$set": {"verification_status": "VERIFIED", "verified_by": verifier["_id"], "verified_at": now}},
        )

    title_map = {
        VerificationStatus.VERIFIED: "Family verified!",
        VerificationStatus.REJECTED: "Family registration rejected",
        VerificationStatus.NEEDS_CORRECTION: "Correction requested for family registration",
    }
    msg_map = {
        VerificationStatus.VERIFIED: f"Your family {fam['family_name']} ({fam['family_code']}) is now verified for collective purchasing.",
        VerificationStatus.REJECTED: f"Your family registration was rejected. Reason: {notes or 'Please contact your village captain.'}",
        VerificationStatus.NEEDS_CORRECTION: f"Please update your family details: {notes or 'Additional verification info needed.'}",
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
        f"family_{decision.value.lower()}",
        {"family_id": str(fam["_id"]), "family_code": fam["family_code"], "verifier_id": str(verifier["_id"])},
    )

    updated = d.families.find_one({"_id": fam["_id"]})
    return _serialize(updated)
