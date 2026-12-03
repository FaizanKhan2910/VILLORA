"""API routes for auth, registration, household/family onboarding, verification, and villager dashboard."""
from __future__ import annotations

import os
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from . import auth, db, ledger
from .models import UserDoc, UserRole, VerificationStatus
from .services import catalog, dashboard, onboarding, verification

router = APIRouter(prefix="/api", tags=["onboarding-and-dashboard"])


# ---------- Request Schemas ----------

class RegisterPhoneIn(BaseModel):
    phone: str
    preferred_language: str = Field(default="kn", pattern=r"^(kn|te|hi|en)$")


class VerifyOtpIn(BaseModel):
    phone: str
    otp: str = Field(..., min_length=4, max_length=8)
    purpose: str = Field(default="register", pattern=r"^(register|login)$")
    preferred_language: str = Field(default="kn", pattern=r"^(kn|te|hi|en)$")
    account_type: str = Field(default="VILLAGER", pattern=r"^(VILLAGER|SUPPLIER|SHG_LEADER)$")


class LoginPhoneIn(BaseModel):
    phone: str


class ProfileIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    preferred_language: str = Field(default="kn", pattern=r"^(kn|te|hi|en)$")
    email: Optional[str] = None
    profile_photo: Optional[str] = None
    village_id: Optional[Any] = None
    ward: Optional[str] = None


class VillageRequestIn(BaseModel):
    village_name: str = Field(..., min_length=2, max_length=120)
    district: str = Field(..., min_length=2, max_length=100)
    state: str = Field(default="Karnataka", min_length=2, max_length=100)
    pincode: Optional[str] = Field(default=None, pattern=r"^\d{6}$")


class HouseholdCreateIn(BaseModel):
    village_id: Any
    address: str = Field(..., min_length=3, max_length=300)
    head_of_household: Optional[str] = None
    landmark_description: Optional[str] = None
    coordinates: Optional[dict[str, float]] = None


class HouseholdJoinIn(BaseModel):
    household_id: Any
    relationship_note: Optional[str] = None


class FamilyCreateIn(BaseModel):
    household_id: Any
    family_name: str = Field(..., min_length=2, max_length=120)
    member_count: int = Field(default=1, ge=1, le=30)
    member_names: list[str] = Field(default_factory=list, max_length=30)
    shg_vouching_reference: Optional[str] = None
    verification_evidence: Optional[str] = None


class FamilyJoinIn(BaseModel):
    family_code: str = Field(..., min_length=4, max_length=40)
    relationship: str = Field(..., min_length=2, max_length=60)


class MemberDecisionIn(BaseModel):
    approve: bool = True


class VerificationDecisionIn(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=500)
    method: str = Field(default="CAPTAIN_REVIEW", max_length=64)


class RevokeVerificationIn(BaseModel):
    reason: str = Field(..., min_length=3, max_length=500)
    category: str = Field(default="OTHER", max_length=64)


class JoinPoolIn(BaseModel):
    qty: float = Field(..., gt=0)
    limit_price: Optional[float] = Field(default=None, gt=0)


# ---------- Auth Routes ----------

@router.post("/auth/register")
def auth_register(body: RegisterPhoneIn, d: Database = Depends(db.get_db)):
    auth.check_rate_limit("register:global", max_calls=30, window_seconds=60)
    phone = auth.normalize_indian_phone(body.phone)
    if d.users.find_one({"phone": phone}, {"_id": 1}):
        raise HTTPException(409, "Mobile number is already registered. Please login instead.")
    challenge = auth.create_otp_challenge(d, phone, purpose="register")
    return {"ok": True, "action": "verify_otp", **challenge}


@router.post("/auth/login")
def auth_login(body: LoginPhoneIn, d: Database = Depends(db.get_db)):
    phone = auth.normalize_indian_phone(body.phone)
    user = d.users.find_one({"phone": phone}, {"_id": 1, "is_active": 1})
    if not user and os.environ.get("DEV", "1") == "1" and phone in auth.DEMO_SUPPLIER_USERS:
        demo_doc = dict(auth.DEMO_SUPPLIER_USERS[phone])
        d.users.update_one({"_id": demo_doc["_id"]}, {"$set": {k: v for k, v in demo_doc.items() if k != "_id"}}, upsert=True)
        user = d.users.find_one({"phone": phone}, {"_id": 1, "is_active": 1})
    if not user:
        raise HTTPException(404, "Mobile number not registered. Please register first.")
    if not user.get("is_active", True):
        raise HTTPException(403, "User account is inactive")
    challenge = auth.create_otp_challenge(d, phone, purpose="login")
    return {"ok": True, "action": "verify_otp", **challenge}


