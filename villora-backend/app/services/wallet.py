"""Household wallet service: exact paise accounting, atomic reservations, captures, releases, and manual demo top-up."""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from bson import ObjectId
from fastapi import HTTPException
from pymongo import ReturnDocument
from pymongo.client_session import ClientSession
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from .. import db, ledger
from ..models import (
    WalletDoc,
    WalletStatus,
    WalletTransactionDoc,
    WalletTxStatus,
    WalletTxType,
    paise_to_rupees,
    rupees_to_paise,
)
from .onboarding import find_user_family


def is_manual_topup_enabled() -> bool:
    return os.environ.get("ENABLE_MANUAL_WALLET_TOPUP", "1").strip() == "1"


def _id_str(val: Any) -> Any:
    return str(val) if isinstance(val, ObjectId) else val


def serialize_wallet(w: dict[str, Any]) -> dict[str, Any]:
    total_p = int(w.get("total_balance_paise", 0))
    reserved_p = int(w.get("reserved_balance_paise", 0))
    avail_p = int(w.get("available_balance_paise", max(0, total_p - reserved_p)))
    return {
        "id": _id_str(w["_id"]),
        "household_id": _id_str(w["household_id"]),
        "total_balance": paise_to_rupees(total_p),
        "reserved_balance": paise_to_rupees(reserved_p),
        "available_balance": paise_to_rupees(avail_p),
        "total_balance_paise": total_p,
        "reserved_balance_paise": reserved_p,
        "available_balance_paise": avail_p,
        "currency": w.get("currency", "INR"),
        "status": w.get("status", "ACTIVE"),
        "manual_topup_enabled": is_manual_topup_enabled(),
        "created_at": w.get("created_at"),
        "updated_at": w.get("updated_at"),
    }


def serialize_wallet_tx(tx: dict[str, Any]) -> dict[str, Any]:
    amt_p = int(tx.get("amount_paise", 0))
    return {
        "id": _id_str(tx["_id"]),
        "wallet_id": _id_str(tx["wallet_id"]),
        "household_id": _id_str(tx["household_id"]),
        "user_id": _id_str(tx.get("user_id")),
        "order_id": _id_str(tx.get("order_id")),
        "pool_id": _id_str(tx.get("pool_id")),
        "type": tx.get("type"),
        "amount": paise_to_rupees(amt_p),
        "amount_paise": amt_p,
        "status": tx.get("status", "COMPLETED"),
        "method": tx.get("method", "WALLET_INTERNAL"),
        "is_simulated": bool(tx.get("is_simulated", False)),
        "reference": tx.get("reference"),
        "description": tx.get("description"),
        "idempotency_key": tx.get("idempotency_key"),
        "balance_after_total": paise_to_rupees(int(tx.get("balance_after_total_paise", 0))),
        "balance_after_reserved": paise_to_rupees(int(tx.get("balance_after_reserved_paise", 0))),
        "balance_after_available": paise_to_rupees(int(tx.get("balance_after_available_paise", 0))),
        "metadata": tx.get("metadata") or {},
        "created_at": tx.get("created_at"),
    }


def resolve_user_household_id(d: Database, user: dict[str, Any]) -> Any:
    """Resolve the verified household_id for the authenticated user. Never returns another household."""
    fam = find_user_family(d, user["_id"])
    if fam and fam.get("household_id") is not None:
        return fam["household_id"]
    if user.get("household_id") is not None:
        return user["household_id"]
    raise HTTPException(403, "Complete household registration to access your household wallet")


