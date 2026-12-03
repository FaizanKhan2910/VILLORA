"""Authenticated in-process WebSocket hub for real-time pool, wallet, and delivery notifications (no Redis)."""
from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from typing import Any, Optional

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

from . import auth, db
from .services.onboarding import find_user_family

logger = logging.getLogger("villora.ws")

router = APIRouter()


class ConnectionManager:
    """In-memory WebSocket channel registry; MongoDB remains the sole source of truth."""

    def __init__(self) -> None:
        self._channels: dict[str, set[WebSocket]] = defaultdict(set)
        self._socket_channels: dict[WebSocket, set[str]] = defaultdict(set)
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    async def connect(self, ws: WebSocket, initial_channels: list[str]) -> None:
        await ws.accept()
        for ch in initial_channels:
            self._channels[ch].add(ws)
            self._socket_channels[ws].add(ch)

    def subscribe(self, ws: WebSocket, channel: str) -> None:
        self._channels[channel].add(ws)
        self._socket_channels[ws].add(channel)

    def unsubscribe(self, ws: WebSocket, channel: str) -> None:
        self._channels[channel].discard(ws)
        self._socket_channels[ws].discard(channel)

    def disconnect(self, ws: WebSocket) -> None:
        for ch in list(self._socket_channels.pop(ws, ())):
            self._channels[ch].discard(ws)
            if not self._channels[ch]:
                self._channels.pop(ch, None)

    async def broadcast_async(self, channel: str, event: str, data: dict[str, Any]) -> None:
        sockets = list(self._channels.get(channel, ()))
        if not sockets:
            return
        msg = json.dumps({"event": event, "channel": channel, "data": data}, default=str)
        dead: list[WebSocket] = []
        for ws in sockets:
            try:
                await ws.send_text(msg)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    def broadcast(self, channel: str, event: str, data: dict[str, Any]) -> None:
        """Thread-safe broadcast usable from sync FastAPI route handlers."""
        if not self._channels.get(channel):
            return
        try:
            loop = self._loop or asyncio.get_running_loop()
        except RuntimeError:
            return
        if loop.is_closed():
            return
        if loop.is_running():
            asyncio.run_coroutine_threadsafe(self.broadcast_async(channel, event, data), loop)


manager = ConnectionManager()


def emit_pool_update(d: Any, pool_id: Any, *, event: str = "pool_updated") -> None:
    """Broadcast authoritative pool state snapshot from MongoDB to pool, cluster, and supplier subscribers."""
    from .services import supplier_pools as sp_svc

    p = d.pools.find_one({"_id": pool_id})
    if not p:
        return
    view = sp_svc.build_supplier_pool_view(d, p, include_orders=False)
    manager.broadcast(f"pool:{pool_id}", event, view)
    if p.get("cluster_id") is not None:
        manager.broadcast(f"cluster:{p['cluster_id']}", event, view)
    if p.get("supplier_id") is not None:
        manager.broadcast(f"supplier:{p['supplier_id']}", event, view)


def emit_wallet_update(household_id: Any, wallet_payload: dict[str, Any], *, event: str = "wallet_updated") -> None:
    manager.broadcast(f"household:{household_id}", event, wallet_payload)


@router.websocket("/ws")
async def websocket_endpoint(ws: WebSocket, token: Optional[str] = Query(default=None)):
    if not token:
        await ws.close(code=4001, reason="Authentication token required")
        return

    d = db.database()
    try:
        user = auth.get_current_user(authorization=f"Bearer {token}", d=d)
    except Exception:
        await ws.close(code=4001, reason="Invalid or expired token")
        return

    manager.set_loop(asyncio.get_running_loop())
    channels = [f"user:{user['_id']}"]

    fam = find_user_family(d, user["_id"])
    hh_id = fam.get("household_id") if fam else user.get("household_id")
    if hh_id is not None:
        channels.append(f"household:{hh_id}")

    vid = user.get("village_id")
    if vid is not None:
        v = d.villages.find_one({"_id": vid}, {"cluster_id": 1})
        if v and v.get("cluster_id") is not None:
            channels.append(f"cluster:{v['cluster_id']}")

    if user.get("supplier_id") is not None:
        channels.append(f"supplier:{user['supplier_id']}")

    await manager.connect(ws, channels)
    await ws.send_text(json.dumps({"event": "connected", "channels": channels}))

    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue
            action = msg.get("action")
            if action == "subscribe_pool" and msg.get("pool_id") is not None:
                pid = auth.parse_entity_id(str(msg["pool_id"]))
                pool = d.pools.find_one({"_id": pid})
                if not pool:
                    continue
                # Authorization: supplier of pool, or villager in same cluster, or admin/verifier
                is_sup = user.get("supplier_id") is not None and pool.get("supplier_id") == user.get("supplier_id")
                is_admin = auth.has_role(user, "ADMIN") or auth.has_role(user, "CAPTAIN")
                user_cluster = None
                if vid is not None:
                    vdoc = d.villages.find_one({"_id": vid}, {"cluster_id": 1})
                    user_cluster = vdoc.get("cluster_id") if vdoc else None
                same_cluster = pool.get("cluster_id") is None or user_cluster is None or pool.get("cluster_id") == user_cluster
                if is_sup or is_admin or same_cluster:
                    manager.subscribe(ws, f"pool:{pid}")
            elif action == "unsubscribe_pool" and msg.get("pool_id") is not None:
                pid = auth.parse_entity_id(str(msg["pool_id"]))
                manager.unsubscribe(ws, f"pool:{pid}")
            elif action == "ping":
                await ws.send_text(json.dumps({"event": "pong"}))
    except WebSocketDisconnect:
        manager.disconnect(ws)
    except Exception:
        manager.disconnect(ws)
