"""API routes for supplier registration, catalogue management, matching, fulfilment, and settlements."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from pymongo.database import Database

from . import auth, db
from .services import supplier, supplier_dashboard
from .services.onboarding import _serialize

router = APIRouter(prefix="/api", tags=["supplier-catalogue"])


class SupplierRegisterIn(BaseModel):
    business_name: str = Field(..., min_length=2, max_length=160)
    owner_name: str = Field(..., min_length=2, max_length=120)
    mobile_number: Optional[str] = None
    address: str = Field(..., min_length=3, max_length=300)
    village_or_town: str = Field(..., min_length=2, max_length=120)
    district: str = Field(..., min_length=2, max_length=100)
    business_category: str = Field(default="General Groceries", min_length=2, max_length=120)
    products_supplied: list[str] = Field(default_factory=list)
    available_delivery_locations: list[str] = Field(default_factory=list)
    serviceable_clusters: list[Any] = Field(default_factory=list)
    contact_info: Optional[str] = Field(default=None, max_length=250)


class SupplierVerifyIn(BaseModel):
    status: str = Field(..., pattern=r"^(VERIFIED|REJECTED|SUSPENDED|PENDING)$")
    notes: Optional[str] = Field(default=None, max_length=500)


class PriceTierIn(BaseModel):
    min_qty: float = Field(..., gt=0)
    max_qty: Optional[float] = Field(default=None, gt=0)
    price_per_unit: float = Field(..., gt=0)


class SupplierProductIn(BaseModel):
    product_id: Optional[Any] = None
    name: str = Field(..., min_length=1, max_length=160)
    name_kn: Optional[str] = Field(default=None, max_length=160)
    category: str = Field(default="Daily essentials", min_length=1, max_length=80)
    brand: str = Field(default="Standard", min_length=1, max_length=100)
    unit: str = Field(..., min_length=1, max_length=32)
    description: Optional[str] = Field(default=None, max_length=1000)
    images: list[str] = Field(default_factory=list)
    available_stock: float = Field(default=0.0, ge=0)
    min_order_qty: float = Field(default=1.0, gt=0)
    max_supply_qty: float = Field(default=10000.0, gt=0)
    delivery_available: bool = Field(default=True)
    delivery_fee: float = Field(default=0.0, ge=0)
    serviceable_clusters: list[Any] = Field(default_factory=list)
    serviceable_villages: list[str] = Field(default_factory=list)
    pricing_tiers: list[PriceTierIn] = Field(..., min_length=1)
    is_active: bool = Field(default=True)
    out_of_stock: bool = Field(default=False)


class SupplierProductPatchIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=160)
    name_kn: Optional[str] = Field(default=None, max_length=160)
    category: Optional[str] = Field(default=None, min_length=1, max_length=80)
    brand: Optional[str] = Field(default=None, min_length=1, max_length=100)
    unit: Optional[str] = Field(default=None, min_length=1, max_length=32)
    description: Optional[str] = Field(default=None, max_length=1000)
    images: Optional[list[str]] = None
    available_stock: Optional[float] = Field(default=None, ge=0)
    min_order_qty: Optional[float] = Field(default=None, gt=0)
    max_supply_qty: Optional[float] = Field(default=None, gt=0)
    delivery_available: Optional[bool] = None
    delivery_fee: Optional[float] = Field(default=None, ge=0)
    serviceable_clusters: Optional[list[Any]] = None
    serviceable_villages: Optional[list[str]] = None
    pricing_tiers: Optional[list[PriceTierIn]] = None
    is_active: Optional[bool] = None
    out_of_stock: Optional[bool] = None


class RejectOrderIn(BaseModel):
    reason: str = Field(default="Unable to fulfil at this time", min_length=2, max_length=500)


class VerifyOtpDeliveryIn(BaseModel):
    otp: str = Field(..., min_length=4, max_length=10)


@router.post("/supplier/register")
def register_supplier_profile(
    body: SupplierRegisterIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    sup = supplier.register_or_update_supplier(
        d,
        user,
        business_name=body.business_name,
        owner_name=body.owner_name,
        mobile_number=body.mobile_number,
        address=body.address,
        village_or_town=body.village_or_town,
        district=body.district,
        business_category=body.business_category,
        products_supplied=body.products_supplied,
        available_delivery_locations=body.available_delivery_locations,
        serviceable_clusters=body.serviceable_clusters,
        contact_info=body.contact_info,
    )
    updated_user = d.users.find_one({"_id": user["_id"]})
    return {"ok": True, "supplier": sup, "user": auth.sanitize_user(updated_user or user)}


@router.get("/supplier/profile")
def get_supplier_profile(
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    sup = supplier.get_supplier_for_user(d, user, required=True)
    return {"supplier": _serialize(sup)}


@router.get("/supplier/dashboard")
def supplier_dashboard_overview(
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier_dashboard.get_supplier_dashboard_overview(d, user)


@router.get("/supplier/products")
def list_my_products(
    q: Optional[str] = None,
    category: Optional[str] = None,
    status: Optional[str] = None,
    page: int = 1,
    page_size: int = 20,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier.list_supplier_products(d, user, q=q, category=category, status=status, page=page, page_size=page_size)


@router.post("/supplier/products")
def add_my_product(
    body: SupplierProductIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return {"ok": True, "product": supplier.create_supplier_product(d, user, body.model_dump())}


@router.patch("/supplier/products/{product_id}")
def edit_my_product(
    product_id: str,
    body: SupplierProductPatchIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return {"ok": True, "product": supplier.update_supplier_product(d, user, product_id, body.model_dump(exclude_unset=True))}


@router.delete("/supplier/products/{product_id}")
def remove_my_product(
    product_id: str,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier.delete_supplier_product(d, user, product_id)


@router.get("/supplier/orders")
def list_my_orders(
    status: Optional[str] = None,
    product: Optional[str] = None,
    village: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return {
        "orders": supplier_dashboard.list_supplier_orders(
            d,
            user,
            status=status,
            product=product,
            village=village,
            date_from=date_from,
            date_to=date_to,
        )
    }


@router.post("/supplier/orders/{assignment_id}/accept")
def accept_order(
    assignment_id: str,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier.accept_supplier_assignment(d, user, assignment_id)


@router.post("/supplier/orders/{assignment_id}/reject")
def reject_order(
    assignment_id: str,
    body: RejectOrderIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier.reject_supplier_assignment(d, user, assignment_id, reason=body.reason)


@router.get("/supplier/deliveries")
def list_my_deliveries(
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return {"deliveries": supplier_dashboard.list_supplier_active_deliveries(d, user)}


@router.post("/supplier/deliveries/{delivery_id}/verify-otp")
def verify_household_pickup_otp(
    delivery_id: str,
    body: VerifyOtpDeliveryIn,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier.verify_delivery_otp(d, user, delivery_id, body.otp)


@router.get("/supplier/settlements")
def my_settlements(
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier_dashboard.get_supplier_earnings_and_settlements(d, user)


@router.post("/supplier/settlements/{assignment_id}/release-final")
def release_final_30(
    assignment_id: str,
    user: dict[str, Any] = Depends(auth.require_supplier),
    d: Database = Depends(db.get_db),
):
    return supplier.release_final_settlement(d, user, assignment_id)


@router.get("/verifier/suppliers")
def list_suppliers_for_verifier(
    status: Optional[str] = None,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    query: dict[str, Any] = {}
    if status and status.upper() != "ALL":
        query["verification_status"] = status.upper()
    return {"suppliers": [_serialize(s) for s in d.suppliers.find(query).sort("_id", -1)]}


@router.post("/verifier/suppliers/{supplier_id}/verify")
def verify_supplier_endpoint(
    supplier_id: str,
    body: SupplierVerifyIn,
    verifier: dict[str, Any] = Depends(auth.require_verifier),
    d: Database = Depends(db.get_db),
):
    return {
        "ok": True,
        "supplier": supplier.verify_supplier_status(
            d,
            supplier_id=supplier_id,
            verifier=verifier,
            status=body.status,
            notes=body.notes,
        ),
    }


@router.get("/catalogue/suppliers")
def discover_supplier_catalogue(
    category: Optional[str] = None,
    q: Optional[str] = None,
    d: Database = Depends(db.get_db),
):
    verified_ids = [
        s["_id"]
        for s in d.suppliers.find(
            {"is_active": True, "$or": [{"verification_status": "VERIFIED"}, {"is_verified": True}]},
            {"_id": 1, "business_name": 1, "name": 1, "rating": 1},
        )
    ]
    query: dict[str, Any] = {"supplier_id": {"$in": verified_ids}, "is_active": True}
    if category and category.lower() != "all":
        query["category"] = category
    rows = list(d.supplier_products.find(query).sort("_id", -1))
    if q and q.strip():
        needle = q.strip().lower()
        rows = [r for r in rows if needle in f"{r.get('name', '')} {r.get('brand', '')} {r.get('category', '')}".lower()]
    return {"items": [_serialize(r) for r in rows]}
