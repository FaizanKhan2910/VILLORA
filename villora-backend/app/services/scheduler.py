"""Database-backed deadline processor for supplier-controlled pools (no Redis/Celery)."""
from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from pymongo import ReturnDocument
from pymongo.database import Database

from .. import db, ledger
from . import supplier_pools as sp_svc

logger = logging.getLogger("villora.scheduler")

SUPPLIER_DECISION_WINDOW_HOURS = 24


def process_pool_deadlines(d: Database, *, now: datetime | None = None) -> dict[str, int]:
    """Idempotently process all expired collection and supplier-decision deadlines in MongoDB.

    Safe to call on startup, on a background interval, or directly in tests.
    """
    ts = now or datetime.now(timezone.utc)
    moved_to_extended = 0
    moved_to_awaiting = 0
    timed_out_failed = 0

    # 1. Expired collection deadlines for supplier-controlled pools
    expired_query = {
        "created_by_supplier": True,
        "state": {"$in": ["open", "OPEN", "target_reached", "TARGET_REACHED", "extended", "EXTENDED"]},
        "closes_at": {"$lte": ts},
    }
    for pool in d.pools.find(expired_query):
        pid = pool["_id"]
        state_up = str(pool.get("state", "")).upper()
        addl_days = int(pool.get("additional_collection_days", 0))
        addl_applied = bool(pool.get("additional_collection_applied", False))

        # Apply configured additional collection window once if MOQ was reached
        if state_up == "TARGET_REACHED" and addl_days > 0 and not addl_applied:
            prev_closes = pool.get("closes_at") or ts
            if isinstance(prev_closes, datetime) and prev_closes.tzinfo is None:
                prev_closes = prev_closes.replace(tzinfo=timezone.utc)
            new_closes = max(ts, prev_closes) + timedelta(days=addl_days)
            upd = d.pools.find_one_and_update(
                {"_id": pid, "state": {"$in": ["target_reached", "TARGET_REACHED"]}, "additional_collection_applied": {"$ne": True}},
                {
                    "$set": {
                        "state": "EXTENDED",
                        "closes_at": new_closes,
                        "additional_collection_applied": True,
                        "updated_at": ts,
                    }
                },
                return_document=ReturnDocument.AFTER,
            )
            if upd:
                moved_to_extended += 1
                ledger.append(
                    d,
                    "pool_additional_collection_started",
                    {"pool_id": str(pid), "new_closes_at": new_closes.isoformat()},
                    related_pool_id=pid,
                )
                sp_svc._notify_users(
                    d,
                    sp_svc._pool_household_user_ids(d, pid),
                    title="Additional Collection Period Active",
                    message=f"Pool #{pid} ({pool.get('village')}) entered additional collection until {new_closes.strftime('%d %b %I:%M %p')}.",
                    metadata={"pool_id": str(pid), "state": "EXTENDED"},
                )
                continue

        # Otherwise move to AWAITING_SUPPLIER
        decision_deadline = ts + timedelta(hours=SUPPLIER_DECISION_WINDOW_HOURS)
        upd = d.pools.find_one_and_update(
            {"_id": pid, "state": {"$in": ["open", "OPEN", "target_reached", "TARGET_REACHED", "extended", "EXTENDED"]}},
            {
                "$set": {
                    "state": "AWAITING_SUPPLIER",
                    "decision_deadline": decision_deadline,
                    "updated_at": ts,
                }
            },
            return_document=ReturnDocument.AFTER,
        )
        if upd:
            moved_to_awaiting += 1
            total_qty, hh_count, _ = sp_svc._pool_basket_stats(d, pid)
            moq = float(pool.get("minimum_demand", 0))
            ledger.append(
                d,
                "pool_awaiting_supplier_decision",
                {"pool_id": str(pid), "total_qty": total_qty, "moq": moq, "households": hh_count},
                related_pool_id=pid,
            )
            if pool.get("supplier_id") is not None:
                sup = d.suppliers.find_one({"_id": pool["supplier_id"]}, {"user_id": 1})
                if sup and sup.get("user_id") is not None:
                    sp_svc._notify_users(
                        d,
                        [sup["user_id"]],
                        title="Action Required: Pool Collection Closed",
                        message=f"Pool #{pid} ({pool.get('village')}) collected {total_qty} units from {hh_count} households (MOQ: {moq}). Please confirm, extend, or cancel.",
                        metadata={"pool_id": str(pid), "state": "AWAITING_SUPPLIER"},
                    )

    # 2. Expired supplier decision deadlines -> automatic FAILED & wallet release
    timeout_query = {
        "created_by_supplier": True,
        "state": {"$in": ["awaiting_supplier", "AWAITING_SUPPLIER"]},
        "decision_deadline": {"$lte": ts},
    }
    for pool in d.pools.find(timeout_query):
        try:
            sp_svc.execute_pool_cancellation_and_release(
                d,
                pool=pool,
                supplier_id=pool.get("supplier_id"),
                reason="Supplier did not respond before decision deadline",
                decision_type="AUTO_CANCELLED",
                target_state="FAILED",
            )
            timed_out_failed += 1
        except Exception as exc:
            logger.warning("Failed processing timeout for pool %s: %s", pool.get("_id"), exc)

    return {
        "moved_to_extended": moved_to_extended,
        "moved_to_awaiting_supplier": moved_to_awaiting,
        "timed_out_failed": timed_out_failed,
    }


async def deadline_worker_loop(stop_event: asyncio.Event, interval_seconds: float = 20.0) -> None:
    """Periodic background loop that runs deadline checks against MongoDB."""
    while not stop_event.is_set():
        try:
            d = db.database()
            await asyncio.to_thread(process_pool_deadlines, d)
        except Exception as exc:
            logger.warning("Deadline worker iteration error: %s", exc)
        try:
            await asyncio.wait_for(stop_event.wait(), timeout=interval_seconds)
        except asyncio.TimeoutError:
            continue
