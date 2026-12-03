"""API routes for SHG profile, member management, activity audit logs, and reports."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field
from pymongo.database import Database

from . import auth, db
from .services import shg

router = APIRouter(prefix="/api/shg", tags=["shg-management"])


class ShgMemberAddIn(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    phone: str = Field(..., min_length=8, max_length=20)
    shg_role: str = Field(default="MEMBER", max_length=32)
    notes: Optional[str] = Field(default=None, max_length=300)


class ShgMemberUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    phone: Optional[str] = Field(default=None, min_length=8, max_length=20)
    shg_role: Optional[str] = Field(default=None, max_length=32)
    notes: Optional[str] = Field(default=None, max_length=300)


class ShgMemberStatusIn(BaseModel):
    active: bool
    reason: Optional[str] = Field(default=None, max_length=300)


@router.get("/profile")
def get_shg_profile(
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.get_shg_profile(d, verifier)


@router.patch("/profile")
def patch_shg_profile(
    body: dict[str, Any],
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.update_shg_profile(d, verifier, body)


@router.get("/members")
def list_shg_members(
    status: Optional[str] = None,
    search: Optional[str] = None,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.list_shg_members(d, verifier, status=status, search=search)


@router.post("/members")
def add_shg_member(
    body: ShgMemberAddIn,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.add_shg_member(
        d,
        verifier,
        name=body.name,
        phone=body.phone,
        shg_role=body.shg_role,
        notes=body.notes,
    )


@router.patch("/members/{member_id}")
def update_shg_member(
    member_id: str,
    body: ShgMemberUpdateIn,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.update_shg_member(
        d,
        verifier,
        member_id,
        name=body.name,
        phone=body.phone,
        shg_role=body.shg_role,
        notes=body.notes,
    )


@router.post("/members/{member_id}/status")
def set_shg_member_status(
    member_id: str,
    body: ShgMemberStatusIn,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.set_shg_member_status(d, verifier, member_id, active=body.active, reason=body.reason)


@router.get("/members/{member_id}/activity")
def get_shg_member_activity(
    member_id: str,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.get_shg_member_activity(d, verifier, member_id)


@router.get("/audit-logs")
def list_shg_audit_logs(
    action_type: Optional[str] = None,
    search: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    page: int = 1,
    page_size: int = 25,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.list_shg_audit_logs(
        d,
        verifier,
        action_type=action_type,
        search=search,
        date_from=date_from,
        date_to=date_to,
        page=max(1, page),
        page_size=min(100, max(1, page_size)),
    )


@router.get("/reports")
def get_shg_reports(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    village_id: Optional[str] = None,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return shg.get_shg_reports(d, verifier, date_from=date_from, date_to=date_to, village_id=village_id)


@router.get("/reports/export")
def export_shg_reports(
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    village_id: Optional[str] = None,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    csv_data = shg.export_shg_reports_csv(d, verifier, date_from=date_from, date_to=date_to, village_id=village_id)
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="shg-verification-report.csv"'},
    )
