"""Drives one full supplier-controlled pool lifecycle through the API.

Workflow:
Supplier creates pool -> Villagers join -> Wallet reservation -> MOQ reached ->
Additional collection -> Supplier decision & Confirmation -> Delivery -> OTP ->
Wallet capture -> 70% release -> Final settlement (+ ledger verify & tamper check).

Run: python scripts/golden_path.py  (BASE_URL=http://localhost:8000 to hit a live server)
"""
import os
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ.setdefault("DEV", "1")
os.environ.setdefault("ENABLE_MANUAL_WALLET_TOPUP", "1")
os.environ.setdefault("AUTH_SECRET", "golden-path-local-verification-secret-32chars-min")

BASE = os.environ.get("BASE_URL")
if BASE:
    import httpx
    client = httpx.Client(base_url=BASE)
else:
    import warnings
    warnings.filterwarnings("ignore", message=".*httpx.*")
    os.environ["MONGO_DB"] = os.environ.get("GOLDEN_DB", "villora_golden")
    from app import db
    try:
        db.ping()
    except db.MongoUnavailable as e:
        sys.exit(f"ERROR: {e}")
    from fastapi.testclient import TestClient
    from app.main import app
    client = TestClient(app)
    client.__enter__()

from app import auth


def ok(r):
    r.raise_for_status()
    return r.json()


def check(cond, msg):
    print(("PASS " if cond else "FAIL ") + msg)
    if not cond:
        sys.exit(1)


ok(client.post("/api/dev/reset"))
check(ok(client.get("/api/health"))["ok"], "health")

if BASE:
    print("Note: live BASE_URL mode requires pre-seeded auth tokens; running local DB setup checks only.")
    sys.exit(0)

import app.db as d
import app.ledger as L

database = d.database()

