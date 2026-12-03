"""Sealed commit-reveal Bid and Award models."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional, Union

from pydantic import BaseModel, Field, model_validator

from .common import BidStatus, EntityId, MongoModel, utc_now


class BidDoc(MongoModel):
    """Supplier's sealed commit-reveal bid for a pool."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    pool_id: EntityId
    supplier_id: EntityId
    commit_hash: str = Field(..., min_length=32, max_length=128)
    committed_at: Union[int, datetime]
    revealed_at: Optional[datetime] = None
    reveal: Optional[dict[str, Any]] = None
    delivery_fee: float = Field(default=0.0, ge=0.0)
    status: BidStatus = Field(default=BidStatus.COMMITTED)
    valid: bool = Field(default=False)
    disqualification_reason: Optional[str] = Field(default=None, max_length=250)
    penalty_applied: bool = Field(default=False)

    @model_validator(mode="after")
    def _sync_reveal_fields(self) -> "BidDoc":
        if self.reveal is not None and "delivery_fee" in self.reveal:
            self.delivery_fee = float(self.reveal["delivery_fee"])
        if self.valid and self.status == BidStatus.COMMITTED:
            self.status = BidStatus.REVEALED
        return self


class AwardContract(BaseModel):
    """Canonical Award contract: { id, pool_id, bid_id, final_qty, unit_price, delivery_fee, effective_unit_price }."""

    id: str
    pool_id: Union[int, str]
    bid_id: str
    final_qty: float
    unit_price: float
    delivery_fee: float
    effective_unit_price: float


class AwardDoc(MongoModel):
    """Winning supplier award for a pool."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    pool_id: EntityId
    bid_id: EntityId
    supplier_id: EntityId
    supplier_name: Optional[str] = Field(default=None, max_length=160)
    final_qty: float = Field(..., gt=0)
    unit_price: float = Field(..., gt=0)
    delivery_fee: float = Field(default=0.0, ge=0.0)
    effective_unit_price: float = Field(..., gt=0)
    total_amount: Optional[float] = Field(default=None, gt=0)
    awarded_at: datetime = Field(default_factory=utc_now)
    created_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _compute_total(self) -> "AwardDoc":
        if self.total_amount is None:
            self.total_amount = round(self.final_qty * self.effective_unit_price, 2)
        return self

    def to_contract(self) -> AwardContract:
        return AwardContract(
            id=str(self.id),
            pool_id=str(self.pool_id) if not isinstance(self.pool_id, int) else self.pool_id,
            bid_id=str(self.bid_id),
            final_qty=self.final_qty,
            unit_price=self.unit_price,
            delivery_fee=self.delivery_fee,
            effective_unit_price=self.effective_unit_price,
        )
