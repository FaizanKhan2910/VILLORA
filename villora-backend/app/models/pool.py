"""Pool and OrderLine models + canonical API contracts."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional, Union

from pydantic import BaseModel, Field, model_validator

from .common import EntityId, MongoModel, OrderStatus, PoolState, PriceTier, utc_now


class PoolContract(BaseModel):
    """Canonical Pool contract shared between backend and frontend."""

    id: Union[int, str]
    product_id: Union[int, str]
    cluster_id: Union[int, str]
    state: str
    opens_at: Optional[datetime] = None
    closes_at: Optional[datetime] = None
    total_qty: float = 0
    households: int = 0
    shop_price: float
    current_unit_price: Optional[float] = None
    next_tier_qty: Optional[float] = None
    next_tier_price: Optional[float] = None


class PoolExtensionEntry(BaseModel):
    """Audit entry for every pool collection deadline extension."""

    previous_deadline: Optional[datetime] = None
    new_deadline: datetime
    supplier_id: EntityId
    reason: str = Field(..., min_length=2, max_length=500)
    timestamp: datetime = Field(default_factory=utc_now)


class PoolDoc(MongoModel):
    """Collective demand pool for a single product + brand within a geographical cluster.

    Demand totals (`total_qty`, `households`) are aggregated dynamically from live OrderLines
    rather than mutated in place on every order write.
    """

    id: Optional[EntityId] = Field(default=None, alias="_id")
    product_id: EntityId
    supplier_id: Optional[EntityId] = None
    supplier_product_id: Optional[EntityId] = None
    created_by_supplier: bool = Field(default=False)
    brand: Optional[str] = Field(default=None, max_length=100)
    cluster_id: Optional[EntityId] = None
    village_id: Optional[EntityId] = None
    village: str = Field(..., min_length=1, max_length=120)
    quantity_unit: Optional[str] = Field(default=None, max_length=32)
    state: str = Field(default="open")
    opens_at: datetime = Field(default_factory=utc_now)
    closes_at: Optional[datetime] = None
    collection_duration_days: Optional[int] = Field(default=None, ge=1, le=60)
    additional_collection_days: int = Field(default=0, ge=0, le=30)
    additional_collection_applied: bool = Field(default=False)
    max_extension_count: int = Field(default=2, ge=0, le=10)
    extension_count: int = Field(default=0, ge=0)
    max_extension_deadline: Optional[datetime] = None
    expected_delivery_hours: Optional[int] = Field(default=None, ge=1, le=720)
    expected_delivery_at: Optional[datetime] = None
    decision_deadline: Optional[datetime] = None
    target_reached_at: Optional[datetime] = None
    supplier_decision: Optional[str] = Field(default=None, max_length=40)
    supplier_decision_at: Optional[datetime] = None
    cancellation_reason: Optional[str] = Field(default=None, max_length=500)
    instructions: Optional[str] = Field(default=None, max_length=1000)
    delivery_stage: Optional[str] = Field(default=None, max_length=40)
    extensions: list[PoolExtensionEntry] = Field(default_factory=list)
    shop_price: float = Field(..., gt=0)
    tiers: list[PriceTier] = Field(default_factory=list)
    minimum_demand: float = Field(default=0, ge=0)
    maximum_demand: Optional[float] = Field(default=None, gt=0)
    awarded_supplier_id: Optional[EntityId] = None
    award: Optional[dict[str, Any]] = None
    parent_offering_id: Optional[EntityId] = None
    aggregation_group_id: Optional[EntityId] = None
    is_area_instance: bool = Field(default=False)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _validate_window_and_tiers(self) -> "PoolDoc":
        if self.closes_at and self.closes_at <= self.opens_at:
            raise ValueError("closes_at must be after opens_at")
        if self.maximum_demand is not None and self.maximum_demand < self.minimum_demand:
            raise ValueError("maximum_demand must be >= minimum_demand")
        normalized = self.state.strip().upper()
        valid_states = {s.value for s in PoolState}
        if normalized not in valid_states:
            raise ValueError(f"Invalid pool state: {self.state!r}")
        return self


class PoolOfferingDoc(MongoModel):
    """Common parent pool offering linking independent area-wise pool instances.

    Stores shared product/supplier/pricing configuration and target villages,
    plus an aggregation_group_id for future cross-village demand aggregation.
    """

    id: Optional[EntityId] = Field(default=None, alias="_id")
    supplier_id: EntityId
    supplier_product_id: EntityId
    product_id: EntityId
    product_name: str = Field(..., min_length=1, max_length=160)
    brand: str = Field(default="Standard", max_length=100)
    quantity_unit: str = Field(default="unit", max_length=32)
    shop_price: float = Field(..., gt=0)
    tiers: list[PriceTier] = Field(default_factory=list)
    minimum_demand: float = Field(default=0, ge=0)
    maximum_demand: Optional[float] = Field(default=None, gt=0)
    collection_duration_days: int = Field(default=3, ge=1, le=60)
    additional_collection_days: int = Field(default=0, ge=0, le=30)
    max_extension_count: int = Field(default=2, ge=0, le=10)
    expected_delivery_hours: int = Field(default=24, ge=1, le=720)
    instructions: Optional[str] = Field(default=None, max_length=1000)
    target_villages: list[str] = Field(default_factory=list)
    area_pool_ids: list[EntityId] = Field(default_factory=list)
    aggregation_group_id: Optional[EntityId] = None
    status: str = Field(default="ACTIVE")
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class OrderLineContract(BaseModel):
    """Canonical OrderLine contract: { id, pool_id, household_id, qty, limit_price, hold_amount, status }."""

    id: str
    pool_id: Union[int, str]
    household_id: Union[int, str]
    qty: float
    limit_price: float
    hold_amount: float
    status: str


class OrderLineDoc(MongoModel):
    """Individual family's order within a pool.

    Preserves legacy fields (`hold`, `charged`, `refunded`, `status`, `created_at`) while
    adding `family_id`, `user_id`, `unit`, `updated_at` and `to_contract()`.
    """

    id: Optional[EntityId] = Field(default=None, alias="_id")
    pool_id: EntityId
    household_id: EntityId
    family_id: Optional[EntityId] = None
    user_id: Optional[EntityId] = None
    qty: float = Field(..., gt=0)
    unit: Optional[str] = Field(default=None, max_length=32)
    limit_price: float = Field(..., gt=0)
    hold: float = Field(..., ge=0)
    charged: float = Field(default=0.0, ge=0)
    refunded: float = Field(default=0.0, ge=0)
    status: OrderStatus = Field(default=OrderStatus.HELD)
    created_at: Union[float, datetime] = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _validate_amounts(self) -> "OrderLineDoc":
        expected_hold = round(self.qty * self.limit_price, 2)
        if self.hold <= 0:
            self.hold = expected_hold
        if self.charged > self.hold + 1e-6:
            raise ValueError("charged amount cannot exceed hold amount")
        if self.charged + self.refunded > self.hold + 0.02:
            raise ValueError("charged + refunded cannot exceed hold amount")
        return self

    def to_contract(self) -> OrderLineContract:
        return OrderLineContract(
            id=str(self.id),
            pool_id=str(self.pool_id) if not isinstance(self.pool_id, int) else self.pool_id,
            household_id=str(self.household_id) if not isinstance(self.household_id, int) else self.household_id,
            qty=self.qty,
            limit_price=self.limit_price,
            hold_amount=self.hold,
            status=self.status if isinstance(self.status, str) else self.status.value,
        )
