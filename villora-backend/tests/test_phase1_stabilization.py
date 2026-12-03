"""Targeted tests for Phase 1 stabilization fixes (Tasks 2, 3, 4, 7, 8)."""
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
from app.models import hash_pickup_otp
from app.services import dashboard as dashboard_svc
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestPhase1Stabilization(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        self._orig_run_in_txn = app_db.run_in_transaction
        app_db.run_in_transaction = lambda fn, require_txn=False: fn(None)
        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self.client = TestClient(app_main.app)

        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "cluster_id": 1, "is_active": True})
        self.mock_db.products.insert_one({
            "_id": 11, "catalogue_id": "milk-nandini", "product_group": "milk",
            "name_en": "Milk", "category": "Milk and dairy", "brand": "Nandini",
            "unit": "litre", "shop_price": 60.0, "is_active": True, "available_clusters": [1],
        })
        self.mock_db.pools.insert_one({
            "_id": 1, "product_id": 11, "brand": "Nandini", "cluster_id": 1, "village_id": 1,
            "village": "Chinnapura", "state": "OPEN", "created_by_supplier": True,
            "shop_price": 60.0, "tiers": [{"from_qty": 0, "to_qty": None, "price": 50.0}],
            "minimum_demand": 10, "maximum_demand": 500,
        })

        self.mock_db.households.insert_one({"_id": 101, "village": "Chinnapura", "village_id": 1, "name": "H1", "phone": "+919800000101", "status": "active"})
        self.mock_db.users.insert_one({"_id": 101, "name": "U1", "phone": "+919800000101", "role": "VILLAGER", "roles": ["VILLAGER"], "village_id": 1, "village_name": "Chinnapura", "household_id": 101, "is_active": True, "is_phone_verified": True})
        self.mock_db.families.insert_one({"_id": 201, "household_id": 101, "family_code": "F1", "family_name": "Fam 1", "family_name_normalized": "fam 1", "primary_contact_user_id": 101, "member_user_ids": [101], "member_count": 2, "verification_status": "VERIFIED", "is_active": True})
        self.v_headers = {"Authorization": f"Bearer {auth.create_access_token(101, 'VILLAGER')}"}

        self.mock_db.users.insert_one({"_id": 10, "name": "Sup", "phone": "+919000000010", "role": "SUPPLIER", "roles": ["SUPPLIER"], "supplier_id": 1, "village_id": 1, "is_active": True, "is_phone_verified": True})
        self.mock_db.suppliers.insert_one({"_id": 1, "user_id": 10, "name": "Sup", "business_name": "Sup Co", "serviceable_clusters": [1], "verification_status": "VERIFIED", "is_verified": True, "is_active": True})
        self.sup_headers = {"Authorization": f"Bearer {auth.create_access_token(10, 'SUPPLIER')}"}

    def tearDown(self):
        app_main.app.dependency_overrides.clear()
        app_db.run_in_transaction = self._orig_run_in_txn

    def test_task2_orders_endpoint_enforces_auth_ownership_wallet_and_idempotency(self):
        # Unauthenticated blocked
        r_noauth = self.client.post("/api/pools/1/orders", json={"household_id": 101, "qty": 2})
        self.assertEqual(r_noauth.status_code, 401)

        # Mismatched household_id blocked
        r_mismatch = self.client.post("/api/pools/1/orders", headers=self.v_headers, json={"household_id": 999, "qty": 2})
        self.assertEqual(r_mismatch.status_code, 403)

        # Insufficient wallet balance blocked
        r_low = self.client.post("/api/pools/1/orders", headers=self.v_headers, json={"qty": 2})
        self.assertEqual(r_low.status_code, 402)

        # Topup -> reserve & create order -> idempotent replay
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v_headers, json={"amount": 500}).status_code, 200)
        r_ok = self.client.post("/api/pools/1/orders", headers={**self.v_headers, "Idempotency-Key": "idem-o1"}, json={"qty": 2})
        self.assertEqual(r_ok.status_code, 200)
        self.assertEqual(r_ok.json()["hold_amount"], 120.0)
        self.assertFalse(r_ok.json()["idempotent_replay"])

        r_replay = self.client.post("/api/pools/1/orders", headers={**self.v_headers, "Idempotency-Key": "idem-o1"}, json={"qty": 2})
        self.assertEqual(r_replay.status_code, 200)
        self.assertTrue(r_replay.json()["idempotent_replay"])

    def test_task3_auth_secret_validation(self):
        orig = os.environ.get("AUTH_SECRET")
        try:
            os.environ.pop("AUTH_SECRET", None)
            with self.assertRaises(RuntimeError):
                auth.validate_auth_secret()

            os.environ["AUTH_SECRET"] = "short"
            with self.assertRaises(RuntimeError):
                auth.validate_auth_secret()

            os.environ["AUTH_SECRET"] = "villora-halli-santhe-dev-secret-change-in-prod"
            with self.assertRaises(RuntimeError):
                auth.validate_auth_secret()

            os.environ["AUTH_SECRET"] = "a" * 32
            self.assertEqual(auth.validate_auth_secret(), b"a" * 32)
        finally:
            if orig is not None:
                os.environ["AUTH_SECRET"] = orig

    def test_task4_otp_expiry_lockout_and_audit_logging(self):
        now = datetime.now(timezone.utc)
        # 1. Expired OTP rejected (410)
        self.mock_db.deliveries.insert_one({
            "_id": 501, "pool_id": 1, "supplier_id": 1, "order_line_id": 901,
            "delivery_status": "READY_FOR_PICKUP",
            "pickup_otp_hash": hash_pickup_otp("123456"),
            "otp_expires_at": now - timedelta(minutes=1),
        })
        r_exp = self.client.post("/api/supplier/deliveries/501/verify-otp", headers=self.sup_headers, json={"otp": "123456"})
        self.assertEqual(r_exp.status_code, 410)

        # 2. 5 failed attempts trigger 429 lockout and audit logs
        self.mock_db.deliveries.insert_one({
            "_id": 502, "pool_id": 1, "supplier_id": 1, "order_line_id": 902,
            "delivery_status": "READY_FOR_PICKUP",
            "pickup_otp_hash": hash_pickup_otp("654321"),
            "otp_expires_at": now + timedelta(hours=24),
        })
        for i in range(4):
            r_bad = self.client.post("/api/supplier/deliveries/502/verify-otp", headers=self.sup_headers, json={"otp": "000000"})
            self.assertEqual(r_bad.status_code, 400)
        r_lock = self.client.post("/api/supplier/deliveries/502/verify-otp", headers=self.sup_headers, json={"otp": "000000"})
        self.assertEqual(r_lock.status_code, 429)
        # Even valid OTP is blocked while locked
        r_while_locked = self.client.post("/api/supplier/deliveries/502/verify-otp", headers=self.sup_headers, json={"otp": "654321"})
        self.assertEqual(r_while_locked.status_code, 429)

        etypes = [e["etype"] for e in self.mock_db.ledger.rows]
        self.assertIn("otp_pickup_expired", etypes)
        self.assertIn("otp_pickup_failed", etypes)
        self.assertIn("otp_pickup_locked", etypes)

    def test_task7_compute_family_savings_eligibility_and_snapshots(self):
        orders = [
            {"product": "Milk", "brand": "Nandini", "qty": 10, "shop_price": 60, "shop_price_snapshot": 62, "charged_amount": 500, "status": "completed", "payment_status": "captured", "created_at": datetime.now(timezone.utc)},
            {"product": "Milk", "brand": "Nandini", "qty": 5, "shop_price": 60, "charged_amount": 250, "status": "charged", "payment_status": "released", "created_at": datetime.now(timezone.utc)},
            {"product": "Milk", "brand": "Nandini", "qty": 5, "shop_price": 60, "charged_amount": 0, "status": "held", "payment_status": "reserved"},
            {"product": "Milk", "brand": "Nandini", "qty": 5, "shop_price": 60, "charged_amount": 250, "status": "cancelled", "payment_status": "refunded"},
            {"product": "Milk", "brand": "Nandini", "qty": 5, "shop_price": 60, "charged_amount": 250, "status": "completed", "payment_status": "failed"},
            {"product": "Milk", "brand": "Nandini", "qty": 5, "shop_price": 60, "charged_amount": 0, "status": "completed", "payment_status": "captured"},
        ]
        summary = dashboard_svc.compute_family_savings(orders)
        self.assertEqual(summary["completed_orders"], 2)
        # (62*10 - 500) + (60*5 - 250) = 120 + 50 = 170
        self.assertEqual(summary["total_savings"], 170.0)

    def test_task8_settlement_blocks_open_complaint_record(self):
        past = datetime.now(timezone.utc) - timedelta(hours=50)
        self.mock_db.supplier_assignments.insert_one({
            "_id": 701, "pool_id": 1, "supplier_id": 1,
            "settlement_status": "PARTIAL_70", "total_amount": 1000.0, "pending_amount": 300.0,
            "updated_at": past,
        })
        self.mock_db.deliveries.insert_one({
            "_id": 702, "pool_id": 1, "supplier_id": 1, "order_line_id": 903,
            "delivery_status": "DELIVERED", "delivered_at": past, "complaint_status": "NONE",
        })
        self.mock_db.complaints.insert_one({"_id": 801, "pool_id": 1, "status": "OPEN"})
        r_blocked = self.client.post("/api/supplier/settlements/701/release-final", headers=self.sup_headers)
        self.assertEqual(r_blocked.status_code, 409)

    def test_order_invoice_requires_completed_order_and_ownership(self):
        self.mock_db.orders.insert_one({
            "_id": 8801, "pool_id": 1, "household_id": 101, "family_id": 201, "user_id": 101,
            "qty": 3, "unit": "litre", "limit_price": 60.0, "hold": 180.0,
            "charged": 150.0, "refunded": 30.0, "unit_price_snapshot": 50.0,
            "status": "completed", "delivered_at": datetime.now(timezone.utc),
        })
        r_inv = self.client.get("/api/orders/8801/invoice", headers=self.v_headers)
        self.assertEqual(r_inv.status_code, 200)
        data = r_inv.json()
        self.assertEqual(data["payment_status"], "COMPLETED")
        self.assertEqual(data["charged_amount"], 150.0)
        self.assertEqual(data["savings_amount"], 30.0)


if __name__ == "__main__":
    unittest.main()
