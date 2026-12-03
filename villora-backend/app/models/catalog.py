"""Product catalogue and supplier models."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Optional

from pydantic import BaseModel, Field, model_validator

from .common import (
    EntityId,
    MongoModel,
    SupplierAssignmentStatus,
    Translations,
    VerificationStatus,
    utc_now,
)


class ProductDoc(MongoModel):
    """Catalogue product. Different brands of the same product are distinct entities (e.g., Amul vs Nandini)."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    catalogue_id: Optional[str] = Field(default=None, max_length=64)
    name: Optional[str] = Field(default=None, max_length=160)
    name_en: str = Field(..., min_length=1, max_length=160)
    name_kn: Optional[str] = Field(default=None, max_length=160)
    category: str = Field(default="groceries", min_length=1, max_length=80)
    brand: str = Field(default="Generic", min_length=1, max_length=100)
    description: Optional[str] = Field(default=None, max_length=1000)
    images: list[str] = Field(default_factory=list)
    available_units: list[str] = Field(default_factory=list)
    unit: str = Field(..., min_length=1, max_length=32)
    shop_price: float = Field(..., gt=0)
    price_updated_at: datetime = Field(default_factory=utc_now)
    is_active: bool = Field(default=True)
    translations: Translations = Field(default_factory=Translations)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _sync_fields(self) -> "ProductDoc":
        if not self.name:
            self.name = self.name_en
        if not self.translations.en:
            self.translations.en = self.name_en
        if self.name_kn and not self.translations.kn:
            self.translations.kn = self.name_kn
        if self.unit and self.unit not in self.available_units:
            self.available_units = [self.unit, *self.available_units]
        return self