def get_or_create_wallet(
    d: Database,
    household_id: Any,
    *,
    session: Optional[ClientSession] = None,
) -> dict[str, Any]:
    """Return the single wallet for `household_id`, creating it idempotently if absent."""
    existing = d.wallets.find_one({"household_id": household_id}, session=session)
    if existing:
        return existing

    now = datetime.now(timezone.utc)
    doc = WalletDoc(
        household_id=household_id,
        total_balance_paise=0,
        reserved_balance_paise=0,
        available_balance_paise=0,
        currency="INR",
        status=WalletStatus.ACTIVE,
        created_at=now,
        updated_at=now,
    ).to_mongo()
    try:
        res = d.wallets.insert_one(doc, session=session)
        doc["_id"] = res.inserted_id
        return doc
    except DuplicateKeyError:
        found = d.wallets.find_one({"household_id": household_id}, session=session)
        if not found:
            raise HTTPException(500, "Failed to initialize household wallet")
        return found


def manual_demo_topup(
    d: Database,
    *,
    household_id: Any,
    user_id: Any,
    amount_rupees: float,
    idempotency_key: Optional[str] = None,
    note: Optional[str] = None,
) -> dict[str, Any]:
    """Credit a household wallet in clearly marked MANUAL_DEMO mode inside a DB transaction."""
    if not is_manual_topup_enabled():
        raise HTTPException(403, "Manual development wallet top-up is currently disabled")

    amount_paise = rupees_to_paise(amount_rupees)
    if amount_paise <= 0:
        raise HTTPException(422, "Top-up amount must be greater than ₹0")
    if amount_paise > 5_000_000:  # ₹50,000 cap
        raise HTTPException(422, "Single manual top-up cannot exceed ₹50,000")

    idem = (idempotency_key or f"topup-{household_id}-{uuid.uuid4().hex}").strip()

    def _txn(session: Optional[ClientSession]) -> dict[str, Any]:
        existing_tx = d.wallet_transactions.find_one({"idempotency_key": idem}, session=session)
        if existing_tx:
            w = get_or_create_wallet(d, household_id, session=session)
            return {"wallet": serialize_wallet(w), "transaction": serialize_wallet_tx(existing_tx), "idempotent_replay": True}

        wallet = get_or_create_wallet(d, household_id, session=session)
        if wallet.get("status") != "ACTIVE":
            raise HTTPException(403, f"Wallet is {wallet.get('status')} and cannot accept top-ups")

        now = datetime.now(timezone.utc)
        updated = d.wallets.find_one_and_update(
            {"_id": wallet["_id"], "status": "ACTIVE"},
            {
                "$inc": {"total_balance_paise": amount_paise, "available_balance_paise": amount_paise},
                "$set": {"updated_at": now},
            },
            return_document=ReturnDocument.AFTER,
            session=session,
        )
        if not updated:
            raise HTTPException(409, "Wallet could not be credited")

        ref = f"DEMO-{uuid.uuid4().hex[:10].upper()}"
        desc = note.strip() if note and note.strip() else f"Manual development top-up of ₹{paise_to_rupees(amount_paise):.2f} (Simulated)"
        tx_doc = WalletTransactionDoc(
            wallet_id=updated["_id"],
            household_id=household_id,
            user_id=user_id,
            type=WalletTxType.TOPUP_MANUAL_DEMO,
            amount_paise=amount_paise,
            status=WalletTxStatus.COMPLETED,
            method="MANUAL_DEMO",
            is_simulated=True,
            reference=ref,
            description=desc,
            idempotency_key=idem,
            balance_after_total_paise=updated["total_balance_paise"],
            balance_after_reserved_paise=updated["reserved_balance_paise"],
            balance_after_available_paise=updated["available_balance_paise"],
            metadata={"mode": "MANUAL_DEMO", "verified_bank_payment": False},
            created_at=now,
        ).to_mongo()
        res = d.wallet_transactions.insert_one(tx_doc, session=session)
        tx_doc["_id"] = res.inserted_id
        return {"wallet": serialize_wallet(updated), "transaction": serialize_wallet_tx(tx_doc), "idempotent_replay": False}

    result = db.run_in_transaction(_txn)
    ledger.append(
        d,
        "wallet_topup_manual_demo",
        {
            "household_id": _id_str(household_id),
            "amount": paise_to_rupees(amount_paise),
            "reference": result["transaction"]["reference"],
            "simulated": True,
        },
    )
    return result


