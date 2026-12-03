"""Shared types, enums, and helpers for Villora / Halli Santhe MongoDB models."""
from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Annotated, Any, Optional, Union

from bson import ObjectId
from pydantic import BaseModel, ConfigDict, Field, GetCoreSchemaHandler
from pydantic_core import core_schema


class _ObjectIdPydanticAnnotation:
    @classmethod
    def __get_pydantic_core_schema__(cls, _source_type: Any, _handler: GetCoreSchemaHandler) -> core_schema.CoreSchema:
        def validate(v: Any) -> ObjectId:
            if isinstance(v, ObjectId):
                return v
            if isinstance(v, str) and ObjectId.is_valid(v):
                return ObjectId(v)
            raise ValueError(f"Invalid ObjectId: {v!r}")

        return core_schema.no_info_plain_validator_function(
            validate,
            serialization=core_schema.plain_serializer_function_ser_schema(lambda v: str(v), when_used="json"),
        )


PyObjectId = Annotated[ObjectId, _ObjectIdPydanticAnnotation]
EntityId = Union[int, PyObjectId, str]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class MongoModel(BaseModel):
    """Base Pydantic v2 model for MongoDB documents."""

    model_config = ConfigDict(
        populate_by_name=True,
        arbitrary_types_allowed=True,
        str_strip_whitespace=True,
        use_enum_values=True,
    )

    def to_mongo(self, *, exclude_none: bool = True) -> dict[str, Any]:
        """Serialize model to a MongoDB-ready dict (maps `id` -> `_id` if set)."""
        data = self.model_dump(by_alias=True, exclude_none=exclude_none)
        if "_id" in data and data["_id"] is None:
            data.pop("_id")
        return data


class LanguageCode(str, Enum):
    KN = "kn"
    TE = "te"
    HI = "hi"
    EN = "en"


class UserRole(str, Enum):
    VILLAGER = "VILLAGER"
    SUPPLIER = "SUPPLIER"
    CAPTAIN = "CAPTAIN"
    SHG = "SHG"
    GRAM_SEVAK = "GRAM_SEVAK"
    ADMIN = "ADMIN"


class VerificationStatus(str, Enum):
    PENDING = "PENDING"
    UNDER_REVIEW = "UNDER_REVIEW"
    VERIFIED = "VERIFIED"
    REJECTED = "REJECTED"
    REVOKED = "REVOKED"
    NEEDS_REVIEW = "NEEDS_REVIEW"
    NEEDS_CORRECTION = "NEEDS_CORRECTION"
    SUSPENDED = "SUSPENDED"


class PoolState(str, Enum):
    OPEN = "OPEN"
    TARGET_REACHED = "TARGET_REACHED"
    EXTENDED = "EXTENDED"
    AWAITING_SUPPLIER = "AWAITING_SUPPLIER"
    CONFIRMED = "CONFIRMED"
    BIDDING = "BIDDING"
    REVEAL = "REVEAL"
    AWARDING = "AWARDING"
    MATCHED = "MATCHED"
    PENDING_MATCH = "PENDING_MATCH"
    AWARDED = "AWARDED"
    IN_DELIVERY = "IN_DELIVERY"
    COMPLETED = "COMPLETED"
    SETTLED = "SETTLED"
    CANCELLED = "CANCELLED"
    FAILED = "FAILED"


class SupplierCategory(str, Enum):
    FARMER = "FARMER"


class MeasurementUnit(str, Enum):
    GRAM = "gram"
    KG = "kg"
    QUINTAL = "quintal"
    TON = "ton"
    LITRE = "litre"
    ML = "ml"
    PIECE = "piece"
    PACKET = "packet"
    BOX = "box"
    DOZEN = "dozen"
    BUNCH = "bunch"
    CRATE = "crate"
    BAG = "bag"
    PACK = "pack"


class SupplierAssignmentStatus(str, Enum):
    PENDING_ACCEPTANCE = "PENDING_ACCEPTANCE"
    ACCEPTED = "ACCEPTED"
    REJECTED = "REJECTED"
    IN_DELIVERY = "IN_DELIVERY"
    COMPLETED = "COMPLETED"
    CANCELLED = "CANCELLED"


class OrderStatus(str, Enum):
    PENDING = "pending"
    HELD = "held"
    CONFIRMED = "confirmed"
    IN_DELIVERY = "in_delivery"
    DELIVERED = "delivered"
    COMPLETED = "completed"
    CHARGED = "charged"
    DROPPED = "dropped"
    REFUNDED = "refunded"
    CANCELLED = "cancelled"
    FAILED = "failed"


class PaymentStatus(str, Enum):
    HELD = "held"
    RESERVED = "reserved"
    CAPTURED = "captured"
    CHARGED = "charged"
    RELEASED = "released"
    REFUNDED = "refunded"


class BidStatus(str, Enum):
    COMMITTED = "COMMITTED"
    REVEALED = "REVEALED"
    DISQUALIFIED = "DISQUALIFIED"
    FAILED_TO_REVEAL = "FAILED_TO_REVEAL"
    WON = "WON"
    LOST = "LOST"


class DeliveryStatus(str, Enum):
    PENDING = "PENDING"
    CONFIRMED = "CONFIRMED"
    PREPARING = "PREPARING"
    DISPATCHED = "DISPATCHED"
    IN_TRANSIT = "IN_TRANSIT"
    DELIVERED_TO_PICKUP_POINT = "DELIVERED_TO_PICKUP_POINT"
    READY_FOR_PICKUP = "READY_FOR_PICKUP"
    DELIVERED = "DELIVERED"
    COMPLETED = "COMPLETED"
    DISPUTED = "DISPUTED"
    CANCELLED = "CANCELLED"


class ComplaintStatus(str, Enum):
    NONE = "NONE"
    OPEN = "OPEN"
    RESOLVED = "RESOLVED"


class Coordinates(BaseModel):
    lat: float = Field(..., ge=-90.0, le=90.0)
    lng: float = Field(..., ge=-180.0, le=180.0)


class Translations(BaseModel):
    en: Optional[str] = None
    kn: Optional[str] = None
    te: Optional[str] = None
    hi: Optional[str] = None


class PriceTier(BaseModel):
    from_qty: float = Field(..., ge=0)
    to_qty: Optional[float] = Field(default=None, ge=0)
    price: float = Field(..., gt=0)
