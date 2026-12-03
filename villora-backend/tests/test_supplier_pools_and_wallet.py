"""End-to-end tests for Supplier-Controlled Pools + Household Wallet System (all 8 scenarios)."""
from __future__ import annotations

import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

os.environ["DEV"] = "1"
os.environ["DISABLE_RATE_LIMIT"] = "1"
os.environ["ENABLE_MANUAL_WALLET_TOPUP"] = "1"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app import auth, db as app_db, main as app_main
from app.services import scheduler as scheduler_svc
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestSupplierPoolsAndWallet(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        self._orig_run_in_txn = app_db.run_in_transaction
        app_db.run_in_transaction = lambda fn, require_txn=False: fn(None)
        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self.client = TestClient(app_main.app)

        # Seed cluster & village
        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar Rural Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "cluster_id": 1, "is_active": True})

        # Seed verified supplier + product
        self.mock_db.users.insert_one({"_id": 10, "name": "Kolar Dairy", "phone": "+919000000010", "role": "SUPPLIER", "roles": ["SUPPLIER"], "supplier_id": 1, "village_id": 1, "is_active": True, "is_phone_verified": True})
        self.mock_db.suppliers.insert_one({
            "_id": 1, "user_id": 10, "name": "Kolar Dairy", "business_name": "Kolar Dairy Co-op",
            "serviceable_clusters": [1], "available_delivery_locations": ["Chinnapura"],
            "verification_status": "VERIFIED", "is_verified": True, "is_active": True,
            "rating": 4.8, "reliability_score": 100.0, "completed_orders": 0, "cancelled_orders": 0,
        })
        self.sup_headers = {"Authorization": f"Bearer {auth.create_access_token(10, 'SUPPLIER')}"}

        sp_res = self.client.post("/api/supplier/products", headers=self.sup_headers, json={
            "name": "Fresh Milk",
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
        })
        self.assertEqual(sp_res.status_code, 200, sp_res.text)
        self.sp_id = sp_res.json()["product"]["id"]

        # Seed 3 verified households & families
        self.v_headers = {}
        for idx, (uid, hid, fid, phone, name) in enumerate([
            (101, 1001, 2001, "+919800000101", "Asha Family"),
            (102, 1002, 2002, "+919800000102", "Babu Family"),
            (103, 1003, 2003, "+919800000103", "Chitra Family"),
        ], start=1):
            self.mock_db.households.insert_one({"_id": hid, "village": "Chinnapura", "village_id": 1, "name": f"House {idx}", "phone": phone, "status": "active"})
            self.mock_db.users.insert_one({"_id": uid, "name": name, "phone": phone, "role": "VILLAGER", "roles": ["VILLAGER"], "village_id": 1, "village_name": "Chinnapura", "household_id": hid, "is_active": True, "is_phone_verified": True})
            self.mock_db.families.insert_one({"_id": fid, "household_id": hid, "family_code": f"FAM-{idx}", "family_name": name, "family_name_normalized": name.lower(), "primary_contact_user_id": uid, "member_user_ids": [uid], "member_count": 3, "verification_status": "VERIFIED", "verified_by": 99, "is_active": True})
            self.v_headers[idx] = {"Authorization": f"Bearer {auth.create_access_token(uid, 'VILLAGER')}"}

    def tearDown(self):
        app_main.app.dependency_overrides.clear()
        app_db.run_in_transaction = self._orig_run_in_txn

    def _create_milk_pool(self, moq=100, max_qty=200, addl_days=2, duration_days=3):
        r = self.client.post("/api/supplier/pools", headers=self.sup_headers, json={
            "supplier_product_id": self.sp_id,
            "village": "Chinnapura",
            "minimum_quantity": moq,
            "maximum_quantity": max_qty,
            "quantity_unit": "litre",
            "collection_duration_days": duration_days,
            "additional_collection_days": addl_days,
            "expected_delivery_hours": 12,
        })
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()["pool"]

    def test_scenario_1_successful_pool_lifecycle_and_otp_capture(self):
        pool = self._create_milk_pool(moq=100, max_qty=200, addl_days=2)
        pid = pool["id"]

        # Top up households
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 5000}).status_code, 200)
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v_headers[2], json={"amount": 5000}).status_code, 200)
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v_headers[3], json={"amount": 5000}).status_code, 200)

        # Villager 1 orders 60L (held at ₹60/L = ₹3600)
        j1 = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 60})
        self.assertEqual(j1.status_code, 200, j1.text)
        self.assertEqual(j1.json()["hold_amount"], 3600.0)

        # Villager 2 orders 40L -> total 100L -> reaches MOQ -> TARGET_REACHED (stays open!)
        j2 = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[2], json={"qty": 40})
        self.assertEqual(j2.status_code, 200, j2.text)

        p_after = self.client.get(f"/api/pools/{pid}").json()
        self.assertEqual(p_after["state"], "TARGET_REACHED")
        self.assertEqual(p_after["total_qty"], 100.0)
        self.assertIsNotNone(p_after["target_reached_at"])

        # Villager 3 can STILL join after TARGET_REACHED!
        j3 = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[3], json={"qty": 20})
        self.assertEqual(j3.status_code, 200, j3.text)

        # Supplier confirms fulfilment (READY TO FULFIL) at tier price ₹50/L
        conf = self.client.post(f"/api/supplier/pools/{pid}/confirm", headers=self.sup_headers, json={})
        self.assertEqual(conf.status_code, 200, conf.text)
        self.assertEqual(conf.json()["pool"]["state"], "CONFIRMED")
        self.assertEqual(conf.json()["pool"]["current_unit_price"], 50.0)

        # Supplier updates delivery stages
        for stage in ("PREPARING", "DISPATCHED", "DELIVERED_TO_PICKUP_POINT"):
            st_res = self.client.post(f"/api/supplier/pools/{pid}/delivery-stage", headers=self.sup_headers, json={"stage": stage})
            self.assertEqual(st_res.status_code, 200, st_res.text)

        # Supplier CANNOT mark COMPLETED without OTP
        bad_stage = self.client.post(f"/api/supplier/pools/{pid}/delivery-stage", headers=self.sup_headers, json={"stage": "COMPLETED"})
        self.assertEqual(bad_stage.status_code, 403)

        # Household 1 verifies OTP: reserved ₹3600 (60*60), final ₹3000 (60*50), excess ₹600 released!
        dash1 = self.client.get("/api/villager/dashboard", headers=self.v_headers[1]).json()
        ord1 = dash1["orders"][0]
        otp1 = ord1["pickup_otp"]
        deliv1 = ord1["delivery_id"]

        ver1 = self.client.post(f"/api/supplier/deliveries/{deliv1}/verify-otp", headers=self.sup_headers, json={"otp": otp1})
        self.assertEqual(ver1.status_code, 200, ver1.text)
        self.assertEqual(ver1.json()["captured_amount"], 3000.0)
        self.assertEqual(ver1.json()["released_amount"], 600.0)

        # Wallet 1 reflects ₹5000 - ₹3000 = ₹2000 available, ₹0 reserved
        w1 = self.client.get("/api/wallet", headers=self.v_headers[1]).json()["wallet"]
        self.assertEqual(w1["total_balance"], 2000.0)
        self.assertEqual(w1["reserved_balance"], 0.0)
        self.assertEqual(w1["available_balance"], 2000.0)

        # Complete remaining 2 households -> pool becomes COMPLETED
        for idx in (2, 3):
            d_i = self.client.get("/api/villager/dashboard", headers=self.v_headers[idx]).json()
            o_i = d_i["orders"][0]
            vi = self.client.post(f"/api/supplier/deliveries/{o_i['delivery_id']}/verify-otp", headers=self.sup_headers, json={"otp": o_i["pickup_otp"]})
            self.assertEqual(vi.status_code, 200, vi.text)

        final_pool = self.client.get(f"/api/supplier/pools/{pid}", headers=self.sup_headers).json()["pool"]
        self.assertEqual(final_pool["state"], "COMPLETED")

    def test_scenario_2_insufficient_wallet_and_manual_topup(self):
        pool = self._create_milk_pool(moq=50, max_qty=200)
        pid = pool["id"]

        # Villager has ₹200; 10L @ ₹60 = ₹600 required -> rejected with 402
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 200}).status_code, 200)
        fail_ord = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 10})
        self.assertEqual(fail_ord.status_code, 402)
        detail = fail_ord.json()["detail"]
        self.assertEqual(detail["code"], "INSUFFICIENT_WALLET_BALANCE")
        self.assertEqual(detail["required_amount"], 600.0)
        self.assertEqual(detail["available_amount"], 200.0)
        self.assertEqual(detail["shortfall"], 400.0)

        # Add ₹500 via manual demo top-up -> total ₹700 -> order succeeds
        top = self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 500})
        self.assertEqual(top.status_code, 200)
        self.assertEqual(top.json()["transaction"]["method"], "MANUAL_DEMO")
        self.assertTrue(top.json()["transaction"]["is_simulated"])

        ok_ord = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 10})
        self.assertEqual(ok_ord.status_code, 200, ok_ord.text)
        w = self.client.get("/api/wallet", headers=self.v_headers[1]).json()["wallet"]
        self.assertEqual(w["reserved_balance"], 600.0)
        self.assertEqual(w["available_balance"], 100.0)

    def test_scenario_3_supplier_extends_collection_within_limits(self):
        pool = self._create_milk_pool(moq=10, max_qty=200)
        pid = pool["id"]
        self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 2000})
        self.client.post("/api/wallet/topup", headers=self.v_headers[2], json={"amount": 2000})

        self.assertEqual(self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 10}).status_code, 200)
        ext = self.client.post(f"/api/supplier/pools/{pid}/extend", headers=self.sup_headers, json={"reason": "Wait for more families", "additional_days": 2})
        self.assertEqual(ext.status_code, 200, ext.text)
        self.assertEqual(ext.json()["pool"]["state"], "EXTENDED")
        self.assertEqual(ext.json()["pool"]["extension_count"], 1)

        # New household can join after extension, existing order intact
        self.assertEqual(self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[2], json={"qty": 5}).status_code, 200)
        p_now = self.client.get(f"/api/pools/{pid}").json()
        self.assertEqual(p_now["total_qty"], 15.0)

        # Second extension works, third exceeds max_extension_count (2) -> 409
        self.assertEqual(self.client.post(f"/api/supplier/pools/{pid}/extend", headers=self.sup_headers, json={"reason": "Final extension", "additional_days": 1}).status_code, 200)
        over = self.client.post(f"/api/supplier/pools/{pid}/extend", headers=self.sup_headers, json={"reason": "Too many", "additional_days": 1})
        self.assertEqual(over.status_code, 409)

    def test_scenario_4_supplier_cancels_and_releases_wallets(self):
        pool = self._create_milk_pool(moq=50, max_qty=200)
        pid = pool["id"]
        self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 1000})
        self.assertEqual(self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 10}).status_code, 200)

        # Reason is mandatory
        bad = self.client.post(f"/api/supplier/pools/{pid}/cancel", headers=self.sup_headers, json={"reason": ""})
        self.assertEqual(bad.status_code, 422)

        # Cancel with reason -> releases wallet reservation
        can = self.client.post(f"/api/supplier/pools/{pid}/cancel", headers=self.sup_headers, json={"reason": "Dairy plant maintenance"})
        self.assertEqual(can.status_code, 200, can.text)
        self.assertEqual(can.json()["pool"]["state"], "CANCELLED")
        self.assertEqual(can.json()["released_orders"], 1)

        w = self.client.get("/api/wallet", headers=self.v_headers[1]).json()["wallet"]
        self.assertEqual(w["reserved_balance"], 0.0)
        self.assertEqual(w["available_balance"], 1000.0)

        # Cancellation history recorded
        hist = self.client.get("/api/supplier/cancellations", headers=self.sup_headers).json()["cancellations"]
        self.assertEqual(len(hist), 1)

    def test_scenario_5_and_8_deadline_expiry_and_timeout_fallback(self):
        pool = self._create_milk_pool(moq=100, max_qty=200, addl_days=0)
        pid = pool["id"]
        self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 1000})
        self.assertEqual(self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 10}).status_code, 200)

        # Simulate server offline past closes_at
        past = datetime.now(timezone.utc) - timedelta(hours=1)
        self.mock_db.pools.update_one({"_id": pid}, {"$set": {"closes_at": past}})

        res1 = scheduler_svc.process_pool_deadlines(self.mock_db)
        self.assertEqual(res1["moved_to_awaiting_supplier"], 1)
        self.assertEqual(self.client.get(f"/api/pools/{pid}").json()["state"], "AWAITING_SUPPLIER")

        # Simulate supplier decision timeout -> FAILED & wallet released
        self.mock_db.pools.update_one({"_id": pid}, {"$set": {"decision_deadline": past}})
        res2 = scheduler_svc.process_pool_deadlines(self.mock_db)
        self.assertEqual(res2["timed_out_failed"], 1)
        self.assertEqual(self.client.get(f"/api/pools/{pid}").json()["state"], "FAILED")

        w = self.client.get("/api/wallet", headers=self.v_headers[1]).json()["wallet"]
        self.assertEqual(w["reserved_balance"], 0.0)
        self.assertEqual(w["available_balance"], 1000.0)

    def test_scenario_6_duplicate_requests_idempotency(self):
        pool = self._create_milk_pool(moq=10, max_qty=200)
        pid = pool["id"]
        self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 2000})

        # Same order submitted twice with same idempotency_key
        r1 = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 10, "idempotency_key": "dup-ord-1"})
        r2 = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 10, "idempotency_key": "dup-ord-1"})
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r2.status_code, 200)
        self.assertTrue(r2.json()["idempotent_replay"])

        w = self.client.get("/api/wallet", headers=self.v_headers[1]).json()["wallet"]
        self.assertEqual(w["reserved_balance"], 600.0)

        # Confirm & verify OTP twice -> second returns 409, no double deduction
        self.assertEqual(self.client.post(f"/api/supplier/pools/{pid}/confirm", headers=self.sup_headers, json={}).status_code, 200)
        ord1 = self.client.get("/api/villager/dashboard", headers=self.v_headers[1]).json()["orders"][0]
        v1 = self.client.post(f"/api/supplier/deliveries/{ord1['delivery_id']}/verify-otp", headers=self.sup_headers, json={"otp": ord1["pickup_otp"]})
        v2 = self.client.post(f"/api/supplier/deliveries/{ord1['delivery_id']}/verify-otp", headers=self.sup_headers, json={"otp": ord1["pickup_otp"]})
        self.assertEqual(v1.status_code, 200)
        self.assertEqual(v2.status_code, 409)

        w_after = self.client.get("/api/wallet", headers=self.v_headers[1]).json()["wallet"]
        self.assertEqual(w_after["total_balance"], 1400.0)

    def test_scenario_7_maximum_capacity_enforcement(self):
        pool = self._create_milk_pool(moq=10, max_qty=25)
        pid = pool["id"]
        self.client.post("/api/wallet/topup", headers=self.v_headers[1], json={"amount": 5000})
        self.client.post("/api/wallet/topup", headers=self.v_headers[2], json={"amount": 5000})

        self.assertEqual(self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[1], json={"qty": 20}).status_code, 200)
        over = self.client.post(f"/api/pools/{pid}/join", headers=self.v_headers[2], json={"qty": 10})
        self.assertEqual(over.status_code, 409)
        self.assertIn("maximum capacity", over.json()["detail"].lower())