def reserve_for_order(
    d: Database,
    *,
    household_id: Any,
    user_id: Any,
    order_id: Any,
    pool_id: Any,
    amount_paise: int,
    idempotency_key: str,
    description: str,
    session: Optional[ClientSession] = None,
) -> dict[str, Any]:
    """Atomically move `amount_paise` from available_balance into reserved_balance."""
    if amount_paise <= 0:
        raise HTTPException(422, "Reservation amount must be positive")

    existing_tx = d.wallet_transactions.find_one({"idempotency_key": idempotency_key}, session=session)
    if existing_tx:
        w = get_or_create_wallet(d, household_id, session=session)
        return {"wallet": w, "transaction": existing_tx, "idempotent_replay": True}

    wallet = get_or_create_wallet(d, household_id, session=session)
    if wallet.get("status") != "ACTIVE":
        raise HTTPException(403, f"Household wallet is {wallet.get('status')}")

    avail_p = int(wallet.get("available_balance_paise", 0))
    if avail_p < amount_paise:
        shortfall_p = amount_paise - avail_p
        raise HTTPException(
            402,
            detail={
                "code": "INSUFFICIENT_WALLET_BALANCE",
                "message": (
                    f"Insufficient wallet balance. Required ₹{paise_to_rupees(amount_paise):.2f}, "
                    f"available ₹{paise_to_rupees(avail_p):.2f}, shortfall ₹{paise_to_rupees(shortfall_p):.2f}."
                ),
                "required_amount": paise_to_rupees(amount_paise),
                "available_amount": paise_to_rupees(avail_p),
                "shortfall": paise_to_rupees(shortfall_p),
            },
        )

    now = datetime.now(timezone.utc)
    updated = d.wallets.find_one_and_update(
        {
            "_id": wallet["_id"],
            "status": "ACTIVE",
            "available_balance_paise": {"$gte": amount_paise},
        },
        {
            "$inc": {"reserved_balance_paise": amount_paise, "available_balance_paise": -amount_paise},
            "$set": {"updated_at": now},
        },
        return_document=ReturnDocument.AFTER,
        session=session,
    )
    if not updated:
        # Re-read for accurate shortfall in race condition
        fresh = get_or_create_wallet(d, household_id, session=session)
        fresh_avail = int(fresh.get("available_balance_paise", 0))
        shortfall_p = max(0, amount_paise - fresh_avail)
        raise HTTPException(
            402,
            detail={
                "code": "INSUFFICIENT_WALLET_BALANCE",
                "message": f"Insufficient wallet balance. Shortfall ₹{paise_to_rupees(shortfall_p):.2f}.",
                "required_amount": paise_to_rupees(amount_paise),
                "available_amount": paise_to_rupees(fresh_avail),
                "shortfall": paise_to_rupees(shortfall_p),
            },
        )

    tx_doc = WalletTransactionDoc(
        wallet_id=updated["_id"],
        household_id=household_id,
        user_id=user_id,
        order_id=order_id,
        pool_id=pool_id,
        type=WalletTxType.RESERVE,
        amount_paise=amount_paise,
        status=WalletTxStatus.COMPLETED,
        method="WALLET_INTERNAL",
        is_simulated=False,
        reference=f"RES-{_id_str(order_id)}",
        description=description,
        idempotency_key=idempotency_key,
        balance_after_total_paise=updated["total_balance_paise"],
        balance_after_reserved_paise=updated["reserved_balance_paise"],
        balance_after_available_paise=updated["available_balance_paise"],
        metadata={"order_id": _id_str(order_id), "pool_id": _id_str(pool_id)},
        created_at=now,
    ).to_mongo()
    res = d.wallet_transactions.insert_one(tx_doc, session=session)
    tx_doc["_id"] = res.inserted_id
    return {"wallet": updated, "transaction": tx_doc, "idempotent_replay": False}


