"""Backend tests for Admin Dashboard APIs, RBAC, and read-only oversight."""
from __future__ import annotations

import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

os.environ["DEV"] = "1"
os.environ["DISABLE_RATE_LIMIT"] = "1"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app import auth, db as app_db, main as app_main
from app.models import hash_pickup_otp
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestAdminDashboard(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        self._orig_run_in_txn = app_db.run_in_transaction
        app_db.run_in_transaction = lambda fn, require_txn=False: fn(None)
        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self.client = TestClient(app_main.app)

        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "cluster_id": 1, "is_active": True})

        self.mock_db.users.insert_one({"_id": 1, "name": "Admin User", "phone": "+919000000001", "role": "ADMIN", "is_active": True})
        self.mock_db.users.insert_one({"_id": 2, "name": "Villager User", "phone": "+919000000002", "role": "VILLAGER", "village_id": 1, "is_active": True})
        self.mock_db.users.insert_one({"_id": 3, "name": "SHG User", "phone": "+919000000003", "role": "SHG", "village_id": 1, "is_authorized_verifier": True, "is_active": True})
        self.mock_db.users.insert_one({"_id": 4, "name": "Supplier User", "phone": "+919000000004", "role": "SUPPLIER", "supplier_id": 1, "is_active": True})

        self.admin_headers = {"Authorization": f"Bearer {auth.create_access_token(1, 'ADMIN')}"}
        self.villager_headers = {"Authorization": f"Bearer {auth.create_access_token(2, 'VILLAGER')}"}
        self.shg_headers = {"Authorization": f"Bearer {auth.create_access_token(3, 'SHG')}"}
        self.sup_headers = {"Authorization": f"Bearer {auth.create_access_token(4, 'SUPPLIER')}"}

        self.mock_db.suppliers.insert_one({"_id": 1, "user_id": 4, "name": "Kolar Dairy", "business_name": "Kolar Dairy Co-op", "verification_status": "VERIFIED", "is_active": True})
        self.mock_db.supplier_products.insert_one({"_id": 10, "supplier_id": 1, "name": "Milk", "brand": "Nandini", "category": "Dairy", "unit": "litre", "available_stock": 100, "is_active": True})
        self.mock_db.shg_groups.insert_one({"_id": 20, "name": "Shakti SHG", "village_id": 1, "village_name": "Chinnapura", "leader_name": "Lakshmi", "is_active": True})
        self.mock_db.products.insert_one({"_id": 11, "name_en": "Milk", "brand": "Nandini", "unit": "litre", "shop_price": 60.0})
        self.mock_db.pools.insert_one({"_id": 1, "product_id": 11, "supplier_id": 1, "brand": "Nandini", "village": "Chinnapura", "village_id": 1, "state": "OPEN", "shop_price": 60.0, "minimum_demand": 20, "tiers": [{"from_qty": 0, "to_qty": None, "price": 50.0}]})
        self.mock_db.orders.insert_one({"_id": 100, "pool_id": 1, "household_id": 50, "qty": 4, "limit_price": 60.0, "hold": 240.0, "charged": 200.0, "refunded": 40.0, "status": "completed", "created_at": datetime.now(timezone.utc)})
        self.mock_db.deliveries.insert_one({
            "_id": 300, "pool_id": 1, "supplier_id": 1, "order_line_id": 100, "household_id": 50,
            "delivery_status": "READY_FOR_PICKUP", "pickup_otp_hash": hash_pickup_otp("123456"), "pickup_otp_demo": "123456",
            "complaint_status": "OPEN", "complaint_reason": "Late arrival",
        })
        self.mock_db.supplier_assignments.insert_one({
            "_id": 400, "pool_id": 1, "supplier_id": 1, "product_name": "Milk",
            "total_amount": 200.0, "released_amount": 140.0, "pending_amount": 60.0,
            "settlement_status": "PARTIAL_70", "updated_at": datetime.now(timezone.utc) - timedelta(hours=60),
        })

    def tearDown(self):
        app_main.app.dependency_overrides.clear()
        app_db.run_in_transaction = self._orig_run_in_txn

    def test_admin_rbac_blocks_non_admin_users(self):
        self.assertEqual(self.client.get("/api/admin/overview").status_code, 401)
        self.assertEqual(self.client.get("/api/admin/overview", headers=self.villager_headers).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/overview", headers=self.shg_headers).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/overview", headers=self.sup_headers).status_code, 403)

    def test_admin_overview_and_oversight_endpoints(self):
        ov = self.client.get("/api/admin/overview", headers=self.admin_headers)
        self.assertEqual(ov.status_code, 200)
        kpis = ov.json()["kpis"]
        self.assertEqual(kpis["registered_suppliers"], 1)
        self.assertEqual(kpis["completed_orders"], 1)
        self.assertEqual(kpis["open_complaints"], 1)
        self.assertEqual(kpis["total_savings"], 40.0)

        # Order detail must never expose OTP secrets
        od = self.client.get("/api/admin/orders/100", headers=self.admin_headers)
        self.assertEqual(od.status_code, 200)
        deliv = od.json()["delivery"]
        self.assertNotIn("pickup_otp_demo", deliv)
        self.assertNotIn("pickup_otp_hash", deliv)
        self.assertEqual(deliv["otp_status"], "PENDING")

        # Settlements show ON_HOLD_COMPLAINT when open complaint exists
        ds = self.client.get("/api/admin/deliveries-settlements", headers=self.admin_headers).json()
        self.assertEqual(ds["settlements"][0]["complaint_window_status"], "ON_HOLD_COMPLAINT")

        # Moderate product & update SHG status
        mod = self.client.post("/api/admin/catalogue/10/moderate", headers=self.admin_headers, json={"is_active": False, "reason": "Misleading label"})
        self.assertEqual(mod.status_code, 200)
        self.assertFalse(mod.json()["product"]["is_active"])

        shg_upd = self.client.post("/api/admin/shgs/20/status", headers=self.admin_headers, json={"active": False, "reason": "Audit review"})
        self.assertEqual(shg_upd.status_code, 200)

        # CSV export & audit logs
        csv_res = self.client.get("/api/admin/reports/export?report_type=orders", headers=self.admin_headers)
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("Order ID", csv_res.text)

        logs = self.client.get("/api/admin/audit-logs", headers=self.admin_headers).json()
        self.assertTrue(logs["ledger_integrity"]["ok"])


if __name__ == "__main__":
    unittest.main()
