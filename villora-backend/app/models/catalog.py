"""Product catalogue and supplier models."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import Field, model_validator

from .common import EntityId, MongoModel, Translations, utc_now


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
    """Marketplace supplier participating in commit-reveal pool auctions."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    user_id: Optional[EntityId] = None
    name: str = Field(..., min_length=1, max_length=160)
    business_name: Optional[str] = Field(default=None, max_length=160)
    contact_number: Optional[str] = Field(default=None, max_length=20)
    address: Optional[str] = Field(default=None, max_length=300)
    serviceable_clusters: list[EntityId] = Field(default_factory=list)
    supported_products: list[EntityId] = Field(default_factory=list)
    rating: float = Field(default=0.0, ge=0.0, le=5.0)
    completed_orders: int = Field(default=0, ge=0)
    cancelled_orders: int = Field(default=0, ge=0)
    no_show_count: int = Field(default=0, ge=0)
    is_verified: bool = Field(default=False)
    is_active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _sync_business_name(self) -> "SupplierDoc":
        if not self.business_name:
            self.business_name = self.name
        return self