def capture_and_release_for_order(
    d: Database,
    *,
    household_id: Any,
    user_id: Any,
    order_id: Any,
    pool_id: Any,
    reserved_paise: int,
    capture_paise: int,
    idempotency_prefix: str,
    description: str,
    session: Optional[ClientSession] = None,
) -> dict[str, Any]:
    """Capture `capture_paise` from reserved funds and release any remainder back to available balance."""
    if capture_paise < 0 or reserved_paise < 0 or capture_paise > reserved_paise:
        raise HTTPException(409, "Invalid wallet capture amounts relative to reservation")

    cap_key = f"{idempotency_prefix}:capture"
    rel_key = f"{idempotency_prefix}:release"
    existing_cap = d.wallet_transactions.find_one({"idempotency_key": cap_key}, session=session)
    if existing_cap:
        w = get_or_create_wallet(d, household_id, session=session)
        return {"wallet": w, "captured_paise": capture_paise, "released_paise": reserved_paise - capture_paise, "idempotent_replay": True}

    release_paise = reserved_paise - capture_paise
    now = datetime.now(timezone.utc)
    updated = d.wallets.find_one_and_update(
        {
            "household_id": household_id,
            "reserved_balance_paise": {"$gte": reserved_paise},
            "total_balance_paise": {"$gte": capture_paise},
        },
        {
            "$inc": {
                "total_balance_paise": -capture_paise,
                "reserved_balance_paise": -reserved_paise,
                "available_balance_paise": release_paise,
            },
            "$set": {"updated_at": now},
        },
        return_document=ReturnDocument.AFTER,
        session=session,
    )
    if not updated:
        raise HTTPException(409, "Wallet reservation state mismatch during delivery capture")

    if capture_paise > 0:
        # Compute intermediate balance after capture before release for clear ledger trail
        cap_tx = WalletTransactionDoc(
            wallet_id=updated["_id"],
            household_id=household_id,
            user_id=user_id,
            order_id=order_id,
            pool_id=pool_id,
            type=WalletTxType.CAPTURE,
            amount_paise=capture_paise,
            status=WalletTxStatus.COMPLETED,
            method="WALLET_INTERNAL",
            is_simulated=False,
            reference=f"CAP-{_id_str(order_id)}",
            description=description,
            idempotency_key=cap_key,
            balance_after_total_paise=updated["total_balance_paise"],
            balance_after_reserved_paise=updated["reserved_balance_paise"] + release_paise,
            balance_after_available_paise=updated["available_balance_paise"] - release_paise,
            metadata={"order_id": _id_str(order_id), "pool_id": _id_str(pool_id)},
            created_at=now,
        ).to_mongo()
        d.wallet_transactions.insert_one(cap_tx, session=session)

    if release_paise > 0:
        rel_tx = WalletTransactionDoc(
            wallet_id=updated["_id"],
            household_id=household_id,
            user_id=user_id,
            order_id=order_id,
            pool_id=pool_id,
            type=WalletTxType.RELEASE,
            amount_paise=release_paise,
            status=WalletTxStatus.COMPLETED,
            method="WALLET_INTERNAL",
            is_simulated=False,
            reference=f"REL-{_id_str(order_id)}",
            description=f"Excess reservation released after final delivery price (₹{paise_to_rupees(release_paise):.2f})",
            idempotency_key=rel_key,
            balance_after_total_paise=updated["total_balance_paise"],
            balance_after_reserved_paise=updated["reserved_balance_paise"],
            balance_after_available_paise=updated["available_balance_paise"],
            metadata={"order_id": _id_str(order_id), "pool_id": _id_str(pool_id)},
            created_at=now,
        ).to_mongo()
        d.wallet_transactions.insert_one(rel_tx, session=session)

    return {"wallet": updated, "captured_paise": capture_paise, "released_paise": release_paise, "idempotent_replay": False}


