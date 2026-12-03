"""Authentication, Indian phone normalization, simulated OTP challenges, and RBAC dependencies."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import Depends, Header, HTTPException
from pymongo.database import Database

from . import db

_INDIAN_MOBILE_RE = re.compile(r"^(?:\+91|91|0)?([6-9]\d{9})$")
_RATE_BUCKETS: dict[str, deque[float]] = defaultdict(deque)

OTP_EXPIRY_SECONDS = 300
OTP_MAX_ATTEMPTS = 5
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days

DEMO_SUPPLIER_USERS: dict[str, dict[str, Any]] = {
    "+919000000005": {"_id": 4, "name": "Tumkur Mill", "phone": "+919000000005", "role": "SUPPLIER", "supplier_id": 2, "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "is_active": True, "is_phone_verified": True},
    "+919000000006": {"_id": 5, "name": "Ravi Co", "phone": "+919000000006", "role": "SUPPLIER", "supplier_id": 1, "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "is_active": True, "is_phone_verified": True},
}


MIN_AUTH_SECRET_LENGTH = 32
_INSECURE_AUTH_SECRETS = {
    "villora-halli-santhe-dev-secret-change-in-prod",
    "secret",
    "changeme",
    "change-me",
    "dev-secret",
    "test-secret",
    "default",
}


def validate_auth_secret() -> bytes:
    """Validate that AUTH_SECRET is set and meets minimum security requirements."""
    raw = os.environ.get("AUTH_SECRET", "").strip()
    if not raw:
        raise RuntimeError(
            "AUTH_SECRET environment variable is required and cannot be empty. "
            "Set a cryptographically random secret of at least 32 characters."
        )
    if len(raw) < MIN_AUTH_SECRET_LENGTH or raw.lower() in _INSECURE_AUTH_SECRETS or "change-in-prod" in raw.lower():
        raise RuntimeError(
            f"AUTH_SECRET is insecure: must be at least {MIN_AUTH_SECRET_LENGTH} characters "
            "and must not be a default or placeholder value."
        )
    return raw.encode("utf-8")


def _auth_secret() -> bytes:
    return validate_auth_secret()


def normalize_indian_phone(raw: str) -> str:
    """Validate and normalize an Indian mobile number to +91XXXXXXXXXX."""
    cleaned = re.sub(r"[\s\-()]+", "", (raw or "").strip())
    match = _INDIAN_MOBILE_RE.match(cleaned)
    if not match:
        raise HTTPException(422, "Enter a valid 10-digit Indian mobile number starting with 6-9")
    return f"+91{match.group(1)}"


def check_rate_limit(key: str, *, max_calls: int = 10, window_seconds: int = 60) -> None:
    """Simple sliding-window rate limiter for OTP and registration endpoints."""
    if os.environ.get("DISABLE_RATE_LIMIT") == "1":
        return
    now = time.monotonic()
    bucket = _RATE_BUCKETS[key]
    while bucket and now - bucket[0] > window_seconds:
        bucket.popleft()
    if len(bucket) >= max_calls:
        raise HTTPException(429, "Too many requests. Please wait a minute before trying again.")
    bucket.append(now)


def hash_otp(otp: str, salt: Optional[str] = None) -> str:
    used_salt = salt or secrets.token_hex(16)
    digest = hashlib.sha256(f"{used_salt}:{otp.strip()}".encode("utf-8")).hexdigest()
    return f"{used_salt}${digest}"


def verify_otp_hash(otp: str, stored: str) -> bool:
    if not otp or "$" not in stored:
        return False
    salt, expected = stored.split("$", 1)
    actual = hashlib.sha256(f"{salt}:{otp.strip()}".encode("utf-8")).hexdigest()
    return hmac.compare_digest(actual, expected)


def create_otp_challenge(d: Database, phone: str, purpose: str) -> dict[str, Any]:
    """Create a simulated OTP challenge. Never stores plaintext OTP in MongoDB."""
    check_rate_limit(f"otp:{phone}", max_calls=6, window_seconds=120)
    if os.environ.get("DEV", "1") == "1" and phone in DEMO_SUPPLIER_USERS:
        otp = "1234"
    else:
        otp = f"{secrets.randbelow(900000) + 100000}"
    now = datetime.now(timezone.utc)
    expires_at = now + timedelta(seconds=OTP_EXPIRY_SECONDS)
    doc = {
        "phone": phone,
        "purpose": purpose,
        "otp_hash": hash_otp(otp),
        "attempts": 0,
        "max_attempts": OTP_MAX_ATTEMPTS,
        "used": False,
        "created_at": now,
        "expires_at": expires_at,
    }
    res = d.otp_challenges.insert_one(doc)
    out: dict[str, Any] = {
        "challenge_id": str(res.inserted_id),
        "phone": phone,
        "expires_in_seconds": OTP_EXPIRY_SECONDS,
    }
    # Hackathon/demo simulation: expose simulated OTP only when DEV=1 (never stored in DB).
    if os.environ.get("DEV", "1") == "1":
        out["simulated_otp"] = otp
    return out


def verify_otp_challenge(d: Database, phone: str, otp: str, purpose: Optional[str] = None) -> None:
    """Verify OTP against latest active challenge with expiry and attempt limits."""
    if os.environ.get("DEV", "1") == "1" and phone in DEMO_SUPPLIER_USERS and otp.strip() == "1234":
        d.otp_challenges.update_many({"phone": phone, "used": False}, {"$set": {"used": True, "verified_at": datetime.now(timezone.utc)}})
        return
    query: dict[str, Any] = {"phone": phone, "used": False}
    if purpose:
        query["purpose"] = purpose
    challenge = d.otp_challenges.find_one(query, sort=[("created_at", -1)])
    if not challenge:
        raise HTTPException(400, "No active OTP request found. Please request a new OTP.")

    now = datetime.now(timezone.utc)
    expires_at = challenge["expires_at"]
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if now > expires_at:
        raise HTTPException(400, "OTP has expired. Please request a new OTP.")

    if challenge.get("attempts", 0) >= challenge.get("max_attempts", OTP_MAX_ATTEMPTS):
        raise HTTPException(429, "Maximum OTP attempts exceeded. Please request a new OTP.")

    if not verify_otp_hash(otp, challenge["otp_hash"]):
        d.otp_challenges.update_one({"_id": challenge["_id"]}, {"$inc": {"attempts": 1}})
        remaining = max(0, challenge.get("max_attempts", OTP_MAX_ATTEMPTS) - challenge.get("attempts", 0) - 1)
        raise HTTPException(400, f"Invalid OTP. {remaining} attempts remaining.")

    d.otp_challenges.update_one({"_id": challenge["_id"]}, {"$set": {"used": True, "verified_at": now}})


def create_access_token(user_id: Any, role: str) -> str:
    payload = {
        "sub": str(user_id),
        "sub_is_int": isinstance(user_id, int),
        "role": role,
        "jti": secrets.token_hex(12),
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_auth_secret(), body.encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"


def decode_access_token(token: str) -> dict[str, Any]:
    if "." not in token:
        raise HTTPException(401, "Invalid authentication token")
    body, sig = token.split(".", 1)
    expected = hmac.new(_auth_secret(), body.encode("utf-8"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected):
        raise HTTPException(401, "Invalid authentication token")
    padded = body + "=" * (-len(body) % 4)
    try:
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
    except Exception:
        raise HTTPException(401, "Malformed authentication token") from None
    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(401, "Session expired. Please login again.")
    return payload


def parse_entity_id(raw: Any) -> Any:
    if isinstance(raw, int):
        return raw
    if isinstance(raw, str):
        if raw.isdigit():
            return int(raw)
        if ObjectId.is_valid(raw):
            return ObjectId(raw)
    return raw


def sanitize_user(doc: dict[str, Any]) -> dict[str, Any]:
    """Strip sensitive credential fields before returning user data."""
    out = {}
    for k, v in doc.items():
        if k in ("password_hash", "otp_hash"):
            continue
        key = "id" if k == "_id" else k
        out[key] = str(v) if isinstance(v, ObjectId) else v
    return out


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return authorization.strip()


def get_current_user(
    authorization: Optional[str] = Header(default=None),
    d: Database = Depends(db.get_db),
) -> dict[str, Any]:
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(401, "Authentication required")
    payload = decode_access_token(token)
    if d.revoked_tokens.find_one({"jti": payload.get("jti")}):
        raise HTTPException(401, "Session has been logged out")
    uid = int(payload["sub"]) if payload.get("sub_is_int") else parse_entity_id(payload["sub"])
    user = d.users.find_one({"_id": uid})
    if not user or not user.get("is_active", True):
        raise HTTPException(401, "User account not found or inactive")
    return user


def is_authorized_verifier(user: dict[str, Any]) -> bool:
    if not user or not user.get("is_active", True):
        return False
    role = user.get("role")
    if role in ("CAPTAIN", "ADMIN"):
        return True
    if role in ("SHG", "GRAM_SEVAK") and user.get("is_authorized_verifier") is True:
        return True
    return False


def can_revoke_verification(user: dict[str, Any]) -> bool:
    """Only ADMIN, CAPTAIN, or explicitly authorized senior SHG/GRAM_SEVAK with can_revoke=True may revoke."""
    if not is_authorized_verifier(user):
        return False
    role = user.get("role")
    if role in ("ADMIN", "CAPTAIN"):
        return True
    return user.get("can_revoke") is True


def get_verifier_village_scope(user: dict[str, Any]) -> Optional[list[Any]]:
    """Return list of authorized village_ids, or None for unrestricted (ADMIN / legacy global CAPTAIN)."""
    role = user.get("role")
    if role == "ADMIN":
        return None
    assigned = user.get("assigned_village_ids")
    if isinstance(assigned, list) and len(assigned) > 0:
        return [parse_entity_id(v) for v in assigned]
    if user.get("village_id") is not None:
        return [parse_entity_id(user["village_id"])]
    if role == "CAPTAIN":
        return None
    # SHG or GRAM_SEVAK without explicit village assignment has empty scope (data isolation).
    return []


def require_verifier(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Only authorized CAPTAIN, ADMIN, SHG, or formally onboarded GRAM_SEVAK accounts may verify families."""
    if is_authorized_verifier(user):
        return user
    raise HTTPException(403, "Only authorized SHG verifiers, village captains, or administrators can perform verification")


def has_role(user: dict[str, Any], role: str) -> bool:
    target = role.upper()
    if str(user.get("role", "")).upper() == target:
        return True
    roles = user.get("roles") or []
    return any(str(r).upper() == target for r in roles)


def require_supplier(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Only SUPPLIER accounts (including unified villager+supplier accounts) may access supplier dashboard endpoints."""
    if has_role(user, "SUPPLIER") or user.get("supplier_id") is not None:
        return user
    raise HTTPException(403, "Only registered supplier accounts can access the supplier dashboard")


def require_admin(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    """Only ADMIN accounts may access platform administration endpoints."""
    if user.get("is_active", True) and has_role(user, "ADMIN"):
        return user
    raise HTTPException(403, "Only platform administrators can access this resource")
