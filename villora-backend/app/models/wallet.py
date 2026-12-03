"""Household wallet and immutable wallet transaction ledger models."""
from __future__ import annotations

from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP
from enum import Enum
from typing import Any, Optional

from pydantic import Field, model_validator

from .common import EntityId, MongoModel, utc_now


def rupees_to_paise(amount: float | int | str | Decimal) -> int:
    """Convert INR rupees to exact integer paise without floating-point drift."""
    dec = Decimal(str(amount)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    return int((dec * 100).to_integral_value(rounding=ROUND_HALF_UP))


def paise_to_rupees(paise: int) -> float:
    """Convert integer paise to 2-decimal INR rupees for display/API."""
    return float(Decimal(int(paise)) / Decimal(100))


class WalletStatus(str, Enum):
    ACTIVE = "ACTIVE"
    FROZEN = "FROZEN"
    SUSPENDED = "SUSPENDED"


class WalletTxType(str, Enum):
    TOPUP_MANUAL_DEMO = "TOPUP_MANUAL_DEMO"
    RESERVE = "RESERVE"
    CAPTURE = "CAPTURE"
    RELEASE = "RELEASE"
    REFUND = "REFUND"


class WalletTxStatus(str, Enum):
    COMPLETED = "COMPLETED"
    FAILED = "FAILED"
    REVERSED = "REVERSED"


class WalletDoc(MongoModel):
    """One wallet per verified physical household, storing exact integer paise."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    household_id: EntityId
    total_balance_paise: int = Field(default=0, ge=0)
    reserved_balance_paise: int = Field(default=0, ge=0)
    available_balance_paise: int = Field(default=0, ge=0)
    currency: str = Field(default="INR", min_length=3, max_length=8)
    status: WalletStatus = Field(default=WalletStatus.ACTIVE)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _sync_available(self) -> "WalletDoc":
        if self.reserved_balance_paise > self.total_balance_paise:
            raise ValueError("reserved_balance_paise cannot exceed total_balance_paise")
        self.available_balance_paise = self.total_balance_paise - self.reserved_balance_paise
        return self


class WalletTransactionDoc(MongoModel):
    """Immutable ledger entry for every household wallet balance mutation."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    wallet_id: EntityId
    household_id: EntityId
    user_id: Optional[EntityId] = None
    order_id: Optional[EntityId] = None
    pool_id: Optional[EntityId] = None
    type: WalletTxType
    amount_paise: int = Field(..., gt=0)
    status: WalletTxStatus = Field(default=WalletTxStatus.COMPLETED)
    method: str = Field(default="WALLET_INTERNAL", min_length=1, max_length=40)
    is_simulated: bool = Field(default=False)
    reference: Optional[str] = Field(default=None, max_length=128)
    description: str = Field(..., min_length=1, max_length=500)
    idempotency_key: str = Field(..., min_length=1, max_length=160)
    balance_after_total_paise: int = Field(..., ge=0)
    balance_after_reserved_paise: int = Field(..., ge=0)
    balance_after_available_paise: int = Field(..., ge=0)
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=utc_now)
