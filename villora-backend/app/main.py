import os, time
from typing import Optional
from bson import ObjectId
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError
from . import db, ledger
from .auction import award, commit_hash, next_tier, unit_price
from .routes_catalog import router as catalog_router
from .routes_onboarding import router as onboarding_router

app = FastAPI(title="Villora API")
app.add_middleware(CORSMiddleware, allow_origins=os.environ.get("CORS", "http://localhost:5173").split(","),
                   allow_methods=["*"], allow_headers=["*"])
api = APIRouter(prefix="/api")
LIVE = ["held", "charged"]                      # order statuses that count toward the basket
VIEWER_TTL_SECONDS = 15.0
_POOL_VIEWERS: dict[str, dict[str, float]] = {}


def _prune_and_count_viewers(pid) -> int:
    key = str(pid)
    bucket = _POOL_VIEWERS.get(key)
    if not bucket:
        return 0
    now = time.monotonic()
    stale = [vid for vid, ts in bucket.items() if now - ts > VIEWER_TTL_SECONDS]
    for vid in stale:
        bucket.pop(vid, None)
    return len(bucket)


class PresenceIn(BaseModel):
    viewer_id: str


@app.on_event("startup")
def _start():
    db.init()


class OrderIn(BaseModel):
    household_id: int
    qty: float
    limit_price: Optional[float] = None


class CommitIn(BaseModel):
    supplier_id: int
    commit_hash: str


class RevealIn(BaseModel):
    supplier_id: int
    bid: dict          # {"tiers": [...], "delivery_fee": number}
    nonce: str


def jsonable(doc):
    """Mongo doc -> API dict: _id becomes id, ObjectIds become strings."""
    out = {("id" if k == "_id" else k): (str(v) if isinstance(v, ObjectId) else v) for k, v in doc.items()}
    return out


# ---------- helpers: live basket total, place order ----------

def basket(d, pid):
    """Rule 2: never stored, always summed from orders."""
    r = next(d.orders.aggregate([
        {"$match": {"pool_id": pid, "status": {"$in": LIVE}}},
        {"$group": {"_id": None, "total_qty": {"$sum": "$qty"}, "order_count": {"$sum": 1},
                    "hset": {"$addToSet": "$household_id"}}},
    ]), None)
    return (r["total_qty"], len(r["hset"]), r["order_count"]) if r else (0, 0, 0)


def _recent_pool_activities(d, pid, unit: str):
    rows = list(d.orders.find({"pool_id": pid, "status": {"$in": LIVE}}).sort("created_at", -1).limit(8))
    if not rows:
        return []
    fids = [r["family_id"] for r in rows if r.get("family_id") is not None]
    hids = [r["household_id"] for r in rows if r.get("household_id") is not None]
    fams = {f["_id"]: f.get("family_name") for f in d.families.find({"_id": {"$in": fids}}, {"family_name": 1})} if fids else {}
    hhs = {h["_id"]: h.get("name") for h in d.households.find({"_id": {"$in": hids}}, {"name": 1})} if hids else {}
    out = []
    for r in rows:
        label = fams.get(r.get("family_id")) or hhs.get(r.get("household_id")) or f"Family #{r.get('household_id')}"
        out.append({
            "id": str(r["_id"]),
            "type": "joined",
            "household_name": label,
            "qty": r["qty"],
            "unit": unit,
            "created_at": r.get("created_at"),
        })
    return out


def pool_view(d, p):
    q, n, oc = basket(d, p["_id"])
    prod = d.products.find_one({"_id": p["product_id"]}) or {}
    tiers = p.get("tiers", [])
    nq, npz = next_tier(tiers, q)
    remaining = max(0.0, round(nq - q, 2)) if nq is not None else None
    last_tier_qty = max((t.get("from_qty", 0) for t in tiers), default=300)
    target_qty = max(last_tier_qty, 50)
    state_upper = str(p.get("state", "open")).upper()
    unit = prod.get("unit") or "unit"
    award_info = p.get("award") if state_upper in ("AWARDED", "IN_DELIVERY", "SETTLED") else None
    return {
        "id": str(p["_id"]) if isinstance(p["_id"], ObjectId) else p["_id"],
        "village": p["village"],
        "cluster_id": str(p["cluster_id"]) if isinstance(p.get("cluster_id"), ObjectId) else p.get("cluster_id"),
        "product_id": str(p["product_id"]) if isinstance(p["product_id"], ObjectId) else p["product_id"],
        "product": prod.get("name_en") or prod.get("name"),
        "product_kn": prod.get("name_kn"),
        "brand": p.get("brand") or prod.get("brand") or "Standard",
        "category": prod.get("category", "groceries"),
        "images": prod.get("images", []),
        "unit": unit,
        "state": state_upper,
        "opens_at": p.get("opens_at"),
        "closes_at": p.get("closes_at"),
        "minimum_demand": p.get("minimum_demand", 0),
        "maximum_demand": p.get("maximum_demand"),
        "target_qty": target_qty,
        "shop_price": p["shop_price"],
        "total_qty": q,
        "households": n,
        "order_count": oc,
        "current_unit_price": unit_price(tiers, q),
        "next_tier_qty": nq,
        "next_tier_price": npz,
        "remaining_to_next_tier": remaining,
        "tiers": tiers,
        "award": award_info,
        "recent_activities": _recent_pool_activities(d, p["_id"], unit),
        "active_viewers": _prune_and_count_viewers(p["_id"]),
    }


