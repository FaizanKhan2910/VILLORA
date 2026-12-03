"""Identity, geographical cluster, household, and family models."""
from __future__ import annotations

from datetime import datetime
from typing import Optional

from pydantic import BaseModel, Field, field_validator, model_validator

from .common import (
    Coordinates,
    EntityId,
    LanguageCode,
    MongoModel,
    UserRole,
    VerificationStatus,
    utc_now,
)


class UserDoc(MongoModel):
    """Authenticated platform user. Never automatically represents an entire household or family."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    name: str = Field(..., min_length=1, max_length=120)
    phone: str = Field(..., min_length=8, max_length=20)
    email: Optional[str] = Field(default=None, max_length=254)
    password_hash: Optional[str] = Field(default=None)
    role: UserRole = Field(default=UserRole.VILLAGER)
    roles: list[UserRole] = Field(default_factory=list)
    supplier_id: Optional[EntityId] = None
    preferred_language: LanguageCode = Field(default=LanguageCode.KN)
    is_active: bool = Field(default=True)
    is_phone_verified: bool = Field(default=False)
    last_login_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _sync_roles(self) -> "UserDoc":
        if not self.roles:
            self.roles = [self.role]
        elif self.role not in self.roles:
            self.roles = [self.role, *self.roles]
        return self

    @field_validator("phone")
    @classmethod
    def _validate_phone(cls, v: str) -> str:
        cleaned = v.strip()
        if not any(ch.isdigit() for ch in cleaned):
            raise ValueError("phone must contain digits")
        return cleaned


class ClusterDoc(MongoModel):
    """Geographical purchasing cluster grouping nearby villages."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    name: str = Field(..., min_length=1, max_length=120)
    cluster_code: str = Field(..., min_length=2, max_length=32)
    district: str = Field(..., min_length=1, max_length=100)
    state: str = Field(default="Karnataka", min_length=1, max_length=100)
    is_active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class VillageDoc(MongoModel):
    """Village belonging to a geographical cluster."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    name: str = Field(..., min_length=1, max_length=120)
    village_code: str = Field(..., min_length=2, max_length=32)
    district: str = Field(..., min_length=1, max_length=100)
    state: str = Field(default="Karnataka", min_length=1, max_length=100)
    pincode: Optional[str] = Field(default=None, pattern=r"^\d{6}$")
    coordinates: Optional[Coordinates] = None
    cluster_id: EntityId
    is_active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class VerificationAuditEntry(BaseModel):
    """Auditable verification decision record (SHG vouching + captain/admin review)."""

    status: VerificationStatus
    actor_id: Optional[EntityId] = None
    actor_role: Optional[UserRole] = None
    method: str = Field(..., min_length=1, max_length=64)
    notes: Optional[str] = Field(default=None, max_length=500)
    timestamp: datetime = Field(default_factory=utc_now)


class HouseholdDoc(MongoModel):
    """Physical residential household. One physical house may contain multiple independent families.

    Preserves legacy fields (`village`, `name`, `phone`, `shg_code`, `status`) used by existing routes and seeds.
    """

    id: Optional[EntityId] = Field(default=None, alias="_id")
    household_code: Optional[str] = Field(default=None, max_length=40)
    village_id: Optional[EntityId] = None
    village: str = Field(..., min_length=1, max_length=120)
    address: Optional[str] = Field(default=None, max_length=300)
    approximate_location: Optional[Coordinates] = None
    head_of_household: Optional[str] = Field(default=None, max_length=120)
    name: str = Field(..., min_length=1, max_length=120)
    contact_number: Optional[str] = Field(default=None, max_length=20)
    phone: str = Field(..., min_length=8, max_length=20)
    shg_code: Optional[str] = Field(default=None, max_length=40)
    status: str = Field(default="active")
    verification_status: VerificationStatus = Field(default=VerificationStatus.PENDING)
    verification_method: Optional[str] = Field(default=None, max_length=64)
    verified_by: Optional[EntityId] = None
    verified_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


class FamilyDoc(MongoModel):
    """Independent family unit residing within a physical household.

    Supports SHG/community vouching + authorized captain/admin review.
    Never auto-approves based solely on address or phone number, and does not depend on APL/BPL or ration cards.
    """

    id: Optional[EntityId] = Field(default=None, alias="_id")
    household_id: EntityId
    family_code: str = Field(..., min_length=3, max_length=40)
    family_name: str = Field(..., min_length=1, max_length=120)
    family_name_normalized: Optional[str] = Field(default=None, max_length=120)
    primary_contact_user_id: EntityId
    member_user_ids: list[EntityId] = Field(default_factory=list)
    member_names: list[str] = Field(default_factory=list)
    member_count: int = Field(default=1, ge=1)
    shg_vouching_reference: Optional[str] = Field(default=None, max_length=80)
    verification_status: VerificationStatus = Field(default=VerificationStatus.PENDING)
    verification_evidence: Optional[str] = Field(default=None, max_length=500)
    verified_by: Optional[EntityId] = None
    verified_at: Optional[datetime] = None
    verification_history: list[VerificationAuditEntry] = Field(default_factory=list)
    is_active: bool = Field(default=True)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)

    @model_validator(mode="after")
    def _normalize_and_validate(self) -> "FamilyDoc":
        self.family_name_normalized = " ".join(self.family_name.lower().split())
        if self.primary_contact_user_id not in self.member_user_ids:
            self.member_user_ids = [self.primary_contact_user_id, *self.member_user_ids]
        if self.member_count < len(self.member_user_ids):
            self.member_count = len(self.member_user_ids)
        if self.verification_status == VerificationStatus.VERIFIED and not self.verified_by:
            raise ValueError("verified_by is required when verification_status is VERIFIED")
        return self


class HouseholdMemberDoc(MongoModel):
    """Optional independently managed family member record."""

    id: Optional[EntityId] = Field(default=None, alias="_id")
    family_id: EntityId
    user_id: Optional[EntityId] = None
    name: str = Field(..., min_length=1, max_length=120)
    relationship: str = Field(..., min_length=1, max_length=60)
    phone: Optional[str] = Field(default=None, max_length=20)
    is_primary_contact: bool = Field(default=False)
    verification_status: VerificationStatus = Field(default=VerificationStatus.PENDING)
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)
