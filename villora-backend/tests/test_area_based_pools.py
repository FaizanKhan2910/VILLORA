"""Tests for Area-Based Pool System (Scenarios A-H): parent offering, isolation, backward compatibility, concurrency, and full lifecycle."""
from __future__ import annotations

import os
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor

from fastapi.testclient import TestClient

os.environ["DEV"] = "1"
os.environ["DISABLE_RATE_LIMIT"] = "1"
os.environ["ENABLE_MANUAL_WALLET_TOPUP"] = "1"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app import auth, db as app_db, main as app_main
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestAreaBasedPools(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        self._orig_run_in_txn = app_db.run_in_transaction
        app_db.run_in_transaction = lambda fn, require_txn=False: fn(None)
        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self.client = TestClient(app_main.app)

        # Single cluster with 3 distinct villages (A, B, C)
        self.mock_db.clusters.insert_one({
            "_id": 1, "name": "Kolar Rural Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True,
        })
        self.mock_db.villages.insert_one({"_id": 1, "name": "Village A", "village_code": "VLA", "district": "Kolar", "cluster_id": 1, "is_active": True})
        self.mock_db.villages.insert_one({"_id": 2, "name": "Village B", "village_code": "VLB", "district": "Kolar", "cluster_id": 1, "is_active": True})
        self.mock_db.villages.insert_one({"_id": 3, "name": "Village C", "village_code": "VLC", "district": "Kolar", "cluster_id": 1, "is_active": True})

        # Verified supplier + product serving all 3 villages
        self.mock_db.users.insert_one({
            "_id": 10, "name": "Amul Dairy", "phone": "+919000000010", "role": "SUPPLIER",
            "roles": ["SUPPLIER"], "supplier_id": 1, "village_id": 1, "is_active": True, "is_phone_verified": True,
        })
        self.mock_db.suppliers.insert_one({
            "_id": 1, "user_id": 10, "name": "Amul Dairy", "business_name": "Amul Dairy Co-op",
            "serviceable_clusters": [1], "available_delivery_locations": ["Village A", "Village B", "Village C"],
            "verification_status": "VERIFIED", "is_verified": True, "is_active": True,
            "rating": 4.9, "reliability_score": 100.0, "completed_orders": 0, "cancelled_orders": 0,
        })
        self.sup_headers = {"Authorization": f"Bearer {auth.create_access_token(10, 'SUPPLIER')}"}

        sp_res = self.client.post("/api/supplier/products", headers=self.sup_headers, json={
            "name": "Amul Milk",
            "brand": "Amul",
            "category": "Milk and dairy",
            "unit": "packet",
            "available_stock": 1000,
            "min_order_qty": 1,
            "max_supply_qty": 1000,
            "delivery_available": True,
            "serviceable_clusters": [1],
            "serviceable_villages": ["Village A", "Village B", "Village C"],
            "pricing_tiers": [
                {"min_qty": 1, "max_qty": 99, "price_per_unit": 28},
                {"min_qty": 100, "max_qty": None, "price_per_unit": 25},
            ],
        })
        self.assertEqual(sp_res.status_code, 200, sp_res.text)
        self.sp_id = sp_res.json()["product"]["id"]
        self.master_pid = sp_res.json()["product"].get("product_id")

        # Seed verified buyers in Village A (101, 102, 103), Village B (201), Village C (301)
        self.buyers = {}
        specs = [
            ("A1", 101, 1001, 2001, 1, "Village A", "+919800000101"),
            ("A2", 102, 1002, 2002, 1, "Village A", "+919800000102"),
            ("A3", 103, 1003, 2003, 1, "Village A", "+919800000103"),
            ("B1", 201, 1004, 2004, 2, "Village B", "+919800000201"),
            ("C1", 301, 1005, 2005, 3, "Village C", "+919800000301"),
        ]
        for key, uid, hid, fid, vid, vname, phone in specs:
            self.mock_db.households.insert_one({"_id": hid, "village": vname, "village_id": vid, "name": f"House {key}", "phone": phone, "status": "active"})
            self.mock_db.users.insert_one({"_id": uid, "name": f"User {key}", "phone": phone, "role": "VILLAGER", "roles": ["VILLAGER"], "village_id": vid, "village_name": vname, "household_id": hid, "is_active": True, "is_phone_verified": True})
            self.mock_db.families.insert_one({"_id": fid, "household_id": hid, "family_code": f"FAM-{key}", "family_name": f"Family {key}", "family_name_normalized": f"family {key.lower()}", "primary_contact_user_id": uid, "member_user_ids": [uid], "member_count": 3, "verification_status": "VERIFIED", "verified_by": 99, "is_active": True})
            hdr = {"Authorization": f"Bearer {auth.create_access_token(uid, 'VILLAGER')}"}
            self.assertEqual(self.client.post("/api/wallet/topup", headers=hdr, json={"amount": 10000}).status_code, 200)
            self.buyers[key] = hdr

    def tearDown(self):
        app_main.app.dependency_overrides.clear()
        app_db.run_in_transaction = self._orig_run_in_txn

    def _create_multi_village_pool(self, villages: list[str], moq=100, max_qty=500):
        r = self.client.post("/api/supplier/pools", headers=self.sup_headers, json={
            "supplier_product_id": self.sp_id,
            "villages": villages,
            "minimum_quantity": moq,
            "maximum_quantity": max_qty,
            "quantity_unit": "packet",
            "collection_duration_days": 3,
        })
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()

    def test_scenario_a_single_village_pool(self):
        r = self.client.post("/api/supplier/pools", headers=self.sup_headers, json={
            "supplier_product_id": self.sp_id,
            "village": "Village A",
            "minimum_quantity": 50,
            "maximum_quantity": 200,
            "quantity_unit": "packet",
            "collection_duration_days": 3,
        })
        self.assertEqual(r.status_code, 200, r.text)
        body = r.json()
        self.assertTrue(body["ok"])
        self.assertEqual(body["pool"]["village"], "Village A")
        self.assertEqual(len(body["pools"]), 1)
        self.assertIsNotNone(body["pool"]["parent_offering_id"])

    def test_scenario_b_c_d_e_multi_village_creation_and_strict_isolation(self):
        # Scenario B: Create 1 offering for Villages A, B, C -> 3 independent pool IDs
        created = self._create_multi_village_pool(["Village A", "Village B", "Village C"], moq=100, max_qty=500)
        pools = created["pools"]
        self.assertEqual(len(pools), 3)
        by_village = {p["village"]: p for p in pools}
        self.assertEqual(set(by_village.keys()), {"Village A", "Village B", "Village C"})
        ids = {p["id"] for p in pools}
        self.assertEqual(len(ids), 3)
        parent_ids = {p["parent_offering_id"] for p in pools}
        self.assertEqual(len(parent_ids), 1)
        agg_ids = {p["aggregation_group_id"] for p in pools}
        self.assertEqual(len(agg_ids), 1)

        pool_a = by_village["Village A"]
        pool_b = by_village["Village B"]
        pool_c = by_village["Village C"]

        # Scenario E: Buyer from Village A sees Village A pool, cannot join Village B's pool
        dash_a = self.client.get("/api/villager/dashboard", headers=self.buyers["A1"]).json()
        self.assertEqual([p["village"] for p in dash_a["pools"]], ["Village A"])
        match_a = self.client.post("/api/pools/match", headers=self.buyers["A1"], json={"product_id": pool_a["product_id"], "brand": "Amul"}).json()
        self.assertEqual(match_a["pool_id"], pool_a["id"])

        cross_join = self.client.post(f"/api/pools/{pool_b['id']}/join", headers=self.buyers["A1"], json={"qty": 10})
        self.assertEqual(cross_join.status_code, 403)

        # Scenario C: Quantity isolation
        self.assertEqual(self.client.post(f"/api/pools/{pool_a['id']}/join", headers=self.buyers["A1"], json={"qty": 80}).status_code, 200)
        pa_after = self.client.get(f"/api/pools/{pool_a['id']}").json()
        pb_after = self.client.get(f"/api/pools/{pool_b['id']}").json()
        pc_after = self.client.get(f"/api/pools/{pool_c['id']}").json()
        self.assertEqual(pa_after["total_qty"], 80.0)
        self.assertEqual(pb_after["total_qty"], 0.0)
        self.assertEqual(pc_after["total_qty"], 0.0)

        # Scenario D: Status isolation (Village B reaches MOQ -> TARGET_REACHED; A & C remain OPEN)
        self.assertEqual(self.client.post(f"/api/pools/{pool_b['id']}/join", headers=self.buyers["B1"], json={"qty": 120}).status_code, 200)
        pa_s = self.client.get(f"/api/pools/{pool_a['id']}").json()
        pb_s = self.client.get(f"/api/pools/{pool_b['id']}").json()
        pc_s = self.client.get(f"/api/pools/{pool_c['id']}").json()
        self.assertEqual(pa_s["state"], "OPEN")
        self.assertEqual(pb_s["state"], "TARGET_REACHED")
        self.assertEqual(pc_s["state"], "OPEN")

        # Supplier dashboard shows offering summary with combined demand = 80 + 120 + 0 = 200
        sup_list = self.client.get("/api/supplier/pools", headers=self.sup_headers).json()
        self.assertEqual(len(sup_list["offerings"]), 1)
        off = sup_list["offerings"][0]
        self.assertEqual(off["area_count"], 3)
        self.assertEqual(off["combined_qty"], 200.0)
        self.assertEqual(off["moq_reached_count"], 1)

    def test_scenario_f_legacy_standalone_pools_remain_compatible(self):
        # Insert a legacy pool without parent_offering_id or is_area_instance
        self.mock_db.pools.insert_one({
            "_id": 999,
            "product_id": 77,
            "brand": "Legacy",
            "cluster_id": 1,
            "village": "Village A",
            "state": "OPEN",
            "created_by_supplier": True,
            "supplier_id": 1,
            "shop_price": 50.0,
            "tiers": [{"from_qty": 0, "to_qty": None, "price": 50.0}],
            "minimum_demand": 10,
            "maximum_demand": 100,
        })
        self.mock_db.products.insert_one({"_id": 77, "name_en": "Legacy Rice", "brand": "Legacy", "unit": "kg", "shop_price": 50.0, "is_active": True, "available_clusters": [1]})
        p = self.client.get("/api/pools/999")
        self.assertEqual(p.status_code, 200)
        self.assertEqual(p.json()["id"], 999)
        j = self.client.post("/api/pools/999/join", headers=self.buyers["A1"], json={"qty": 5})
        self.assertEqual(j.status_code, 200, j.text)

    def test_scenario_g_concurrency_on_area_pool(self):
        created = self._create_multi_village_pool(["Village A", "Village B"], moq=50, max_qty=100)
        pool_a = next(p for p in created["pools"] if p["village"] == "Village A")
        pool_b = next(p for p in created["pools"] if p["village"] == "Village B")

        def _join(key: str, qty: float):
            return self.client.post(f"/api/pools/{pool_a['id']}/join", headers=self.buyers[key], json={"qty": qty})

        with ThreadPoolExecutor(max_workers=3) as ex:
            futures = [ex.submit(_join, k, 20) for k in ("A1", "A2", "A3")]
            results = [f.result() for f in futures]

        self.assertTrue(all(r.status_code == 200 for r in results), [r.text for r in results])
        pa = self.client.get(f"/api/pools/{pool_a['id']}").json()
        pb = self.client.get(f"/api/pools/{pool_b['id']}").json()
        self.assertEqual(pa["total_qty"], 60.0)
        self.assertEqual(pa["order_count"], 3)
        self.assertEqual(pb["total_qty"], 0.0)

    def test_scenario_h_area_pool_full_order_and_settlement_lifecycle(self):
        created = self._create_multi_village_pool(["Village A", "Village B"], moq=50, max_qty=200)
        pool_a = next(p for p in created["pools"] if p["village"] == "Village A")
        pool_b = next(p for p in created["pools"] if p["village"] == "Village B")

        # Join Village A with 100 packets (unlocks tier 2 price ₹25/packet; initial hold at ₹28 = ₹2800)
        j = self.client.post(f"/api/pools/{pool_a['id']}/join", headers=self.buyers["A1"], json={"qty": 100})
        self.assertEqual(j.status_code, 200, j.text)
        self.assertEqual(j.json()["hold_amount"], 2800.0)

        # Confirm Village A only -> Village B stays OPEN
        conf = self.client.post(f"/api/supplier/pools/{pool_a['id']}/confirm", headers=self.sup_headers, json={})
        self.assertEqual(conf.status_code, 200, conf.text)
        self.assertEqual(conf.json()["pool"]["state"], "CONFIRMED")
        self.assertEqual(self.client.get(f"/api/pools/{pool_b['id']}").json()["state"], "OPEN")

        # Verify OTP & capture wallet for Village A order
        dash = self.client.get("/api/villager/dashboard", headers=self.buyers["A1"]).json()
        ord_a = dash["orders"][0]
        self.assertEqual(ord_a["pool_id"], pool_a["id"])
        ver = self.client.post(
            f"/api/supplier/deliveries/{ord_a['delivery_id']}/verify-otp",
            headers=self.sup_headers,
            json={"otp": ord_a["pickup_otp"]},
        )
        self.assertEqual(ver.status_code, 200, ver.text)
        self.assertEqual(ver.json()["captured_amount"], 2500.0)
        self.assertEqual(ver.json()["released_amount"], 300.0)
        self.assertEqual(self.client.get(f"/api/pools/{pool_a['id']}").json()["state"], "COMPLETED")
        self.assertEqual(self.client.get(f"/api/pools/{pool_b['id']}").json()["state"], "OPEN")