@router.post("/auth/verify-otp")
def auth_verify_otp(body: VerifyOtpIn, d: Database = Depends(db.get_db)):
    phone = auth.normalize_indian_phone(body.phone)
    auth.verify_otp_challenge(d, phone, body.otp, purpose=body.purpose)
    now = datetime.now(timezone.utc)

    user = d.users.find_one({"phone": phone})
    if body.purpose == "register":
        if user:
            raise HTTPException(409, "Mobile number is already registered. Please login instead.")
        is_supplier_acct = body.account_type == "SUPPLIER"
        is_leader_acct = body.account_type == "SHG_LEADER"
        role_val = UserRole.SUPPLIER if is_supplier_acct else (UserRole.CAPTAIN if is_leader_acct else UserRole.VILLAGER)
        roles_val = [UserRole.SUPPLIER, UserRole.VILLAGER] if is_supplier_acct else ([UserRole.CAPTAIN] if is_leader_acct else [UserRole.VILLAGER])
        name_val = "New Supplier" if is_supplier_acct else ("SHG Leader" if is_leader_acct else "New Villager")
        u_doc = UserDoc(
            name=name_val,
            phone=phone,
            role=role_val,
            roles=roles_val,
            preferred_language=body.preferred_language,
            is_active=True,
            is_phone_verified=True,
            last_login_at=now,
        ).to_mongo()
        if is_leader_acct:
            u_doc["is_authorized_verifier"] = True
            u_doc["can_revoke"] = True
        try:
            uid = d.users.insert_one(u_doc).inserted_id
        except DuplicateKeyError:
            raise HTTPException(409, "Mobile number is already registered. Please login instead.")
        user = d.users.find_one({"_id": uid})
    else:
        if not user:
            raise HTTPException(404, "User account not found")
        d.users.update_one({"_id": user["_id"]}, {"$set": {"is_phone_verified": True, "last_login_at": now}})
        user = d.users.find_one({"_id": user["_id"]})

    token = auth.create_access_token(user["_id"], user.get("role", "VILLAGER"))
    status = onboarding.get_registration_status(d, user)
    return {"token": token, **status}


@router.post("/auth/logout")
def auth_logout(
    authorization: Optional[str] = Header(default=None),
    d: Database = Depends(db.get_db),
):
    token = auth._extract_bearer(authorization)
    if token:
        try:
            payload = auth.decode_access_token(token)
            exp = datetime.fromtimestamp(int(payload.get("exp", time.time())), tz=timezone.utc)
            d.revoked_tokens.update_one(
                {"jti": payload["jti"]},
                {"$set": {"jti": payload["jti"], "expires_at": exp}},
                upsert=True,
            )
        except HTTPException:
            pass
    return {"ok": True}


