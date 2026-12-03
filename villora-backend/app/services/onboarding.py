"""Registration, village, household, and family onboarding services."""
from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from .. import db, ledger
from ..auth import normalize_indian_phone, parse_entity_id, sanitize_user
from ..models import FamilyDoc, HouseholdDoc, HouseholdMemberDoc, VerificationStatus


def _serialize(doc: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    if doc is None:
        return None
    out: dict[str, Any] = {}
    for k, v in doc.items():
        if k in ("password_hash", "otp_hash"):
            continue
        key = "id" if k == "_id" else k
        if isinstance(v, ObjectId):
            out[key] = str(v)
        elif isinstance(v, list):
            out[key] = [str(x) if isinstance(x, ObjectId) else _serialize(x) if isinstance(x, dict) else x for x in v]
        elif isinstance(v, dict):
            out[key] = _serialize(v)
        else:
            out[key] = v
    return out


def find_user_family(d: Database, user_id: Any) -> Optional[dict[str, Any]]:
    """Find the active or most recent family where the user is primary contact or member."""
    fam = d.families.find_one(
        {"$or": [{"primary_contact_user_id": user_id}, {"member_user_ids": user_id}], "is_active": True},
        sort=[("created_at", -1)],
    )
    if fam:
        return fam
    return d.families.find_one(
        {"$or": [{"primary_contact_user_id": user_id}, {"member_user_ids": user_id}]},
        sort=[("created_at", -1)],
    )


def compute_dashboard_state(user: Optional[dict[str, Any]], family: Optional[dict[str, Any]]) -> str:
    if not user:
        return "NOT_REGISTERED"
    if not user.get("name") or not user.get("village_id"):
        return "PROFILE_INCOMPLETE"
    if not family:
        return "PROFILE_INCOMPLETE"
    if not family.get("is_active", True):
        return "FAMILY_SUSPENDED"
    status = family.get("verification_status", "PENDING")
    if status == VerificationStatus.VERIFIED.value:
        return "FAMILY_VERIFIED"
    if status in (VerificationStatus.NEEDS_CORRECTION.value, VerificationStatus.NEEDS_REVIEW.value):
        return "FAMILY_NEEDS_CORRECTION"
    if status == VerificationStatus.REJECTED.value:
        return "FAMILY_REJECTED"
    if status == VerificationStatus.REVOKED.value:
        return "FAMILY_REVOKED"
    if status == VerificationStatus.SUSPENDED.value:
        return "FAMILY_SUSPENDED"
    return "FAMILY_PENDING"


def get_registration_status(d: Database, user: dict[str, Any]) -> dict[str, Any]:
    uid = user["_id"]
    family = find_user_family(d, uid)
    household = None
    if family and family.get("household_id") is not None:
        household = d.households.find_one({"_id": family["household_id"]})
    elif user.get("household_id") is not None:
        household = d.households.find_one({"_id": user["household_id"]})

    village = None
    vid = user.get("village_id") or (household.get("village_id") if household else None)
    if vid is not None:
        village = d.villages.find_one({"_id": vid})

    pending_join = d.family_join_requests.find_one({"user_id": uid, "status": "PENDING"})
    sup = d.suppliers.find_one({"_id": user["supplier_id"]}) if user.get("supplier_id") is not None else d.suppliers.find_one({"user_id": uid})
    from .supplier import is_farmer_supplier
    user_out = sanitize_user(user)
    user_out["is_farmer"] = is_farmer_supplier(sup)
    state = compute_dashboard_state(user, family)

    # Determine next step for resume-on-login
    if not user.get("name") or user.get("name") in ("New Villager", "New Supplier"):
        next_step = "PROFILE"
    elif not user.get("village_id"):
        next_step = "VILLAGE"
    elif not household:
        next_step = "HOUSEHOLD"
    elif not family and not pending_join:
        next_step = "FAMILY"
    else:
        next_step = "COMPLETE"

    return {
        "dashboard_state": state,
        "next_step": next_step,
        "user": user_out,
        "supplier": _serialize(sup) if sup else None,
        "village": _serialize(village),
        "household": _serialize_public_household(household) if household else None,
        "family": _serialize(family),
        "pending_family_join_request": _serialize(pending_join),
    }


def _serialize_public_household(h: Optional[dict[str, Any]]) -> Optional[dict[str, Any]]:
    """Return basic household info without exposing other families' private records."""
    if not h:
        return None
    return {
        "id": str(h["_id"]) if isinstance(h["_id"], ObjectId) else h["_id"],
        "household_code": h.get("household_code") or f"HH-{h['_id']}",
        "village_id": str(h["village_id"]) if isinstance(h.get("village_id"), ObjectId) else h.get("village_id"),
        "village": h.get("village"),
        "address": h.get("address"),
        "head_of_household": h.get("head_of_household") or h.get("name"),
        "verification_status": h.get("verification_status", "PENDING"),
    }


def update_profile_and_village(
    d: Database,
    user: dict[str, Any],
    *,
    name: str,
    preferred_language: str,
    email: Optional[str] = None,
    profile_photo: Optional[str] = None,
    village_id: Optional[Any] = None,
    ward: Optional[str] = None,
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    updates: dict[str, Any] = {
        "name": name.strip(),
        "preferred_language": preferred_language,
        "updated_at": now,
    }
    if email is not None:
        updates["email"] = email.strip() or None
    if profile_photo is not None:
        updates["profile_photo"] = profile_photo.strip() or None
    if ward is not None:
        updates["ward"] = ward.strip() or None
    if village_id is not None:
        vid = parse_entity_id(village_id)
        v = d.villages.find_one({"_id": vid, "is_active": True})
        if not v:
            raise HTTPException(404, "Selected village not found")
        updates["village_id"] = v["_id"]
        updates["village_name"] = v["name"]
        updates["cluster_id"] = v["cluster_id"]

    d.users.update_one({"_id": user["_id"]}, {"$set": updates})
    updated = d.users.find_one({"_id": user["_id"]})
    return sanitize_user(updated)


def search_households(d: Database, query_str: str) -> list[dict[str, Any]]:
    """Search households by household_code or contact phone. Never exposes other families' private info."""
    q = (query_str or "").strip()
    if not q:
        return []
    filters: list[dict[str, Any]] = [
        {"household_code": {"$regex": f"^{q}", "$options": "i"}},
    ]
    digits = "".join(ch for ch in q if ch.isdigit())
    if len(digits) >= 10:
        try:
            normalized = normalize_indian_phone(q)
            filters.append({"phone": normalized})
            filters.append({"contact_number": normalized})
        except HTTPException:
            pass
    rows = list(d.households.find({"$or": filters}).limit(10))
    return [_serialize_public_household(r) for r in rows]


def create_household(
    d: Database,
    user: dict[str, Any],
    *,
    village_id: Any,
    address: str,
    head_of_household: Optional[str] = None,
    landmark_description: Optional[str] = None,
    coordinates: Optional[dict[str, float]] = None,
) -> dict[str, Any]:
    vid = parse_entity_id(village_id)
    v = d.villages.find_one({"_id": vid, "is_active": True})
    if not v:
        raise HTTPException(404, "Village not found")

    code = f"HS-HH-{secrets.randbelow(900000) + 100000}"
    hh = HouseholdDoc(
        household_code=code,
        village_id=v["_id"],
        village=v["name"],
        address=address.strip(),
        approximate_location=coordinates,
        head_of_household=(head_of_household or user.get("name") or "").strip(),
        name=(head_of_household or user.get("name") or "").strip(),
        contact_number=user["phone"],
        phone=user["phone"],
        status="active",
        verification_status=VerificationStatus.PENDING,
    )
    doc = hh.to_mongo()
    if landmark_description:
        doc["landmark_description"] = landmark_description.strip()

    try:
        res = d.households.insert_one(doc)
        hh_id = res.inserted_id
    except DuplicateKeyError:
        # User's phone already has a household record; return it instead of duplicating.
        existing = d.households.find_one({"phone": user["phone"]})
        if existing:
            hh_id = existing["_id"]
        else:
            raise HTTPException(409, "A household with this contact already exists")

    d.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"household_id": hh_id, "village_id": v["_id"], "village_name": v["name"], "updated_at": datetime.now(timezone.utc)}},
    )
    created = d.households.find_one({"_id": hh_id})
    return _serialize_public_household(created)


