import json, os, time
from typing import Optional
from fastapi import APIRouter, Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from . import db, ledger
from .auction import award, commit_hash, next_tier, unit_price

app = FastAPI(title="Villora API")
app.add_middleware(CORSMiddleware, allow_origins=os.environ.get("CORS", "http://localhost:5173").split(","),
                   allow_methods=["*"], allow_headers=["*"])
api = APIRouter(prefix="/api")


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


def pool_view(c, p):
    tiers = json.loads(p["tiers"])
    r = c.execute("SELECT COALESCE(SUM(qty),0) q, COUNT(*) n FROM orders WHERE pool_id=? AND status IN ('held','charged')",
                  (p["id"],)).fetchone()
    nq, npz = next_tier(tiers, r["q"])
    return {"id": p["id"], "village": p["village"], "product": p["product"], "unit": p["unit"], "state": p["state"],
            "shop_price": p["shop_price"], "total_qty": r["q"], "households": r["n"],
            "current_unit_price": unit_price(tiers, r["q"]), "next_tier_qty": nq, "next_tier_price": npz, "tiers": tiers}


def get_pool(c, pid):
    p = c.execute("SELECT * FROM pools WHERE id=?", (pid,)).fetchone()
    if not p:
        raise HTTPException(404, "pool not found")
    return p


@api.get("/health")
def health():
    return {"ok": True}


@api.get("/pools")
def pools(c=Depends(db.get_db)):
    return [pool_view(c, p) for p in c.execute("SELECT * FROM pools")]


@api.get("/pools/{pid}")
def pool(pid: int, c=Depends(db.get_db)):
    return pool_view(c, get_pool(c, pid))


@api.post("/pools/{pid}/orders")
def order(pid: int, o: OrderIn, c=Depends(db.get_db)):
    p = get_pool(c, pid)
    if p["state"] != "OPEN":
        raise HTTPException(409, "pool is not open")
    if o.qty <= 0:
        raise HTTPException(422, "qty must be positive")
    if not c.execute("SELECT 1 FROM households WHERE id=?", (o.household_id,)).fetchone():
        raise HTTPException(404, "household not found")
    limit = o.limit_price or p["shop_price"]
    hold = round(o.qty * limit, 2)             # hold the most they could pay; refund the difference after award
    try:
        c.execute("INSERT INTO orders(pool_id,household_id,qty,limit_price,hold,status) VALUES(?,?,?,?,?,'held')",
                  (pid, o.household_id, o.qty, limit, hold))
    except Exception:
        raise HTTPException(409, "household already has an order in this pool")
    ledger.append(c, "order_held", {"pool": pid, "household": o.household_id, "qty": o.qty, "hold": hold})
    return pool_view(c, p)


@api.post("/pools/{pid}/close")
def close(pid: int, c=Depends(db.get_db)):
    p = get_pool(c, pid)
    if p["state"] != "OPEN":
        raise HTTPException(409, "pool is not open")
    c.execute("UPDATE pools SET state='BIDDING' WHERE id=?", (pid,))
    ledger.append(c, "pool_closed_for_orders", {"pool": pid})
    return {"state": "BIDDING"}


@api.post("/pools/{pid}/bids/commit")
def commit(pid: int, b: CommitIn, c=Depends(db.get_db)):
    if get_pool(c, pid)["state"] != "BIDDING":
        raise HTTPException(409, "pool is not accepting bids")
    try:
        c.execute("INSERT INTO bids(pool_id,supplier_id,commit_hash,committed_at) VALUES(?,?,?,?)",
                  (pid, b.supplier_id, b.commit_hash, time.time_ns()))
    except Exception:
        raise HTTPException(409, "supplier already committed")
    ledger.append(c, "bid_committed", {"pool": pid, "supplier": b.supplier_id, "hash": b.commit_hash})
    return {"ok": True}


