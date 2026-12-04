"""API routes for product catalog, brand selection, pool matching, and authenticated pool orders."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field
from pymongo.database import Database

from . import auth, db
from .services import catalog

router = APIRouter(prefix="/api", tags=["catalog-and-pools"])


class MatchPoolIn(BaseModel):
    product_id: Any
    brand: Optional[str] = None
    cluster_id: Optional[Any] = None


class JoinPoolOrderIn(BaseModel):
    qty: float = Field(..., gt=0, le=500)
    limit_price: Optional[float] = Field(default=None, gt=0)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


def get_optional_user(
    authorization: Optional[str] = Header(default=None),
    d: Database = Depends(db.get_db),
) -> Optional[dict[str, Any]]:
    if not authorization:
        return None
    try:
        return auth.get_current_user(authorization=authorization, d=d)
    except HTTPException:
        return None


@router.get("/catalog/categories")
def catalog_categories(
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
    d: Database = Depends(db.get_db),
):
    cluster_id = None
    if user:
        ctx = catalog.resolve_user_cluster_context(d, user)
        cluster_id = ctx["cluster_id"]
    return {"categories": catalog.list_catalog_categories(d, cluster_id=cluster_id)}


@router.get("/catalog/products")
def catalog_products(
    category: Optional[str] = None,
    q: Optional[str] = None,
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
    d: Database = Depends(db.get_db),
):
    cluster_id = None
    cluster_name = None
    village_name = None
    if user:
        ctx = catalog.resolve_user_cluster_context(d, user)
        cluster_id = ctx["cluster_id"]
        cluster_name = ctx["cluster"]["name"] if ctx["cluster"] else None
        village_name = ctx["village_name"]
    items = catalog.list_catalog_products(d, cluster_id=cluster_id, village_name=village_name, category=category, q=q)
    return {
        "products": items,
        "cluster_id": catalog._id_str(cluster_id),
        "cluster_name": cluster_name,
        "village_name": village_name,
    }


@router.get("/catalog/products/{product_key}")
def catalog_product_detail(
    product_key: str,
    user: Optional[dict[str, Any]] = Depends(get_optional_user),
    d: Database = Depends(db.get_db),
):
    cluster_id = None
    village_name = None
    if user:
        ctx = catalog.resolve_user_cluster_context(d, user)
        cluster_id = ctx["cluster_id"]
        village_name = ctx["village_name"]
    return catalog.get_catalog_product_detail(d, product_key, cluster_id=cluster_id, village_name=village_name)


@router.post("/pools/match")
def match_pool(
    body: MatchPoolIn,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return catalog.find_or_create_matching_pool(
        d,
        user=user,
        product_id=body.product_id,
        brand=body.brand,
        requested_cluster_id=body.cluster_id,
    )


@router.post("/pools/{pool_id}/join")
def join_pool_authenticated(
    pool_id: str,
    body: JoinPoolOrderIn,
    idempotency_key_header: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    hdr_idem = idempotency_key_header if isinstance(idempotency_key_header, str) else None
    idem = body.idempotency_key or hdr_idem
    return catalog.join_pool_for_verified_family(
        d,
        user=user,
        pool_id=pool_id,
        qty=body.qty,
        limit_price=body.limit_price,
        idempotency_key=idem,
    )


@router.get("/pools/{pool_id}/my-order")
def my_pool_order(
    pool_id: str,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    ctx = catalog.resolve_user_cluster_context(d, user)
    order_info = catalog.get_family_order_in_pool(d, user, pool_id)
    return {
        "dashboard_state": ctx["dashboard_state"],
        "can_participate": ctx["dashboard_state"] == "FAMILY_VERIFIED",
        "cluster_id": catalog._id_str(ctx["cluster_id"]),
        "participation": order_info,
    }


@router.get("/orders/{order_id}")
def order_detail(
    order_id: str,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return catalog.get_order_detail(d, user, order_id)


@router.get("/orders/{order_id}/invoice")
def order_invoice(
    order_id: str,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return catalog.get_order_invoice(d, user, order_id)


@router.post("/orders/{order_id}/cancel")
def cancel_order(
    order_id: str,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    return catalog.cancel_family_order(d, user, order_id)