def get_pool(d, pid):
    p = d.pools.find_one({"_id": pid})
    if not p:
        raise HTTPException(404, "pool not found")
    return p


def place_order(d, pid, household_id, qty, limit_price=None):
    p = get_pool(d, pid)
    if p["state"] != "open":
        raise HTTPException(409, "pool is not open")
    if qty <= 0:
        raise HTTPException(422, "qty must be positive")
    h = d.households.find_one({"_id": household_id}, {"status": 1})
    if not h:
        raise HTTPException(404, "household not found")
    if h.get("status") != "active":
        raise HTTPException(409, "household is not active")
    limit = limit_price or p["shop_price"]
    hold = round(qty * limit, 2)                 # hold the most they could pay; refund the difference after award
    doc = {"pool_id": pid, "household_id": household_id, "order_scope": "household", "qty": qty, "limit_price": limit,
           "hold": hold, "charged": 0, "refunded": 0, "status": "held", "created_at": time.time()}
    try:
        oid = d.orders.insert_one(doc).inserted_id   # one self-contained document; atomic on its own
    except DuplicateKeyError:                        # Rule 1: unique (pool_id, household_id) index
        raise HTTPException(409, "household already has an order in this pool")
    ledger.append(d, "order_held", {"pool": pid, "household": household_id, "qty": qty, "hold": hold})
    return p, str(oid)


# ---------- routes ----------

@api.get("/health")
def health(d=Depends(db.get_db)):
    d.command("ping")
    return {"ok": True}


@api.get("/products")
def products(d=Depends(db.get_db)):
    return [jsonable(p) for p in d.products.find().sort("_id", 1)]


@api.get("/households")
def households(village: Optional[str] = None, d=Depends(db.get_db)):
    return [jsonable(h) for h in d.households.find({"village": village} if village else {}).sort("_id", 1)]


@api.get("/pools")
def pools(d=Depends(db.get_db)):
    return [pool_view(d, p) for p in d.pools.find().sort("_id", 1)]


@api.get("/pools/{pid}")
def pool(pid: int, d=Depends(db.get_db)):
    return pool_view(d, get_pool(d, pid))


@api.post("/pools/{pid}/presence")
def pool_presence_ping(pid: int, body: PresenceIn, d=Depends(db.get_db)):
    get_pool(d, pid)
    key = str(pid)
    bucket = _POOL_VIEWERS.setdefault(key, {})
    bucket[body.viewer_id] = time.monotonic()
    return {"active_viewers": _prune_and_count_viewers(pid)}


@api.delete("/pools/{pid}/presence")
def pool_presence_leave(pid: int, viewer_id: str):
    key = str(pid)
    bucket = _POOL_VIEWERS.get(key)
    if bucket:
        bucket.pop(viewer_id, None)
    return {"active_viewers": _prune_and_count_viewers(pid)}


@api.post("/pools/{pid}/orders")
def order(pid: int, o: OrderIn, d=Depends(db.get_db)):
    p, oid = place_order(d, pid, o.household_id, o.qty, o.limit_price)
    return pool_view(d, p) | {"order_id": oid}


@api.post("/pools/{pid}/close")
def close(pid: int, d=Depends(db.get_db)):
    get_pool(d, pid)
    if d.pools.update_one({"_id": pid, "state": "open"}, {"$set": {"state": "bidding"}}).modified_count == 0:
        raise HTTPException(409, "pool is not open")
    ledger.append(d, "pool_closed_for_orders", {"pool": pid})
    return {"state": "BIDDING"}


@api.post("/pools/{pid}/bids/commit")
def commit(pid: int, b: CommitIn, d=Depends(db.get_db)):
    if get_pool(d, pid)["state"] != "bidding":
        raise HTTPException(409, "pool is not accepting bids")
    if not d.suppliers.find_one({"_id": b.supplier_id}, {"_id": 1}):
        raise HTTPException(404, "supplier not found")
    try:
        d.bids.insert_one({"pool_id": pid, "supplier_id": b.supplier_id, "commit_hash": b.commit_hash,
                           "committed_at": time.time_ns(), "reveal": None, "valid": False})
    except DuplicateKeyError:
        raise HTTPException(409, "supplier already committed")
    ledger.append(d, "bid_committed", {"pool": pid, "supplier": b.supplier_id, "hash": b.commit_hash})
    return {"ok": True}


