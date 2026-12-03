"""Platform Admin API routes (strictly authorized for ADMIN role)."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from pydantic import BaseModel, Field
from pymongo.database import Database

from . import auth, db
from .services import admin as admin_svc

router = APIRouter(prefix="/api/admin", tags=["admin"])


class ShgStatusIn(BaseModel):
    active: bool
    reason: str = Field(..., min_length=3, max_length=300)


class SupplierNoteIn(BaseModel):
    note: str = Field(..., min_length=2, max_length=500)


class ProductModerationIn(BaseModel):
    is_active: bool
    reason: str = Field(..., min_length=3, max_length=300)


class ComplaintUpdateIn(BaseModel):
    status: str = Field(..., min_length=2, max_length=32)
    note: str = Field(..., min_length=2, max_length=500)


class VerifierAccessIn(BaseModel):
    is_authorized_verifier: Optional[bool] = None
    assigned_village_ids: Optional[list[Any]] = None
    reason: str = Field(default="", max_length=300)


@router.get("/overview")
def admin_overview(
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.get_overview(d)


@router.get("/shgs")
def admin_shgs(
    search: Optional[str] = None,
    village_id: Optional[str] = None,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_shgs(d, search=search, village_id=village_id)


@router.get("/shgs/{shg_id}")
def admin_shg_detail(
    shg_id: str,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.get_shg_detail(d, shg_id)


@router.post("/shgs/{shg_id}/status")
def admin_shg_status(
    shg_id: str,
    body: ShgStatusIn,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.update_shg_status(d, admin, shg_id, active=body.active, reason=body.reason)


@router.get("/suppliers")
def admin_suppliers(
    status: Optional[str] = None,
    search: Optional[str] = None,
    category: Optional[str] = None,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_suppliers(d, status=status, search=search, category=category)


@router.get("/suppliers/{supplier_id}")
def admin_supplier_detail(
    supplier_id: str,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.get_supplier_detail(d, supplier_id)


@router.post("/suppliers/{supplier_id}/notes")
def admin_supplier_note(
    supplier_id: str,
    body: SupplierNoteIn,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.add_supplier_note(d, admin, supplier_id, note=body.note)


@router.post("/suppliers/{supplier_id}/status")
def admin_supplier_status(
    supplier_id: str,
    body: ShgStatusIn,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.update_supplier_status(d, admin, supplier_id, active=body.active, reason=body.reason)


@router.get("/catalogue")
def admin_catalogue(
    search: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_catalogue_products(d, search=search, category=category, status=status)


@router.post("/catalogue/{sp_id}/moderate")
def admin_moderate_product(
    sp_id: str,
    body: ProductModerationIn,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.moderate_product(d, admin, sp_id, is_active=body.is_active, reason=body.reason)


@router.get("/pools")
def admin_pools(
    state: Optional[str] = None,
    search: Optional[str] = None,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_pools(d, state=state, search=search)


@router.get("/pools/{pool_id}")
def admin_pool_detail(
    pool_id: str,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.get_pool_detail(d, pool_id)


@router.get("/orders")
def admin_orders(
    status: Optional[str] = None,
    search: Optional[str] = None,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_orders(d, status=status, search=search)


@router.get("/orders/{order_id}")
def admin_order_detail(
    order_id: str,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.get_order_detail(d, order_id)


@router.get("/wallet-oversight")
def admin_wallet_oversight(
    tx_type: Optional[str] = None,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.get_wallet_oversight(d, tx_type=tx_type)


@router.get("/deliveries-settlements")
def admin_deliveries_settlements(
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_deliveries_and_settlements(d)


@router.get("/complaints")
def admin_complaints(
    status: Optional[str] = None,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_complaints(d, status=status)


@router.post("/complaints/{complaint_id}")
def admin_update_complaint(
    complaint_id: str,
    body: ComplaintUpdateIn,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.update_complaint_status(d, admin, complaint_id, status=body.status, note=body.note)


@router.get("/villages-verifiers")
def admin_villages_verifiers(
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_villages_and_verifiers(d)


@router.post("/verifiers/{verifier_id}/access")
def admin_update_verifier_access(
    verifier_id: str,
    body: VerifierAccessIn,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.update_verifier_access(
        d,
        admin,
        verifier_id,
        is_authorized_verifier=body.is_authorized_verifier,
        assigned_village_ids=body.assigned_village_ids,
        reason=body.reason,
    )


@router.get("/audit-logs")
def admin_audit_logs(
    source: Optional[str] = None,
    limit: int = 100,
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    return admin_svc.list_audit_logs(d, source=source, limit=min(200, max(1, limit)))


@router.get("/reports/export")
def admin_export_report(
    report_type: str = "villages",
    admin: dict[str, Any] = Depends(auth.require_admin),
    d: Database = Depends(db.get_db),
):
    csv_text = admin_svc.export_report_csv(d, report_type)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="halli-santhe-{report_type}-report.csv"'},
    )