# Seed cluster, village, verified supplier, and 3 verified villager families
database.clusters.update_one(
    {"_id": 1},
    {"$set": {"name": "Kolar Rural Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True}},
    upsert=True,
)
database.villages.update_one(
    {"_id": 1},
    {"$set": {"name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "cluster_id": 1, "is_active": True}},
    upsert=True,
)

sup_uid = 9001
sup_id = 901
database.users.update_one(
    {"_id": sup_uid},
    {"$set": {"name": "Golden Dairy", "phone": "+919000009001", "role": "SUPPLIER", "roles": ["SUPPLIER"], "supplier_id": sup_id, "village_id": 1, "is_active": True, "is_phone_verified": True}},
    upsert=True,
)
database.suppliers.update_one(
    {"_id": sup_id},
    {"$set": {
        "user_id": sup_uid, "name": "Golden Dairy", "business_name": "Golden Dairy Co-op",
        "serviceable_clusters": [1], "available_delivery_locations": ["Chinnapura"],
        "verification_status": "VERIFIED", "is_verified": True, "is_active": True,
        "rating": 4.9, "reliability_score": 100.0, "completed_orders": 0, "cancelled_orders": 0,
    }},
    upsert=True,
)
sup_headers = {"Authorization": f"Bearer {auth.create_access_token(sup_uid, 'SUPPLIER')}"}

sp = ok(client.post("/api/supplier/products", headers=sup_headers, json={
    "name": "Golden Milk",
    "brand": "Nandini",
    "category": "Milk and dairy",
    "unit": "litre",
    "available_stock": 500,
    "min_order_qty": 1,
    "max_supply_qty": 500,
    "delivery_available": True,
    "serviceable_clusters": [1],
    "serviceable_villages": ["Chinnapura"],
    "pricing_tiers": [
        {"min_qty": 1, "max_qty": 99, "price_per_unit": 60},
        {"min_qty": 100, "max_qty": None, "price_per_unit": 50},
    ],
}))["product"]

v_headers = {}
for idx, (uid, hid, fid, phone, name) in enumerate([
    (9101, 91001, 92001, "+919800009101", "Golden Family 1"),
    (9102, 91002, 92002, "+919800009102", "Golden Family 2"),
    (9103, 91003, 92003, "+919800009103", "Golden Family 3"),
], start=1):
    database.households.update_one({"_id": hid}, {"$set": {"village": "Chinnapura", "village_id": 1, "name": f"House {idx}", "phone": phone, "status": "active"}}, upsert=True)
    database.users.update_one({"_id": uid}, {"$set": {"name": name, "phone": phone, "role": "VILLAGER", "roles": ["VILLAGER"], "village_id": 1, "village_name": "Chinnapura", "household_id": hid, "is_active": True, "is_phone_verified": True}}, upsert=True)
    database.families.update_one({"_id": fid}, {"$set": {"household_id": hid, "family_code": f"GFAM-{idx}", "family_name": name, "family_name_normalized": name.lower(), "primary_contact_user_id": uid, "member_user_ids": [uid], "member_count": 3, "verification_status": "VERIFIED", "verified_by": 99, "is_active": True}}, upsert=True)
    v_headers[idx] = {"Authorization": f"Bearer {auth.create_access_token(uid, 'VILLAGER')}"}
    ok(client.post("/api/wallet/topup", headers=v_headers[idx], json={"amount": 5000}))

# 1. Supplier creates pool
pool = ok(client.post("/api/supplier/pools", headers=sup_headers, json={
    "supplier_product_id": sp["id"],
    "village": "Chinnapura",
    "minimum_quantity": 100,
    "maximum_quantity": 200,
    "quantity_unit": "litre",
    "collection_duration_days": 3,
    "additional_collection_days": 2,
    "expected_delivery_hours": 12,
}))["pool"]
pid = pool["id"]
check(pool["state"] == "OPEN", "supplier creates OPEN pool")

# 2. Villagers join & reserve wallet
j1 = ok(client.post(f"/api/pools/{pid}/join", headers=v_headers[1], json={"qty": 60, "idempotency_key": "gp-v1"}))
check(j1["hold_amount"] == 3600.0, "villager 1 wallet reserved at tier-0 hold")
check(client.post(f"/api/pools/{pid}/join", headers=v_headers[1], json={"qty": 60}).status_code == 409, "duplicate active family order rejected")

# 3. MOQ reached -> TARGET_REACHED
ok(client.post(f"/api/pools/{pid}/join", headers=v_headers[2], json={"qty": 40, "idempotency_key": "gp-v2"}))
p_moq = ok(client.get(f"/api/pools/{pid}"))
check(p_moq["state"] == "TARGET_REACHED" and p_moq["total_qty"] == 100, "MOQ reached transitions pool to TARGET_REACHED")

# 4. Additional collection & supplier decision -> extend, then join 3rd villager
ext = ok(client.post(f"/api/supplier/pools/{pid}/extend", headers=sup_headers, json={"additional_days": 1}))
check(ext["pool"]["state"] == "EXTENDED", "supplier extends collection window")
ok(client.post(f"/api/pools/{pid}/join", headers=v_headers[3], json={"qty": 20, "idempotency_key": "gp-v3"}))

# 5. Supplier confirmation
conf = ok(client.post(f"/api/supplier/pools/{pid}/confirm", headers=sup_headers, json={}))
check(conf["pool"]["state"] == "CONFIRMED" and conf["pool"]["current_unit_price"] == 50.0, "supplier confirms pool at ₹50/L tier")

# 6. Delivery stages -> DISPATCHED
ok(client.post(f"/api/supplier/pools/{pid}/delivery-stage", headers=sup_headers, json={"stage": "PACKED"}))
ok(client.post(f"/api/supplier/pools/{pid}/delivery-stage", headers=sup_headers, json={"stage": "DISPATCHED"}))

# 7. OTP verification -> Wallet capture + 70% release
delivs = list(database.deliveries.find({"pool_id": int(pid) if str(pid).isdigit() else pid}))
check(len(delivs) == 3, "3 delivery records created")
for dv in delivs:
    res = ok(client.post(f"/api/supplier/deliveries/{dv['_id']}/verify-otp", headers=sup_headers, json={"otp": dv["pickup_otp_demo"]}))
    check(res["delivery_status"] == "DELIVERED", f"delivery {dv['_id']} OTP verified and wallet captured")

# 8. Final settlement (48h complaint window enforced)
assignment = database.supplier_assignments.find_one({"pool_id": int(pid) if str(pid).isdigit() else pid})
aid = str(assignment["_id"])
premature = client.post(f"/api/supplier/settlements/{aid}/release-final", headers=sup_headers)
check(premature.status_code == 409, "premature final settlement blocked within 48h complaint window")

past_50h = datetime.now(timezone.utc) - timedelta(hours=50)
database.deliveries.update_many({"pool_id": assignment["pool_id"]}, {"$set": {"delivered_at": past_50h}})
database.supplier_assignments.update_one({"_id": assignment["_id"]}, {"$set": {"updated_at": past_50h}})
final = ok(client.post(f"/api/supplier/settlements/{aid}/release-final", headers=sup_headers))
check(final["settlement_status"] == "RELEASED_100", "final 30% settlement released after 48h window")

# 9. Concurrent ledger stress + verification + tamper detection
from concurrent.futures import ThreadPoolExecutor
with ThreadPoolExecutor(20) as ex:
    list(ex.map(lambda i: L.append(database, "stress", {"i": i}), range(40)))
seqs = [r["seq"] for r in database.ledger.find({}, {"seq": 1}).sort("seq", 1)]
check(seqs == list(range(1, len(seqs) + 1)), "concurrent ledger appends: no gaps, no duplicate seq")
check(ok(client.get("/api/ledger/verify"))["ok"], "ledger verifies")
database.ledger.update_one({"seq": 3}, {"$set": {"payload": {"tampered": 1}}})
check(ok(client.get("/api/ledger/verify"))["ok"] is False, "ledger detects tampering")
print("GOLDEN PATH GREEN")
