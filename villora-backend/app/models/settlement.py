"""Payment, Delivery, LedgerEntry, and Notification models."""
from __future__ import annotations

import hashlib
import hmac
import secrets
from datetime import datetime
from typing import Any, Optional, Union

from pydantic import BaseModel, Field, model_validator

from .common import (
    ComplaintStatus,
    DeliveryStatus,
    EntityId,
    MongoModel,
    PaymentStatus,
    utc_now,
)


class PaymentTx(BaseModel):
    """Immutable financial transaction event within a Payment record."""

    event: str = Field(..., min_length=1, max_length=40)
    amount: float = Field(..., ge=0.0)
    idempotency_key: str = Field(..., min_length=1, max_length=128)
    note: Optional[str] = Field(default=None, max_length=250)
    timestamp: datetime = Field(default_factory=utc_now)


class PaymentContract(BaseModel):
    """Canonical Payment contract: { id, order_line_id, hold_amount, charged_amount, refunded_amount, status }."""

    id: str
    order_line_id: str
    hold_amount: float
    charged_amount: float
    refunded_amount: float
    status: str


class PaymentDoc(MongoModel):
    """Payment hold, charge, and refund ledger for an OrderLine.

    Note: Payments may be simulated for hackathon/demo environments; MongoDB itself is not an escrow provider.
    """

    id: Optional[EntityId] = Field(default=None, alias="_id")
    order_line_id: EntityId
    pool_id: Optional[EntityId] = None
    household_id: Optional[EntityId] = None
    family_id: Optional[EntityId] = None
    hold_amount: float = Field(..., ge=0.0)
    charged_amount: float = Field(default=0.0, ge=0.0)
    refunded_amount: float = Field(default=0.0, ge=0.0)
    status: PaymentStatus = Field(default=PaymentStatus.HELD)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)
    transactions: list[PaymentTx] = Field(default_factory=list)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _validate_balances(self) -> "PaymentDoc":
        if self.charged_amount > self.hold_amount + 1e-6:
            raise ValueError("charged_amount cannot exceed hold_amount")
        if self.refunded_amount > self.hold_amount + 1e-6:
            raise ValueError("refunded_amount cannot exceed hold_amount")
        if self.charged_amount + self.refunded_amount > self.hold_amount + 0.02:
            raise ValueError("charged_amount + refunded_amount cannot exceed hold_amount")
        return self

    def to_contract(self) -> PaymentContract:
        return PaymentContract(
            id=str(self.id),
            order_line_id=str(self.order_line_id),
            hold_amount=self.hold_amount,
            charged_amount=self.charged_amount,
            refunded_amount=self.refunded_amount,
            status=self.status if isinstance(self.status, str) else self.status.value,
        )


def hash_pickup_otp(otp: str, salt: Optional[str] = None) -> str:
    """Hash a pickup OTP with a per-delivery random salt. Plain OTPs are never stored."""
    if not otp or not otp.strip():
        raise ValueError("OTP must not be empty")
    used_salt = salt or secrets.token_hex(16)
    digest = hashlib.sha256(f"{used_salt}:{otp.strip()}".encode("utf-8")).hexdigest()
    return f"{used_salt}${digest}"


def verify_pickup_otp(otp: str, stored_hash: str) -> bool:
    """Constant-time verification of a pickup OTP against `salt$sha256`."""
    if not otp or "$" not in stored_hash:
        return False
    salt, expected_digest = stored_hash.split("$", 1)
    actual_digest = hashlib.sha256(f"{salt}:{otp.strip()}".encode("utf-8")).hexdigest()
    return hmac.compare_digest(actual_digest, expected_digest)


class DeliveryDoc(MongoModel):
    """Physical delivery and OTP-verified collection record."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    pool_id: EntityId
    supplier_id: EntityId
    award_id: Optional[EntityId] = None
    order_line_id: EntityId
    delivery_status: DeliveryStatus = Field(default=DeliveryStatus.PENDING)
    delivery_location: Optional[str] = Field(default=None, max_length=300)
    expected_delivery_at: Optional[datetime] = None
    delivered_at: Optional[datetime] = None
    pickup_otp_hash: Optional[str] = Field(default=None, min_length=32, max_length=128)
    otp_expires_at: Optional[datetime] = None
    otp_attempts: int = Field(default=0, ge=0)
    otp_locked_until: Optional[datetime] = None
    otp_last_attempt_at: Optional[datetime] = None
    otp_verified_at: Optional[datetime] = None
    otp_verified_by: Optional[EntityId] = None
    complaint_status: ComplaintStatus = Field(default=ComplaintStatus.NONE)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class LedgerEntryDoc(MongoModel):
    """Tamper-evident hash-chained public ledger entry.

    Preserves existing fields (`seq`, `etype`, `payload`, `ts`, `prev`, `hash`)
    while adding optional relational links (`related_pool_id`, `related_order_id`, `related_payment_id`).
    """

    id: Optional[EntityId] = Field(default=None, alias="_id")
    seq: int = Field(..., ge=1)
    etype: str = Field(..., min_length=1, max_length=64)
    payload: dict[str, Any] = Field(default_factory=dict)
    ts: Union[float, datetime]
    prev: str = Field(..., min_length=1, max_length=128)
    hash: str = Field(..., min_length=64, max_length=128)
    related_pool_id: Optional[EntityId] = None
    related_order_id: Optional[EntityId] = None
    related_payment_id: Optional[EntityId] = None


class NotificationDoc(MongoModel):
    """Ephemeral user notification with TTL expiration support."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    user_id: EntityId
    channel: str = Field(default="in_app", max_length=32)
    title: str = Field(..., min_length=1, max_length=160)
    message: str = Field(..., min_length=1, max_length=1000)
    is_read: bool = Field(default=False)
    created_at: datetime = Field(default_factory=utc_now)
    expires_at: datetime
