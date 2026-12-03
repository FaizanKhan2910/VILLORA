"""Comprehensive end-to-end tests for Supplier Catalogue, Quantity-Based Pricing, Matching, and Fulfilment."""
from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["DISABLE_RATE_LIMIT"] = "1"
os.environ["DEV"] = "1"

from app import auth
from app import db as app_db
from app import main as app_main
from app.services.supplier import resolve_tier_for_qty
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestSupplierCatalogueAndFulfilment(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self._orig_txn = app_db.run_in_transaction
        app_db.run_in_transaction = lambda fn, require_txn=False: fn(None)
        self.client = TestClient(app_main.app)

        # Seed cluster, village, captain/verifier, and 2 verified villager families
        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar Rural Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True})
        self.mock_db.users.insert_one({"_id": 99, "name": "Captain Meena", "phone": "+919900000099", "role": "CAPTAIN", "roles": ["CAPTAIN"], "preferred_language": "kn", "village_id": 1, "is_active": True, "is_phone_verified": True})
        self.captain_headers = {"Authorization": f"Bearer {auth.create_access_token(99, 'CAPTAIN')}"}

        self.mock_db.households.insert_one({"_id": 1, "village": "Chinnapura", "village_id": 1, "name": "House 1", "phone": "+919000000001", "status": "active"})
        self.mock_db.users.insert_one({"_id": 10, "name": "Lakshmi", "phone": "+919800000010", "role": "VILLAGER", "roles": ["VILLAGER"], "village_id": 1, "village_name": "Chinnapura", "household_id": 1, "is_active": True, "is_phone_verified": True})
        self.mock_db.users.insert_one({"_id": 11, "name": "Ramesh", "phone": "+919800000011", "role": "VILLAGER", "roles": ["VILLAGER"], "village_id": 1, "village_name": "Chinnapura", "household_id": 1, "is_active": True, "is_phone_verified": True})
        self.mock_db.families.insert_one({"_id": 101, "household_id": 1, "family_code": "FAM-101", "family_name": "Lakshmi Family", "family_name_normalized": "lakshmi family", "primary_contact_user_id": 10, "member_user_ids": [10], "verification_status": "VERIFIED", "verified_by": 99, "is_active": True})
        self.mock_db.families.insert_one({"_id": 102, "household_id": 1, "family_code": "FAM-102", "family_name": "Ramesh Family", "family_name_normalized": "ramesh family", "primary_contact_user_id": 11, "member_user_ids": [11], "verification_status": "VERIFIED", "verified_by": 99, "is_active": True})
        self.v1_headers = {"Authorization": f"Bearer {auth.create_access_token(10, 'VILLAGER')}"}
        self.v2_headers = {"Authorization": f"Bearer {auth.create_access_token(11, 'VILLAGER')}"}

    def tearDown(self):
        app_main.app.dependency_overrides.clear()
        app_db.run_in_transaction = self._orig_txn

    def _register_supplier(self, phone: str, biz_name: str, verify: bool = True):
        r1 = self.client.post("/api/auth/register", json={"phone": phone, "preferred_language": "en"})
        self.assertEqual(r1.status_code, 200)
        otp = r1.json()["simulated_otp"]
        r2 = self.client.post("/api/auth/verify-otp", json={
            "phone": phone, "otp": otp, "purpose": "register", "preferred_language": "en", "account_type": "SUPPLIER",
        })
        self.assertEqual(r2.status_code, 200)
        data = r2.json()
        self.assertIn("SUPPLIER", data["user"]["roles"])
        self.assertIn("VILLAGER", data["user"]["roles"])  # unified account
        headers = {"Authorization": f"Bearer {data['token']}"}

        r3 = self.client.post("/api/supplier/register", headers=headers, json={
            "business_name": biz_name,
            "owner_name": "Owner Name",
            "address": "MG Road, Kolar",
            "village_or_town": "Chinnapura",
            "district": "Kolar",
            "business_category": "Dairy",
            "products_supplied": ["Milk"],
            "available_delivery_locations": ["Chinnapura", "Hosahalli"],
            "serviceable_clusters": [1],
        })
        self.assertEqual(r3.status_code, 200)
        sup_id = r3.json()["supplier"]["id"]
        if verify:
            rv = self.client.post(f"/api/verifier/suppliers/{sup_id}/verify", headers=self.captain_headers, json={"status": "VERIFIED"})
            self.assertEqual(rv.status_code, 200)
            self.assertEqual(rv.json()["supplier"]["verification_status"], "VERIFIED")
        return headers, sup_id

    def test_pricing_tier_boundaries_and_units(self):
        tiers = [
            {"min_qty": 1, "max_qty": 49, "price_per_unit": 150},
            {"min_qty": 50, "max_qty": 99, "price_per_unit": 140},
            {"min_qty": 100, "max_qty": 199, "price_per_unit": 130},
            {"min_qty": 200, "max_qty": None, "price_per_unit": 120},
        ]
        self.assertEqual(resolve_tier_for_qty(tiers, 1)[1], 150.0)
        self.assertEqual(resolve_tier_for_qty(tiers, 49)[1], 150.0)
        self.assertEqual(resolve_tier_for_qty(tiers, 50)[1], 140.0)
        self.assertEqual(resolve_tier_for_qty(tiers, 100)[1], 130.0)
        self.assertEqual(resolve_tier_for_qty(tiers, 200)[1], 120.0)

        # Breakpoint-style tiers (max_qty=None)
        bp_tiers = [
            {"min_qty": 10, "max_qty": None, "price_per_unit": 90},
            {"min_qty": 50, "max_qty": None, "price_per_unit": 80},
            {"min_qty": 100, "max_qty": None, "price_per_unit": 70},
        ]
        self.assertIsNone(resolve_tier_for_qty(bp_tiers, 5)[1])
        self.assertEqual(resolve_tier_for_qty(bp_tiers, 10)[1], 90.0)
        self.assertEqual(resolve_tier_for_qty(bp_tiers, 50)[1], 80.0)
        self.assertEqual(resolve_tier_for_qty(bp_tiers, 150)[1], 70.0)

    def test_bidding_endpoints_removed(self):
        self.assertEqual(self.client.post("/api/pools/1/bids/commit", json={}).status_code, 404)
        self.assertEqual(self.client.post("/api/pools/1/bids/reveal", json={}).status_code, 404)
        self.assertEqual(self.client.post("/api/pools/1/award", json={}).status_code, 404)

    def test_full_villager_to_supplier_workflow_and_ledger(self):
        sup_headers, _ = self._register_supplier("+919845099001", "Kolar Dairy Co", verify=True)

        # Add Amul Milk with quantity pricing tiers & stock
        prod_res = self.client.post("/api/supplier/products", headers=sup_headers, json={
            "name": "Milk",
            "brand": "Amul",
            "category": "Milk and dairy",
            "unit": "litre",
            "available_stock": 120,
            "min_order_qty": 1,
            "max_supply_qty": 500,
            "delivery_available": True,
            "delivery_fee": 0,
            "serviceable_clusters": [1],
            "serviceable_villages": ["Chinnapura"],
            "pricing_tiers": [
                {"min_qty": 1, "max_qty": 49, "price_per_unit": 55},
                {"min_qty": 50, "max_qty": 99, "price_per_unit": 50},
                {"min_qty": 100, "max_qty": None, "price_per_unit": 45},
            ],
        })
        self.assertEqual(prod_res.status_code, 200)
        sp = prod_res.json()["product"]
        master_pid = sp["product_id"]

        # Seed an open pool for this product and let villagers discover it via /api/pools/match
        self.mock_db.pools.insert_one({
            "_id": 100, "product_id": master_pid, "brand": "Amul", "cluster_id": 1, "village_id": 1,
            "village": "Chinnapura", "state": "OPEN", "created_by_supplier": True,
            "shop_price": 55.0, "tiers": [{"from_qty": 0, "to_qty": 49, "price": 55}, {"from_qty": 50, "to_qty": 99, "price": 50}, {"from_qty": 100, "to_qty": None, "price": 45}],
            "minimum_demand": 20, "maximum_demand": 1000,
        })
        m = self.client.post("/api/pools/match", headers=self.v1_headers, json={"product_id": master_pid, "brand": "Amul"})
        self.assertEqual(m.status_code, 200)
        pool_id = m.json()["pool_id"]

        # Top up villager wallets before joining
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v1_headers, json={"amount": 10000}).status_code, 200)
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v2_headers, json={"amount": 10000}).status_code, 200)

        # Villager 1 orders 30L, Villager 2 orders 25L -> total 55L (hits 50-99 tier = ₹50/L)
        j1 = self.client.post(f"/api/pools/{pool_id}/join", headers=self.v1_headers, json={"qty": 30})
        j2 = self.client.post(f"/api/pools/{pool_id}/join", headers=self.v2_headers, json={"qty": 25})
        self.assertEqual(j1.status_code, 200)
        self.assertEqual(j2.status_code, 200)

        # Close pool -> deterministic catalogue match
        close_res = self.client.post(f"/api/pools/{pool_id}/close")
        self.assertEqual(close_res.status_code, 200)
        self.assertEqual(close_res.json()["state"], "MATCHED")
        assignment_id = close_res.json()["assignment"]["id"]
        self.assertEqual(close_res.json()["assignment"]["unit_price"], 50.0)
        self.assertEqual(close_res.json()["assignment"]["total_amount"], 2750.0)

        # Cannot delete product while linked to active order
        del_fail = self.client.delete(f"/api/supplier/products/{sp['id']}", headers=sup_headers)
        self.assertEqual(del_fail.status_code, 409)

        # Supplier accepts order -> stock reserved/decremented, orders charged, excess refunded
        acc = self.client.post(f"/api/supplier/orders/{assignment_id}/accept", headers=sup_headers)
        self.assertEqual(acc.status_code, 200)

        # Verify stock decreased from 120 to 65
        prods_after = self.client.get("/api/supplier/products", headers=sup_headers).json()["items"]
        self.assertEqual(prods_after[0]["available_stock"], 65.0)

        # Supplier edits catalogue price later -> historical order price must NOT change
        self.client.patch(f"/api/supplier/products/{sp['id']}", headers=sup_headers, json={
            "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 99}],
        })
        orders_list = self.client.get("/api/supplier/orders", headers=sup_headers).json()["orders"]
        self.assertEqual(orders_list[0]["unit_price"], 50.0)

        # Villagers see their pickup OTPs on their dashboard
        v1_orders = self.client.get("/api/villager/dashboard", headers=self.v1_headers).json()["orders"]
        v2_orders = self.client.get("/api/villager/dashboard", headers=self.v2_headers).json()["orders"]
        otp1 = v1_orders[0]["pickup_otp"]
        otp2 = v2_orders[0]["pickup_otp"]
        self.assertTrue(otp1 and otp2)
        self.assertEqual(v1_orders[0]["charged_amount"], 1500.0)
        self.assertGreater(v1_orders[0]["refunded_amount"], 0.0)

        # Wrong OTP rejected
        bad_otp = self.client.post(f"/api/supplier/deliveries/{v1_orders[0]['delivery_id']}/verify-otp", headers=sup_headers, json={"otp": "000000"})
        self.assertEqual(bad_otp.status_code, 400)

        # Verify Household 1 OTP -> partial delivery (1/2)
        ok1 = self.client.post(f"/api/supplier/deliveries/{v1_orders[0]['delivery_id']}/verify-otp", headers=sup_headers, json={"otp": otp1})
        self.assertEqual(ok1.status_code, 200)
        self.assertFalse(ok1.json()["pool_progress"]["all_delivered"])

        # Reusing Household 1 OTP rejected
        reuse = self.client.post(f"/api/supplier/deliveries/{v1_orders[0]['delivery_id']}/verify-otp", headers=sup_headers, json={"otp": otp1})
        self.assertEqual(reuse.status_code, 409)

        # Verify Household 2 OTP -> 2/2 delivered, 70% released
        ok2 = self.client.post(f"/api/supplier/deliveries/{v2_orders[0]['delivery_id']}/verify-otp", headers=sup_headers, json={"otp": otp2})
        self.assertEqual(ok2.status_code, 200)
        self.assertTrue(ok2.json()["pool_progress"]["all_delivered"])
        self.assertEqual(ok2.json()["released_70_amount"], 1925.0)

        # Premature release within 48-hour complaint window is blocked
        premature = self.client.post(f"/api/supplier/settlements/{assignment_id}/release-final", headers=sup_headers)
        self.assertEqual(premature.status_code, 409)

        # Simulate 49 hours elapsed since delivery completion
        from datetime import datetime, timedelta, timezone
        past_49h = datetime.now(timezone.utc) - timedelta(hours=49)
        for row in self.mock_db.deliveries.rows:
            row["delivered_at"] = past_49h

        # Release final 30% -> 100% settled
        fin = self.client.post(f"/api/supplier/settlements/{assignment_id}/release-final", headers=sup_headers)
        self.assertEqual(fin.status_code, 200)
        self.assertEqual(fin.json()["settlement_status"], "RELEASED_100")
        self.assertEqual(fin.json()["released_30_amount"], 825.0)

        # Duplicate settlement call is idempotent (no duplicate release)
        fin_dup = self.client.post(f"/api/supplier/settlements/{assignment_id}/release-final", headers=sup_headers)
        self.assertEqual(fin_dup.status_code, 200)
        self.assertTrue(fin_dup.json().get("already_released"))

        # Ledger integrity check passes
        led = self.client.get("/api/ledger/verify").json()
        self.assertTrue(led["ok"])

    def test_unverified_supplier_rejection_and_failed_pool_refund(self):
        # Register unverified supplier -> should NOT be matched
        unver_headers, _ = self._register_supplier("+919845099002", "Unverified Farm", verify=False)
        p_unver = self.client.post("/api/supplier/products", headers=unver_headers, json={
            "name": "Ghee", "brand": "Local", "category": "Milk and dairy", "unit": "kg",
            "available_stock": 100, "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 450}],
        }).json()["product"]

        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.v1_headers, json={"amount": 10000}).status_code, 200)
        self.mock_db.pools.insert_one({
            "_id": 201, "product_id": p_unver["product_id"], "brand": "Local", "cluster_id": 1, "village_id": 1,
            "village": "Chinnapura", "state": "OPEN", "shop_price": 450.0,
            "tiers": [{"from_qty": 0, "to_qty": None, "price": 450.0}], "minimum_demand": 5, "maximum_demand": 500,
        })
        m = self.client.post("/api/pools/match", headers=self.v1_headers, json={"product_id": p_unver["product_id"], "brand": "Local"})
        pool_id = m.json()["pool_id"]
        self.client.post(f"/api/pools/{pool_id}/join", headers=self.v1_headers, json={"qty": 10})

        close_res = self.client.post(f"/api/pools/{pool_id}/close").json()
        self.assertEqual(close_res["state"], "PENDING_MATCH")

        # Fail pool -> full refund
        fail_res = self.client.post(f"/api/pools/{pool_id}/fail", json={"reason": "No verified supplier"}).json()
        self.assertEqual(fail_res["state"], "FAILED")
        self.assertEqual(fail_res["refunded_orders"], 1)

        # Verified supplier rejects -> rematch to PENDING_MATCH when no other supplier exists
        sup_headers, _ = self._register_supplier("+919845099003", "Verified Grains", verify=True)
        p_ver = self.client.post("/api/supplier/products", headers=sup_headers, json={
            "name": "Ragi", "brand": "Kolar", "category": "Rice and grains", "unit": "kg",
            "available_stock": 200, "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 42}],
        }).json()["product"]
        self.mock_db.pools.insert_one({
            "_id": 202, "product_id": p_ver["product_id"], "brand": "Kolar", "cluster_id": 1, "village_id": 1,
            "village": "Chinnapura", "state": "OPEN", "shop_price": 42.0,
            "tiers": [{"from_qty": 0, "to_qty": None, "price": 42.0}], "minimum_demand": 5, "maximum_demand": 500,
        })
        m2 = self.client.post("/api/pools/match", headers=self.v1_headers, json={"product_id": p_ver["product_id"], "brand": "Kolar"})
        pid2 = m2.json()["pool_id"]
        self.client.post(f"/api/pools/{pid2}/join", headers=self.v1_headers, json={"qty": 20})
        c2 = self.client.post(f"/api/pools/{pid2}/close").json()
        self.assertEqual(c2["state"], "MATCHED")
        rej = self.client.post(f"/api/supplier/orders/{c2['assignment']['id']}/reject", headers=sup_headers, json={"reason": "Out of vehicle"}).json()
        self.assertTrue(rej["ok"])
        self.assertEqual(rej["rematch"]["state"], "PENDING_MATCH")


if __name__ == "__main__":
    unittest.main()