@api.post("/pools/{pid}/bids/reveal")
def reveal(pid: int, r: RevealIn, d=Depends(db.get_db)):
    get_pool(d, pid)
    row = d.bids.find_one({"pool_id": pid, "supplier_id": r.supplier_id})
    if not row:
        raise HTTPException(404, "no commitment from this supplier")
    ok = commit_hash(r.bid, r.nonce) == row["commit_hash"]
    if ok:                                     # a bad attempt never overwrites a valid reveal
        d.bids.update_one({"_id": row["_id"]}, {"$set": {"reveal": r.bid, "valid": True}})
    ledger.append(d, "bid_revealed" if ok else "reveal_rejected", {"pool": pid, "supplier": r.supplier_id, "bid": r.bid if ok else None})
    return {"valid": ok}


@api.post("/pools/{pid}/award")
def do_award(pid: int, d=Depends(db.get_db)):
    get_pool(d, pid)
    # Atomic claim: only one request can move bidding -> awarding, so the award can never run twice.
    p = d.pools.find_one_and_update({"_id": pid, "state": "bidding"}, {"$set": {"state": "awarding"}},
                                    return_document=ReturnDocument.AFTER)
    if not p:
        raise HTTPException(409, "pool is not in bidding")
    orders = [{"id": o["_id"], "qty": o["qty"], "limit": o["limit_price"], "hold": o["hold"]}
              for o in d.orders.find({"pool_id": pid, "status": "held"})]
    sup = {s["_id"]: s for s in d.suppliers.find()}
    bids = []
    for b in d.bids.find({"pool_id": pid}):
        rv = b["reveal"] or {"tiers": [], "delivery_fee": 0}
        s = sup.get(b["supplier_id"], {"name": "?", "rating": 0})
        bids.append({"supplier_id": b["supplier_id"], "supplier": s["name"], "rating": s["rating"], "revealed_ok": bool(b["valid"]),
                     "committed_at": b["committed_at"], "delivery_fee": rv["delivery_fee"], "tiers": rv["tiers"]})
    res = award(orders, bids, p["shop_price"])
    if not res:
        for o in orders:
            d.orders.update_one({"_id": o["id"], "status": "held"}, {"$set": {"refunded": o["hold"], "status": "refunded"}})
            d.payments.update_one(
                {"order_line_id": o["id"], "status": "held"},
                {"$set": {"refunded_amount": o["hold"], "status": "refunded"}},
            )
        d.pools.update_one({"_id": pid}, {"$set": {"state": "failed"}})
        ledger.append(d, "pool_failed", {"pool": pid})
        return {"state": "FAILED", "reason": "not enough valid bids or demand; every hold refunded"}
    kept = set(res["kept"])
    for o in orders:                           # each order settles itself in one atomic single-document update
        if o["id"] in kept:
            charge = round(o["qty"] * res["effective"], 2)
            refund = round(o["hold"] - charge, 2)
            upd = {"charged": charge, "refunded": refund, "status": "charged"}
            pay_upd = {"charged_amount": charge, "refunded_amount": refund, "status": "charged"}
        else:
            upd = {"refunded": o["hold"], "status": "dropped"}
            pay_upd = {"refunded_amount": o["hold"], "status": "refunded"}
        d.orders.update_one({"_id": o["id"], "status": "held"}, {"$set": upd})
        d.payments.update_one({"order_line_id": o["id"], "status": "held"}, {"$set": pay_upd})
    out = {k: v for k, v in res.items() if k != "kept"}
    d.pools.update_one({"_id": pid}, {"$set": {"state": "awarded", "award": out}})   # award lives on the pool doc
    ledger.append(d, "award", {"pool": pid, **out})
    return {"state": "AWARDED", **out}


@api.get("/pools/{pid}/orders")
def orders(pid: int, d=Depends(db.get_db)):
    return [jsonable(o) for o in d.orders.find({"pool_id": pid}).sort("_id", 1)]


@api.get("/ledger")
def ledger_list(d=Depends(db.get_db)):
    return [jsonable({k: v for k, v in r.items() if k != "_id"}) | {"id": r["seq"]} for r in d.ledger.find().sort("seq", 1)]


@api.get("/ledger/verify")
def ledger_verify(d=Depends(db.get_db)):
    return ledger.verify(d)


@api.post("/dev/reset")
def reset():
    if os.environ.get("DEV", "1") != "1":
        raise HTTPException(403, "disabled")
    db.init(reset=True)
    return {"ok": True}


app.include_router(api)
app.include_router(onboarding_router)
app.include_router(catalog_router)