@router.get("/auth/me")
def auth_me(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    return onboarding.get_registration_status(d, user)


# ---------- Registration & Onboarding Routes ----------

@router.get("/registration/status")
def registration_status(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    return onboarding.get_registration_status(d, user)


@router.post("/registration/profile")
def registration_profile(
    body: ProfileIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    updated = onboarding.update_profile_and_village(
        d,
        user,
        name=body.name,
        preferred_language=body.preferred_language,
        email=body.email,
        profile_photo=body.profile_photo,
        village_id=body.village_id,
        ward=body.ward,
    )
    return {"user": updated}


@router.get("/villages")
def list_villages(state: Optional[str] = None, district: Optional[str] = None, d: Database = Depends(db.get_db)):
    query: dict[str, Any] = {"is_active": True}
    if state:
        query["state"] = state
    if district:
        query["district"] = district
    return [onboarding._serialize(v) for v in d.villages.find(query).sort("name", 1)]


@router.post("/villages/requests")
def request_add_village(
    body: VillageRequestIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    now = datetime.now(timezone.utc)
    doc = {
        "village_name": body.village_name.strip(),
        "district": body.district.strip(),
        "state": body.state.strip(),
        "pincode": body.pincode,
        "requested_by": user["_id"],
        "status": "PENDING",
        "created_at": now,
    }
    res = d.village_requests.insert_one(doc)
    return {"id": str(res.inserted_id), "status": "PENDING"}


@router.get("/households/search")
def search_households(q: str, user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    return onboarding.search_households(d, q)


@router.post("/households")
def create_household(
    body: HouseholdCreateIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return onboarding.create_household(
        d,
        user,
        village_id=body.village_id,
        address=body.address,
        head_of_household=body.head_of_household,
        landmark_description=body.landmark_description,
        coordinates=body.coordinates,
    )


@router.post("/households/join-request")
def join_household(
    body: HouseholdJoinIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return onboarding.request_join_household(d, user, body.household_id, body.relationship_note)


@router.post("/families")
def create_family(
    body: FamilyCreateIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return onboarding.create_family(
        d,
        user,
        household_id=body.household_id,
        family_name=body.family_name,
        member_count=body.member_count,
        member_names=body.member_names,
        shg_vouching_reference=body.shg_vouching_reference,
        verification_evidence=body.verification_evidence,
    )


@router.post("/families/join-request")
def join_family(
    body: FamilyJoinIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return onboarding.request_join_family(d, user, family_code=body.family_code, relationship=body.relationship)


@router.post("/families/{family_id}/members/{request_id}/approve")
def decide_member_request(
    family_id: str,
    request_id: str,
    body: MemberDecisionIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return onboarding.approve_family_member_request(
        d, user, family_id=family_id, request_id=request_id, approve=body.approve
    )


@router.get("/families/me")
def get_my_family(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    fam = onboarding.find_user_family(d, user["_id"])
    if not fam:
        raise HTTPException(404, "No family registered for this user")
    return onboarding._serialize(fam)


# ---------- Verification Routes ----------

@router.get("/verification/status")
def verification_status(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    fam = onboarding.find_user_family(d, user["_id"])
    return {
        "dashboard_state": onboarding.compute_dashboard_state(user, fam),
        "family": onboarding._serialize(fam),
    }


@router.get("/verification/pending")
def verification_pending(
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.list_pending_verifications(d, verifier)


@router.get("/verification/overview")
def verification_overview(
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.get_shg_overview(d, verifier)


@router.get("/verification/families")
def verification_families(
    status: Optional[str] = None,
    search: Optional[str] = None,
    village_id: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    sort_order: str = "oldest",
    page: int = 1,
    page_size: int = 20,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.list_families_filtered(
        d,
        verifier,
        status=status,
        search=search,
        village_id=village_id,
        date_from=date_from,
        date_to=date_to,
        sort_order=sort_order,
        page=max(1, page),
        page_size=min(100, max(1, page_size)),
    )


@router.get("/verification/families/{family_id}")
def verification_family_detail(
    family_id: str,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.get_family_verification_detail(d, verifier, family_id)


@router.get("/verification/history")
def verification_history(
    action: Optional[str] = None,
    family_code: Optional[str] = None,
    village_id: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    page: int = 1,
    page_size: int = 25,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.list_verification_history(
        d,
        verifier,
        action=action,
        family_code=family_code,
        village_id=village_id,
        date_from=date_from,
        date_to=date_to,
        page=max(1, page),
        page_size=min(100, max(1, page_size)),
    )


@router.get("/verification/activity")
def verification_activity(
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.get_verifier_activity(d, verifier)


@router.post("/verification/{family_id}/revoke")
def verification_revoke(
    family_id: str,
    body: RevokeVerificationIn,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.revoke_verification(
        d, verifier, family_id=family_id, reason=body.reason, category=body.category
    )


@router.post("/verification/{family_id}/approve")
def verification_approve(
    family_id: str,
    body: VerificationDecisionIn = VerificationDecisionIn(),
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.decide_verification(
        d, verifier, family_id=family_id, decision=VerificationStatus.VERIFIED, notes=body.notes, method=body.method
    )


@router.post("/verification/{family_id}/reject")
def verification_reject(
    family_id: str,
    body: VerificationDecisionIn,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.decide_verification(
        d, verifier, family_id=family_id, decision=VerificationStatus.REJECTED, notes=body.notes, method=body.method
    )


@router.post("/verification/{family_id}/request-correction")
def verification_request_correction(
    family_id: str,
    body: VerificationDecisionIn,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return verification.decide_verification(
        d,
        verifier,
        family_id=family_id,
        decision=VerificationStatus.NEEDS_CORRECTION,
        notes=body.notes,
        method=body.method,
    )


# ---------- Villager Dashboard Routes ----------

@router.get("/villager/dashboard")
def villager_dashboard(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    return dashboard.get_villager_dashboard(d, user)


@router.get("/villager/pools")
def villager_pools(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    return dashboard.list_villager_pools(d, user.get("village_name"))


@router.post("/villager/pools/{pool_id}/join")
def villager_join_pool(
    pool_id: str,
    body: JoinPoolIn,
    idempotency_key_header: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    idem = idempotency_key_header if isinstance(idempotency_key_header, str) else None
    return catalog.join_pool_for_verified_family(
        d,
        user=user,
        pool_id=pool_id,
        qty=body.qty,
        limit_price=body.limit_price,
        idempotency_key=idem,
    )


@router.get("/villager/orders")
def villager_orders(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    fam = onboarding.find_user_family(d, user["_id"])
    if onboarding.compute_dashboard_state(user, fam) != "FAMILY_VERIFIED":
        return []
    return dashboard.list_family_orders(d, user, fam)


@router.get("/villager/savings")
def villager_savings(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    fam = onboarding.find_user_family(d, user["_id"])
    if onboarding.compute_dashboard_state(user, fam) != "FAMILY_VERIFIED":
        return {"total_savings": 0.0, "monthly_savings": 0.0, "completed_orders": 0, "by_product": []}
    orders = dashboard.list_family_orders(d, user, fam)
    return dashboard.compute_family_savings(orders)


@router.get("/villager/family")
def villager_family(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    return onboarding.get_registration_status(d, user)


@router.get("/villager/notifications")
def villager_notifications(user: dict[str, Any] = Depends(auth.get_current_user), d: Database = Depends(db.get_db)):
    return [
        onboarding._serialize(n)
        for n in d.notifications.find({"user_id": user["_id"]}).sort("created_at", -1).limit(30)
    ]


@router.post("/villager/notifications/{notif_id}/read")
def mark_notification_read(
    notif_id: str,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    nid = auth.parse_entity_id(notif_id)
    d.notifications.update_one({"_id": nid, "user_id": user["_id"]}, {"$set": {"is_read": True}})
    return {"ok": True}