class SupplierDoc(MongoModel):
    """Marketplace supplier with verified profile, catalogue, and fulfilment tracking."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    user_id: Optional[EntityId] = None
    name: str = Field(..., min_length=1, max_length=160)
    business_name: Optional[str] = Field(default=None, max_length=160)
    owner_name: Optional[str] = Field(default=None, max_length=120)
    mobile_number: Optional[str] = Field(default=None, max_length=20)
    contact_number: Optional[str] = Field(default=None, max_length=20)
    contact_info: Optional[str] = Field(default=None, max_length=250)
    address: Optional[str] = Field(default=None, max_length=300)
    village_or_town: Optional[str] = Field(default=None, max_length=120)
    district: Optional[str] = Field(default=None, max_length=100)
    business_category: Optional[str] = Field(default=None, max_length=120)
    products_supplied: list[str] = Field(default_factory=list)
    available_delivery_locations: list[str] = Field(default_factory=list)
    serviceable_clusters: list[EntityId] = Field(default_factory=list)
    supported_products: list[EntityId] = Field(default_factory=list)
    rating: float = Field(default=4.5, ge=0.0, le=5.0)
    reliability_score: float = Field(default=100.0, ge=0.0, le=100.0)
    completed_orders: int = Field(default=0, ge=0)
    cancelled_orders: int = Field(default=0, ge=0)
    no_show_count: int = Field(default=0, ge=0)
    verification_status: VerificationStatus = Field(default=VerificationStatus.PENDING)
    is_verified: bool = Field(default=False)
    verified_by: Optional[EntityId] = None
    verified_at: Optional[datetime] = None
    rejection_reason: Optional[str] = Field(default=None, max_length=500)
    is_active: bool = Field(default=True)
    is_categorised: bool = Field(default=False)
    supplier_category: Optional[str] = Field(default=None, max_length=64)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _sync_business_name(self) -> "SupplierDoc":
        if not self.business_name:
            self.business_name = self.name
        if not self.contact_number and self.mobile_number:
            self.contact_number = self.mobile_number
        if not self.mobile_number and self.contact_number:
            self.mobile_number = self.contact_number
        if self.is_verified and self.verification_status == VerificationStatus.PENDING.value:
            self.verification_status = VerificationStatus.VERIFIED
        elif self.verification_status == VerificationStatus.VERIFIED.value:
            self.is_verified = True
        else:
            self.is_verified = False
        return self


class SupplierPriceTier(BaseModel):
    """Quantity-based pricing break defined by a supplier for a catalogue product."""

    min_qty: float = Field(..., gt=0)
    max_qty: Optional[float] = Field(default=None, gt=0)
    price_per_unit: float = Field(..., gt=0)

    @model_validator(mode="after")
    def _validate_bounds(self) -> "SupplierPriceTier":
        if self.max_qty is not None and self.max_qty < self.min_qty:
            raise ValueError("max_qty must be >= min_qty")
        return self


class SupplierProductDoc(MongoModel):
    """Supplier-owned catalogue item with stock and quantity-based pricing tiers."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    supplier_id: EntityId
    user_id: Optional[EntityId] = None
    product_id: Optional[EntityId] = None
    name: str = Field(..., min_length=1, max_length=160)
    name_kn: Optional[str] = Field(default=None, max_length=160)
    category: str = Field(default="Daily essentials", min_length=1, max_length=80)
    brand: str = Field(default="Standard", min_length=1, max_length=100)
    unit: str = Field(..., min_length=1, max_length=32)
    description: Optional[str] = Field(default=None, max_length=1000)
    images: list[str] = Field(default_factory=list)
    available_stock: float = Field(default=0.0, ge=0.0)
    reserved_stock: float = Field(default=0.0, ge=0.0)
    min_order_qty: float = Field(default=1.0, gt=0.0)
    max_supply_qty: float = Field(default=10000.0, gt=0.0)
    delivery_available: bool = Field(default=True)
    delivery_fee: float = Field(default=0.0, ge=0.0)
    serviceable_clusters: list[EntityId] = Field(default_factory=list)
    serviceable_villages: list[str] = Field(default_factory=list)
    pricing_tiers: list[SupplierPriceTier] = Field(default_factory=list, min_length=1)
    is_active: bool = Field(default=True)
    out_of_stock: bool = Field(default=False)
    listing_type: Optional[str] = Field(default=None, max_length=32)
    selling_price: Optional[float] = Field(default=None, gt=0)
    harvest_date: Optional[str] = Field(default=None, max_length=32)
    expected_availability_date: Optional[str] = Field(default=None, max_length=32)
    availability_status: Optional[str] = Field(default=None, max_length=32)
    farm_location: Optional[str] = Field(default=None, max_length=160)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _validate_stock_and_tiers(self) -> "SupplierProductDoc":
        if self.max_supply_qty < self.min_order_qty:
            raise ValueError("max_supply_qty must be >= min_order_qty")
        self.pricing_tiers = sorted(self.pricing_tiers, key=lambda t: t.min_qty)
        if self.available_stock <= 0:
            self.out_of_stock = True
        return self


class SupplierAssignmentDoc(MongoModel):
    """Deterministic catalogue match assigning a pool fulfilment request to a supplier with price snapshot."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    pool_id: EntityId
    supplier_id: EntityId
    supplier_product_id: EntityId
    product_id: EntityId
    product_name: str = Field(..., min_length=1, max_length=160)
    brand: str = Field(default="Standard", max_length=100)
    unit: str = Field(..., min_length=1, max_length=32)
    village: str = Field(..., min_length=1, max_length=120)
    cluster_id: Optional[EntityId] = None
    total_qty: float = Field(..., gt=0)
    household_count: int = Field(default=0, ge=0)
    unit_price: float = Field(..., gt=0)
    pricing_tier_snapshot: dict[str, Any] = Field(default_factory=dict)
    delivery_fee: float = Field(default=0.0, ge=0.0)
    effective_unit_price: float = Field(..., gt=0)
    total_amount: float = Field(..., gt=0)
    status: SupplierAssignmentStatus = Field(default=SupplierAssignmentStatus.PENDING_ACCEPTANCE)
    delivery_deadline: Optional[datetime] = None
    accepted_at: Optional[datetime] = None
    rejected_at: Optional[datetime] = None
    rejection_reason: Optional[str] = Field(default=None, max_length=500)
    settlement_status: str = Field(default="PENDING")  # PENDING, PARTIAL_70, RELEASED_100
    released_amount: float = Field(default=0.0, ge=0.0)
    pending_amount: float = Field(default=0.0, ge=0.0)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)