@api.post("/pools/{pid}/bids/reveal")
def reveal(pid: int, r: RevealIn, c=Depends(db.get_db)):
    get_pool(c, pid)
    row = c.execute("SELECT * FROM bids WHERE pool_id=? AND supplier_id=?", (pid, r.supplier_id)).fetchone()
    if not row:
        raise HTTPException(404, "no commitment from this supplier")
    ok = commit_hash(r.bid, r.nonce) == row["commit_hash"]
    if ok:                                     # a bad attempt never overwrites a valid reveal
        c.execute("UPDATE bids SET reveal_json=?, valid=1 WHERE id=?", (json.dumps(r.bid), row["id"]))
    ledger.append(c, "bid_revealed" if ok else "reveal_rejected", {"pool": pid, "supplier": r.supplier_id, "bid": r.bid if ok else None})
    return {"valid": ok}


@api.post("/pools/{pid}/award")
def do_award(pid: int, c=Depends(db.get_db)):
    p = get_pool(c, pid)
    if p["state"] != "BIDDING":
        raise HTTPException(409, "pool is not in bidding")
    orders = [{"id": o["id"], "qty": o["qty"], "limit": o["limit_price"], "hold": o["hold"]}
              for o in c.execute("SELECT * FROM orders WHERE pool_id=? AND status='held'", (pid,))]
    bids = []
    for b in c.execute("SELECT b.*, s.name, s.rating FROM bids b JOIN suppliers s ON s.id=b.supplier_id WHERE pool_id=?", (pid,)):
        rv = json.loads(b["reveal_json"]) if b["reveal_json"] else {"tiers": [], "delivery_fee": 0}
        bids.append({"supplier_id": b["supplier_id"], "supplier": b["name"], "rating": b["rating"], "revealed_ok": bool(b["valid"]),
                     "committed_at": b["committed_at"], "delivery_fee": rv["delivery_fee"], "tiers": rv["tiers"]})
    res = award(orders, bids, p["shop_price"])
    if not res:
        for o in orders:
            c.execute("UPDATE orders SET refunded=hold, status='refunded' WHERE id=?", (o["id"],))
        c.execute("UPDATE pools SET state='FAILED' WHERE id=?", (pid,))
        ledger.append(c, "pool_failed", {"pool": pid})
        return {"state": "FAILED", "reason": "not enough valid bids or demand; every hold refunded"}
    kept = set(res["kept"])
    for o in orders:
        if o["id"] in kept:
            charge = round(o["qty"] * res["effective"], 2)
            c.execute("UPDATE orders SET charged=?, refunded=?, status='charged' WHERE id=?", (charge, round(o["hold"] - charge, 2), o["id"]))
        else:
            c.execute("UPDATE orders SET refunded=hold, status='dropped' WHERE id=?", (o["id"],))
    c.execute("INSERT INTO awards(pool_id,supplier_id,final_qty,unit_price,delivery_fee,effective_unit_price,total) VALUES(?,?,?,?,?,?,?)",
              (pid, res["supplier_id"], res["qty"], res["unit_price"], res["delivery_fee"], res["effective"], res["total"]))
    c.execute("UPDATE pools SET state='AWARDED' WHERE id=?", (pid,))
    out = {k: v for k, v in res.items() if k != "kept"}
    ledger.append(c, "award", {"pool": pid, **out})
    return {"state": "AWARDED", **out}


@api.get("/pools/{pid}/orders")
def orders(pid: int, c=Depends(db.get_db)):
    return [dict(r) for r in c.execute("SELECT * FROM orders WHERE pool_id=?", (pid,))]


@api.get("/ledger")
def ledger_list(c=Depends(db.get_db)):
    return [dict(r) for r in c.execute("SELECT * FROM ledger ORDER BY id")]


@api.get("/ledger/verify")
def ledger_verify(c=Depends(db.get_db)):
    return ledger.verify(c)


@api.post("/dev/reset")
def reset():
    if os.environ.get("DEV", "1") != "1":
        raise HTTPException(403, "disabled")
    db.init(reset=True)
    return {"ok": True}


app.include_router(api)
