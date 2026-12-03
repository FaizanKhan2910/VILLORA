"""Drives one full pool through the API. Run: python scripts/golden_path.py  (BASE_URL=http://localhost:8000 to hit a live server)"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
BASE = os.environ.get("BASE_URL")
if BASE:
    import httpx
    client = httpx.Client(base_url=BASE)
else:
    import warnings
    warnings.filterwarnings("ignore", message=".*httpx.*")   # harmless starlette TestClient notice
    os.environ["MONGO_DB"] = os.environ.get("GOLDEN_DB", "villora_golden")   # throwaway db; never your real 'villora' data
    from app import db
    try:
        db.ping()
    except db.MongoUnavailable as e:
        sys.exit(f"ERROR: {e}")
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)
    client.__enter__()          # runs startup, seeds the database
from app.auction import commit_hash

ok = lambda r: (r.raise_for_status(), r.json())[1]
def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        sys.exit(1)

ok(client.post("/api/dev/reset"))
check(ok(client.get("/api/health"))["ok"], "health")
for h in range(1, 129):                                           # 128 families, 2 litres each
    pool = ok(client.post("/api/pools/1/orders", json={"household_id": h, "qty": 2}))
check(pool["total_qty"] == 256 and pool["current_unit_price"] == 125, "pool total 256 litres unlocks tier Rs 125")
check(client.post("/api/pools/1/orders", json={"household_id": 1, "qty": 2}).status_code == 409, "duplicate order rejected")
ok(client.post("/api/pools/1/close"))
T = lambda a, b, c, d: [dict(from_qty=0, to_qty=49, price=a), dict(from_qty=50, to_qty=149, price=b),
                        dict(from_qty=150, to_qty=299, price=c), dict(from_qty=300, to_qty=None, price=d)]
bids = {1: dict(tiers=T(146, 131, 125, 121), delivery_fee=300), 2: dict(tiers=T(145, 129, 123, 120), delivery_fee=200),
        3: dict(tiers=T(148, 133, 126, 122), delivery_fee=0), 4: dict(tiers=T(160, 155, 152, 150), delivery_fee=0),
        5: dict(tiers=T(140, 120, 110, 100), delivery_fee=0)}   # supplier 5 is below the rating floor
for sid, b in bids.items():
    ok(client.post("/api/pools/1/bids/commit", json={"supplier_id": sid, "commit_hash": commit_hash(b, f"n{sid}")}))
for sid, b in bids.items():
    check(ok(client.post("/api/pools/1/bids/reveal", json={"supplier_id": sid, "bid": b, "nonce": f"n{sid}"}))["valid"], f"supplier {sid} reveal verified")
bad = client.post("/api/pools/1/bids/reveal", json={"supplier_id": 1, "bid": bids[2], "nonce": "wrong"}).json()
check(bad["valid"] is False, "wrong nonce or altered bid is rejected")
res = ok(client.post("/api/pools/1/award"))
print(res)
check(res["state"] == "AWARDED" and res["supplier"] == "Tumkur Mill", "lowest valid bid wins; overpriced and low-rated bids ignored")
orders = ok(client.get("/api/pools/1/orders"))
o = orders[0]
check(o["status"] == "charged" and abs(o["charged"] + o["refunded"] - o["hold"]) < 0.01 and o["refunded"] > 0, "charged winning price and refunded the difference")
if not BASE:                                                   # 40 simultaneous appends must still form one unbroken chain
    from concurrent.futures import ThreadPoolExecutor
    import app.db as d, app.ledger as L
    with ThreadPoolExecutor(20) as ex:
        list(ex.map(lambda i: L.append(d.database(), "stress", {"i": i}), range(40)))
    seqs = [r["seq"] for r in d.database().ledger.find({}, {"seq": 1}).sort("seq", 1)]
    check(seqs == list(range(1, len(seqs) + 1)), "concurrent ledger appends: no gaps, no duplicate seq")
check(ok(client.get("/api/ledger/verify"))["ok"], "ledger verifies")
if not BASE:                                                   # tamper test edits the local test database
    import app.db as d
    d.database().ledger.update_one({"seq": 3}, {"$set": {"payload": {"tampered": 1}}})
    check(ok(client.get("/api/ledger/verify"))["ok"] is False, "ledger detects tampering")
print("GOLDEN PATH GREEN")
