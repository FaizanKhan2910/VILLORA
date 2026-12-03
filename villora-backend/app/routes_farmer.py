"""API routes for categorised FARMER dashboard, Direct from Farmers marketplace, and direct orders."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field
from pymongo.database import Database

from . import auth, db
from .services import farmer as farmer_svc

router = APIRouter(prefix="/api", tags=["farmer-marketplace"])


class FarmerProduceIn(BaseModel):
    name: str = Field(..., min_length=1, max_length=160)
    name_kn: Optional[str] = Field(default=None, max_length=160)
    category: str = Field(..., min_length=1, max_length=80)
    unit: str = Field(..., min_length=1, max_length=32)
    selling_price: float = Field(..., gt=0)
    available_stock: float = Field(default=0.0, ge=0)
    min_order_qty: float = Field(default=1.0, gt=0)
    description: Optional[str] = Field(default=None, max_length=1000)
    images: list[str] = Field(default_factory=list)
    harvest_date: Optional[str] = Field(default=None, max_length=32)
    expected_availability_date: Optional[str] = Field(default=None, max_length=32)
    availability_status: Optional[str] = Field(default=None, max_length=32)
    farm_location: Optional[str] = Field(default=None, max_length=160)
    delivery_available: bool = Field(default=True)
    delivery_fee: float = Field(default=0.0, ge=0)


class FarmerProducePatchIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    name_kn: Optional[str] = Field(default=None, max_length=160)
    category: Optional[str] = Field(default=None, min_length=1, max_length=80)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=32)
    selling_price: Optional[float] = Field(default=None, gt=0)
    available_stock: Optional[float] = Field(default=None, ge=0)
    description: Optional[str] = Field(default=None, max_length=1000)
    images: Optional[list[str]] = None
    harvest_date: Optional[str] = Field(default=None, max_length=32)
    expected_availability_date: Optional[str] = Field(default=None, max_length=32)
    availability_status: Optional[str] = Field(default=None, max_length=32)
    farm_location: Optional[str] = Field(default=None, max_length=160)
    delivery_available: Optional[bool] = None
    delivery_fee: Optional[float] = Field(default=None, ge=0)


class DirectOrderIn(BaseModel):
    produce_id: Any
    qty: float = Field(..., gt=0)
    fulfilment_mode: str = Field(default="PICKUP", max_length=32)
    delivery_address: Optional[str] = Field(default=None, max_length=300)
    notes: Optional[str] = Field(default=None, max_length=500)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


class RejectFarmerOrderIn(BaseModel):
    reason: str = Field(default="Unable to fulfil at this time", min_length=2, max_length=500)


class FarmerOrderStatusIn(BaseModel):
    status: str = Field(..., pattern=r"^(PREPARING|READY_FOR_PICKUP|DISPATCHED|COMPLETED)$")


@router.get("/farmer/categories")
def get_farmer_categories():
    return {
        "categories": farmer_svc.FARMER_PRODUCT_CATEGORIES,
        "units": farmer_svc.FARMER_UNITS,
    }


@router.get("/farmer/dashboard")
def farmer_dashboard(
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.get_farmer_dashboard_overview(d, user)


@router.get("/farmer/produce")
def list_my_produce(
    q: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.list_farmer_produce(d, user, q=q, category=category, status=status)


@router.post("/farmer/produce")
def add_my_produce(
    body: FarmerProduceIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return {"ok": True, "produce": farmer_svc.create_farmer_produce(d, user, body.model_dump())}


@router.patch("/farmer/produce/{produce_id}")
def edit_my_produce(
    produce_id: str,
    body: FarmerProducePatchIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return {"ok": True, "produce": farmer_svc.update_farmer_produce(d, user, produce_id, body.model_dump(exclude_unset=True))}


@router.delete("/farmer/produce/{produce_id}")
def remove_my_produce(
    produce_id: str,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.delete_farmer_produce(d, user, produce_id)


@router.get("/farmer/orders")
def list_my_farmer_orders(
    status: Optional[str] = None,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return {"orders": farmer_svc.list_farmer_orders(d, user, status=status)}


@router.post("/farmer/orders/{order_id}/accept")
def accept_my_farmer_order(
    order_id: str,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.accept_farmer_order(d, user, order_id)


@router.post("/farmer/orders/{order_id}/reject")
def reject_my_farmer_order(
    order_id: str,
    body: RejectFarmerOrderIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.reject_farmer_order(d, user, order_id, reason=body.reason)


@router.post("/farmer/orders/{order_id}/status")
def update_my_farmer_order_status(
    order_id: str,
    body: FarmerOrderStatusIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.update_farmer_order_status(d, user, order_id, body.status)


@router.get("/farmer/earnings")
def my_farmer_earnings(
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.get_farmer_earnings(d, user)


@router.get("/farmer-market/produce")
def browse_farmer_marketplace(
    q: Optional[str] = None,
    category: Optional[str] = None,
    location: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    availability: Optional[str] = None,
    d: Database = Depends(db.get_db),
):
    return farmer_svc.list_farmer_marketplace_produce(
        d,
        q=q,
        category=category,
        location=location,
        min_price=min_price,
        max_price=max_price,
        availability=availability,
    )


@router.get("/farmer-market/produce/{produce_id}")
def view_farmer_produce_detail(
    produce_id: str,
    d: Database = Depends(db.get_db),
):
    return farmer_svc.get_farmer_marketplace_produce_detail(d, produce_id)


@router.post("/farmer-market/orders")
def create_direct_farmer_order(
    body: DirectOrderIn,
    idempotency_key_header: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    hdr_idem = idempotency_key_header if isinstance(idempotency_key_header, str) else None
    idem = body.idempotency_key or hdr_idem
    return farmer_svc.place_direct_farmer_order(
        d,
        user=user,
        produce_id_raw=str(body.produce_id),
        qty=body.qty,
        fulfilment_mode=body.fulfilment_mode,
        delivery_address=body.delivery_address,
        notes=body.notes,
        idempotency_key=idem,
    )


@router.get("/farmer-market/orders")
def get_my_buyer_farmer_orders(
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return {"orders": farmer_svc.list_buyer_farmer_orders(d, user)}


@router.post("/farmer-market/orders/{order_id}/cancel")
def cancel_my_buyer_farmer_order(
    order_id: str,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return farmer_svc.cancel_buyer_farmer_order(d, user, order_id)
