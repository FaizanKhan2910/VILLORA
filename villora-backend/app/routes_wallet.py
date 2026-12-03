"""API routes for household wallet dashboard, manual development top-up, and transaction history."""
from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field
from pymongo.database import Database

from . import auth, db, ws
from .services import wallet as wallet_svc

router = APIRouter(prefix="/api/wallet", tags=["household-wallet"])


class ManualTopupIn(BaseModel):
    amount: float = Field(..., gt=0, le=50000)
    note: Optional[str] = Field(default=None, max_length=200)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


@router.get("")
def get_my_wallet(
    tx_type: Optional[str] = None,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    hh_id = wallet_svc.resolve_user_household_id(d, user)
    return wallet_svc.get_wallet_dashboard(d, hh_id, tx_filter=tx_type)


@router.post("/topup")
def topup_my_wallet(
    body: ManualTopupIn,
    idempotency_key_header: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    hh_id = wallet_svc.resolve_user_household_id(d, user)
    idem = body.idempotency_key or (idempotency_key_header if isinstance(idempotency_key_header, str) else None)
    result = wallet_svc.manual_demo_topup(
        d,
        household_id=hh_id,
        user_id=user["_id"],
        amount_rupees=body.amount,
        idempotency_key=idem,
        note=body.note,
    )
    ws.emit_wallet_update(hh_id, result["wallet"])
    return {"ok": True, **result}


@router.get("/transactions")
def list_my_wallet_transactions(
    tx_type: Optional[str] = None,
    limit: int = 100,
    user: dict[str, Any] = Depends(auth.get_current_user),
    d: Database = Depends(db.get_db),
):
    hh_id = wallet_svc.resolve_user_household_id(d, user)
    return {"transactions": wallet_svc.list_wallet_transactions(d, hh_id, tx_filter=tx_type, limit=limit)}