def request_join_household(d: Database, user: dict[str, Any], household_id: Any, relationship_note: Optional[str] = None) -> dict[str, Any]:
    hh_id = parse_entity_id(household_id)
    hh = d.households.find_one({"_id": hh_id})
    if not hh:
        raise HTTPException(404, "Household not found")

    now = datetime.now(timezone.utc)
    d.household_join_requests.update_one(
        {"household_id": hh["_id"], "user_id": user["_id"]},
        {
            "$set": {
                "household_id": hh["_id"],
                "user_id": user["_id"],
                "user_name": user.get("name"),
                "relationship_note": relationship_note,
                "status": "ASSOCIATED",
                "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    d.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"household_id": hh["_id"], "village_id": hh.get("village_id"), "village_name": hh.get("village"), "updated_at": now}},
    )
    return {"household": _serialize_public_household(hh), "status": "ASSOCIATED"}


def create_family(
    d: Database,
    user: dict[str, Any],
    *,
    household_id: Any,
    family_name: str,
    member_count: int = 1,
    member_names: Optional[list[str]] = None,
    shg_vouching_reference: Optional[str] = None,
    verification_evidence: Optional[str] = None,
) -> dict[str, Any]:
    hh_id = parse_entity_id(household_id)
    hh = d.households.find_one({"_id": hh_id})
    if not hh:
        raise HTTPException(404, "Household not found")

    uid = user["_id"]
    # Prevent one user from creating multiple active family accounts to manipulate demand.
    existing_user_fam = d.families.find_one({"primary_contact_user_id": uid, "is_active": True})
    if existing_user_fam:
        raise HTTPException(409, "You already have an active family account")

    cleaned_names = [n.strip() for n in (member_names or []) if isinstance(n, str) and n.strip()]
    effective_count = max(1, member_count, len(cleaned_names))

    family_code = f"HS-FAM-{secrets.randbelow(900000) + 100000}"
    fam = FamilyDoc(
        household_id=hh["_id"],
        family_code=family_code,
        family_name=family_name.strip(),
        primary_contact_user_id=uid,
        member_user_ids=[uid],
        member_names=cleaned_names,
        member_count=effective_count,
        shg_vouching_reference=shg_vouching_reference.strip() if shg_vouching_reference else None,
        verification_status=VerificationStatus.PENDING,
        verification_evidence=verification_evidence.strip() if verification_evidence else None,
    )

    def _op(session):
        try:
            res = d.families.insert_one(fam.to_mongo(), session=session)
        except DuplicateKeyError as exc:
            msg = str(exc)
            if "uniq_active_primary_contact_user" in msg:
                raise HTTPException(409, "You already have an active family account")
            if "uniq_household_family_name" in msg:
                raise HTTPException(409, "A family with this name is already registered at this household")
            raise HTTPException(409, "Duplicate family registration")

        fam_id = res.inserted_id
        if cleaned_names:
            member_docs = [
                HouseholdMemberDoc(
                    family_id=fam_id,
                    user_id=uid if idx == 0 else None,
                    name=member_name,
                    relationship="Primary Contact" if idx == 0 else "Family Member",
                    phone=user.get("phone") if idx == 0 else None,
                    is_primary_contact=(idx == 0),
                ).to_mongo()
                for idx, member_name in enumerate(cleaned_names)
            ]
            d.household_members.insert_many(member_docs, session=session)
        d.users.update_one(
            {"_id": uid},
            {"$set": {"household_id": hh["_id"], "family_id": fam_id, "updated_at": datetime.now(timezone.utc)}},
            session=session,
        )
        return fam_id

    fam_id = db.run_in_transaction(_op)
    ledger.append(d, "family_registered", {"family_id": str(fam_id), "household_id": str(hh["_id"]), "family_code": family_code})
    created = d.families.find_one({"_id": fam_id})
    return _serialize(created)


def request_join_family(
    d: Database,
    user: dict[str, Any],
    *,
    family_code: str,
    relationship: str,
) -> dict[str, Any]:
    uid = user["_id"]
    if d.families.find_one({"$or": [{"primary_contact_user_id": uid}, {"member_user_ids": uid}], "is_active": True}):
        raise HTTPException(409, "You already belong to an active family")

    fam = d.families.find_one({"family_code": family_code.strip().upper()})
    if not fam:
        raise HTTPException(404, "Family code not found")

    now = datetime.now(timezone.utc)
    existing = d.family_join_requests.find_one({"family_id": fam["_id"], "user_id": uid, "status": "PENDING"})
    if existing:
        return _serialize(existing)

    doc = {
        "family_id": fam["_id"],
        "family_code": fam["family_code"],
        "user_id": uid,
        "user_name": user.get("name"),
        "user_phone": user.get("phone"),
        "relationship": relationship.strip(),
        "status": "PENDING",
        "created_at": now,
        "updated_at": now,
    }
    res = d.family_join_requests.insert_one(doc)
    # Notify primary contact
    d.notifications.insert_one({
        "user_id": fam["primary_contact_user_id"],
        "channel": "in_app",
        "title": "New family membership request",
        "message": f"{user.get('name', 'A user')} requested to join {fam['family_name']} ({relationship}).",
        "is_read": False,
        "created_at": now,
        "expires_at": now + timedelta(days=30),
    })
    created = d.family_join_requests.find_one({"_id": res.inserted_id})
    return _serialize(created)


def approve_family_member_request(
    d: Database,
    actor: dict[str, Any],
    *,
    family_id: Any,
    request_id: Any,
    approve: bool = True,
) -> dict[str, Any]:
    """Only the family's primary contact or an authorized verifier (CAPTAIN/ADMIN) can approve membership."""
    fid = parse_entity_id(family_id)
    rid = parse_entity_id(request_id)
    fam = d.families.find_one({"_id": fid})
    if not fam:
        raise HTTPException(404, "Family not found")

    is_primary = fam.get("primary_contact_user_id") == actor["_id"]
    is_verifier = actor.get("role") in ("CAPTAIN", "ADMIN") or (
        actor.get("role") == "GRAM_SEVAK" and actor.get("is_authorized_verifier") is True
    )
    if not (is_primary or is_verifier):
        raise HTTPException(403, "Only the primary family contact or an authorized verifier can approve membership")

    req = d.family_join_requests.find_one({"_id": rid, "family_id": fam["_id"]})
    if not req:
        raise HTTPException(404, "Membership request not found")
    if req["status"] != "PENDING":
        raise HTTPException(409, "Membership request already processed")

    now = datetime.now(timezone.utc)
    new_status = "APPROVED" if approve else "REJECTED"

    def _op(session):
        d.family_join_requests.update_one(
            {"_id": req["_id"]},
            {"$set": {"status": new_status, "reviewed_by": actor["_id"], "updated_at": now}},
            session=session,
        )
        if approve:
            d.families.update_one(
                {"_id": fam["_id"]},
                {"$addToSet": {"member_user_ids": req["user_id"]}, "$inc": {"member_count": 1}, "$set": {"updated_at": now}},
                session=session,
            )
            d.users.update_one(
                {"_id": req["user_id"]},
                {"$set": {"family_id": fam["_id"], "household_id": fam["household_id"], "updated_at": now}},
                session=session,
            )

    db.run_in_transaction(_op)
    return {"status": new_status, "request_id": str(req["_id"])}