def release_reservation_for_order(
    d: Database,
    *,
    household_id: Any,
    user_id: Any,
    order_id: Any,
    pool_id: Any,
    release_paise: int,
    idempotency_key: str,
    description: str,
    tx_type: WalletTxType = WalletTxType.RELEASE,
    session: Optional[ClientSession] = None,
) -> dict[str, Any]:
    """Idempotently release a reserved amount back to available balance."""
    if release_paise <= 0:
        w = get_or_create_wallet(d, household_id, session=session)
        return {"wallet": w, "released_paise": 0, "idempotent_replay": True}

    existing_tx = d.wallet_transactions.find_one({"idempotency_key": idempotency_key}, session=session)
    if existing_tx:
        w = get_or_create_wallet(d, household_id, session=session)
        return {"wallet": w, "released_paise": release_paise, "idempotent_replay": True}

    now = datetime.now(timezone.utc)
    updated = d.wallets.find_one_and_update(
        {
            "household_id": household_id,
            "reserved_balance_paise": {"$gte": release_paise},
        },
        {
            "$inc": {"reserved_balance_paise": -release_paise, "available_balance_paise": release_paise},
            "$set": {"updated_at": now},
        },
        return_document=ReturnDocument.AFTER,
        session=session,
    )
    if not updated:
        raise HTTPException(409, "Insufficient reserved balance to release")

    tx_doc = WalletTransactionDoc(
        wallet_id=updated["_id"],
        household_id=household_id,
        user_id=user_id,
        order_id=order_id,
        pool_id=pool_id,
        type=tx_type,
        amount_paise=release_paise,
        status=WalletTxStatus.COMPLETED,
        method="WALLET_INTERNAL",
        is_simulated=False,
        reference=f"REL-{_id_str(order_id)}",
        description=description,
        idempotency_key=idempotency_key,
        balance_after_total_paise=updated["total_balance_paise"],
        balance_after_reserved_paise=updated["reserved_balance_paise"],
        balance_after_available_paise=updated["available_balance_paise"],
        metadata={"order_id": _id_str(order_id), "pool_id": _id_str(pool_id)},
        created_at=now,
    ).to_mongo()
    d.wallet_transactions.insert_one(tx_doc, session=session)
    return {"wallet": updated, "released_paise": release_paise, "idempotent_replay": False}


def list_wallet_transactions(
    d: Database,
    household_id: Any,
    *,
    tx_filter: Optional[str] = None,
    limit: int = 100,
) -> list[dict[str, Any]]:
    query: dict[str, Any] = {"household_id": household_id}
    if tx_filter and tx_filter.upper() != "ALL":
        f = tx_filter.upper()
        if f in ("TOPUP", "TOPUP_MANUAL_DEMO"):
            query["type"] = "TOPUP_MANUAL_DEMO"
        elif f in ("RESERVE", "RESERVED"):
            query["type"] = "RESERVE"
        elif f in ("CAPTURE", "CAPTURED"):
            query["type"] = "CAPTURE"
        elif f in ("RELEASE", "RELEASED"):
            query["type"] = "RELEASE"
        elif f in ("REFUND", "REFUNDS"):
            query["type"] = {"$in": ["REFUND", "RELEASE"]}
    rows = list(d.wallet_transactions.find(query).sort("created_at", -1).limit(max(1, min(limit, 500))))
    return [serialize_wallet_tx(r) for r in rows]


def get_wallet_dashboard(d: Database, household_id: Any, *, tx_filter: Optional[str] = None) -> dict[str, Any]:
    wallet = get_or_create_wallet(d, household_id)
    txs = list_wallet_transactions(d, household_id, tx_filter=tx_filter, limit=100)
    return {
        "wallet": serialize_wallet(wallet),
        "transactions": txs,
    }
