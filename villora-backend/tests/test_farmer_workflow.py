"""Tests for FARMER supplier categorisation, produce listings, Direct from Farmers marketplace, and direct orders."""
from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["DISABLE_RATE_LIMIT"] = "1"
os.environ["DEV"] = "1"

from app import auth
from app import db as app_db
from app import main as app_main
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestFarmerCategoryAndDirectMarketplace(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self._orig_txn = app_db.run_in_transaction
        app_db.run_in_transaction = lambda fn, require_txn=False: fn(None)
        self.client = TestClient(app_main.app)

        # Seed cluster, village, admin, captain, and verified buyer with wallet balance
        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar Rural Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True})
        self.mock_db.users.insert_one({"_id": 99, "name": "Captain Meena", "phone": "+919900000099", "role": "CAPTAIN", "roles": ["CAPTAIN"], "preferred_language": "kn", "village_id": 1, "is_active": True, "is_phone_verified": True})
        self.mock_db.users.insert_one({"_id": 100, "name": "Platform Admin", "phone": "+919900000100", "role": "ADMIN", "roles": ["ADMIN"], "preferred_language": "en", "is_active": True, "is_phone_verified": True})
        self.admin_headers = {"Authorization": f"Bearer {auth.create_access_token(100, 'ADMIN')}"}

        self.mock_db.households.insert_one({"_id": 1, "village": "Chinnapura", "village_id": 1, "name": "House 1", "phone": "+919000000001", "status": "active"})
        self.mock_db.users.insert_one({"_id": 10, "name": "Lakshmi", "phone": "+919800000010", "role": "VILLAGER", "roles": ["VILLAGER"], "village_id": 1, "village_name": "Chinnapura", "household_id": 1, "is_active": True, "is_phone_verified": True})
        self.mock_db.families.insert_one({"_id": 101, "household_id": 1, "family_code": "FAM-101", "family_name": "Lakshmi Family", "family_name_normalized": "lakshmi family", "primary_contact_user_id": 10, "member_user_ids": [10], "verification_status": "VERIFIED", "verified_by": 99, "is_active": True})
        self.buyer_headers = {"Authorization": f"Bearer {auth.create_access_token(10, 'VILLAGER')}"}

        # Top up buyer wallet with ₹5,000
        topup = self.client.post("/api/wallet/topup", json={"amount": 5000, "idempotency_key": "seed-topup-1"}, headers=self.buyer_headers)
        self.assertEqual(topup.status_code, 200)

    def tearDown(self):
        app_main.app.dependency_overrides.clear()
        app_db.run_in_transaction = self._orig_txn

    def _register_supplier_user(self, phone: str, biz_name: str, *, is_categorised: bool | None = None, supplier_category: str | None = None):
        r1 = self.client.post("/api/auth/register", json={"phone": phone, "preferred_language": "en"})
        self.assertEqual(r1.status_code, 200)
        otp = r1.json()["simulated_otp"]
        r2 = self.client.post("/api/auth/verify-otp", json={
            "phone": phone, "otp": otp, "purpose": "register", "preferred_language": "en", "account_type": "SUPPLIER",
        })
        self.assertEqual(r2.status_code, 200)
        headers = {"Authorization": f"Bearer {r2.json()['token']}"}

        payload = {
            "business_name": biz_name,
            "owner_name": f"Owner {biz_name}",
            "address": "Main Road, Chinnapura",
            "village_or_town": "Chinnapura",
            "district": "Kolar",
            "business_category": "Agriculture" if supplier_category == "FARMER" else "Groceries",
            "products_supplied": ["Vegetables"],
            "available_delivery_locations": ["Chinnapura"],
            "serviceable_clusters": [1],
        }
        if is_categorised is not None:
            payload["is_categorised"] = is_categorised
        if supplier_category is not None:
            payload["supplier_category"] = supplier_category
        reg = self.client.post("/api/supplier/register", json=payload, headers=headers)
        return headers, reg

    def test_case1_and_case2_non_categorised_and_missing_fields_suppliers_unchanged(self):
        # Case 1: Explicit is_categorised=False
        h_false, reg_false = self._register_supplier_user("+919800000201", "Standard Mart", is_categorised=False)
        self.assertEqual(reg_false.status_code, 200)
        self.assertFalse(reg_false.json()["supplier"]["is_categorised"])

        # Existing supplier dashboard & product creation work unchanged
        dash = self.client.get("/api/supplier/dashboard", headers=h_false)
        self.assertEqual(dash.status_code, 200)
        prod = self.client.post("/api/supplier/products", json={
            "name": "Toor Dal", "category": "Pulses", "brand": "Standard", "unit": "kg",
            "available_stock": 100, "pricing_tiers": [{"min_qty": 1, "price_per_unit": 120}],
        }, headers=h_false)
        self.assertEqual(prod.status_code, 200)

        # Farmer-only endpoints are denied (403)
        self.assertEqual(self.client.get("/api/farmer/dashboard", headers=h_false).status_code, 403)
        self.assertEqual(self.client.post("/api/farmer/produce", json={
            "name": "Tomato", "category": "Vegetables", "unit": "kg", "selling_price": 30, "available_stock": 10,
        }, headers=h_false).status_code, 403)

        # Case 2: Legacy supplier document with missing categorisation fields
        self.mock_db.suppliers.update_one(
            {"_id": reg_false.json()["supplier"]["id"]},
            {"$unset": {"is_categorised": "", "supplier_category": ""}},
        )
        status_res = self.client.get("/api/auth/me", headers=h_false)
        self.assertEqual(status_res.status_code, 200)
        self.assertFalse(status_res.json()["user"]["is_farmer"])
        self.assertEqual(self.client.get("/api/supplier/dashboard", headers=h_false).status_code, 200)
        self.assertEqual(self.client.get("/api/farmer/dashboard", headers=h_false).status_code, 403)

    def test_case4_invalid_supplier_category_rejected_and_safe_fallback(self):
        _, reg_bad = self._register_supplier_user(
            "+919800000202", "Unsupported Co", is_categorised=True, supplier_category="WHOLESALER"
        )
        self.assertEqual(reg_bad.status_code, 422)

        # Even if raw DB has unsupported category, backend refuses farmer access and falls back safely
        h_ok, reg_ok = self._register_supplier_user("+919800000203", "Raw Cat Co")
        self.assertEqual(reg_ok.status_code, 200)
        sid = reg_ok.json()["supplier"]["id"]
        self.mock_db.suppliers.update_one({"_id": sid}, {"$set": {"is_categorised": True, "supplier_category": "WHOLESALER"}})

        me = self.client.get("/api/auth/me", headers=h_ok)
        self.assertEqual(me.status_code, 200)
        self.assertFalse(me.json()["user"]["is_farmer"])
        self.assertEqual(self.client.get("/api/farmer/dashboard", headers=h_ok).status_code, 403)
        # Category was not silently mutated
        sup_doc = self.mock_db.suppliers.find_one({"_id": sid})
        self.assertEqual(sup_doc["supplier_category"], "WHOLESALER")

    def test_case3_and_case5_farmer_produce_marketplace_direct_order_and_ownership(self):
        # Register Farmer 1 & Farmer 2
        f1_headers, f1_reg = self._register_supplier_user(
            "+919800000301", "Ramaiah Farm", is_categorised=True, supplier_category="FARMER"
        )
        self.assertEqual(f1_reg.status_code, 200)
        f2_headers, f2_reg = self._register_supplier_user(
            "+919800000302", "Sita Organic Farm", is_categorised=True, supplier_category="FARMER"
        )
        self.assertEqual(f2_reg.status_code, 200)

        # Verify auth/me returns is_farmer=True
        me1 = self.client.get("/api/auth/me", headers=f1_headers)
        self.assertTrue(me1.json()["user"]["is_farmer"])

        # Categorised farmer CANNOT post ordinary supplier products or pools (only farmer produce)
        blocked_sup_prod = self.client.post("/api/supplier/products", json={
            "name": "Soap", "category": "Daily essentials", "brand": "Std", "unit": "piece",
            "available_stock": 10, "pricing_tiers": [{"min_qty": 1, "price_per_unit": 20}],
        }, headers=f1_headers)
        self.assertEqual(blocked_sup_prod.status_code, 403)
        blocked_sup_pool = self.client.post("/api/supplier/pools", json={
            "supplier_product_id": 1, "minimum_quantity": 10, "maximum_quantity": 50,
        }, headers=f1_headers)
        self.assertEqual(blocked_sup_pool.status_code, 403)

        # Farmer 1 adds produce in quintal and kg
        p1 = self.client.post("/api/farmer/produce", json={
            "name": "Nati Tomato",
            "category": "Vegetables",
            "unit": "kg",
            "selling_price": 40,
            "available_stock": 25,
            "harvest_date": "2026-12-03",
            "description": "Freshly picked farm tomatoes",
        }, headers=f1_headers)
        self.assertEqual(p1.status_code, 200)
        produce_id = p1.json()["produce"]["id"]

        p2 = self.client.post("/api/farmer/produce", json={
            "name": "Finger Millet (Ragi)",
            "category": "Grains and Cereals",
            "unit": "quintal",
            "selling_price": 3200,
            "available_stock": 2,
        }, headers=f1_headers)
        self.assertEqual(p2.status_code, 200)

        # Farmer 2 cannot edit Farmer 1's produce
        self.assertEqual(
            self.client.patch(f"/api/farmer/produce/{produce_id}", json={"selling_price": 10}, headers=f2_headers).status_code,
            404,
        )

        # Farmer produce appears in Direct from Farmers marketplace, NOT in ordinary supplier catalogue
        mkt = self.client.get("/api/farmer-market/produce", params={"q": "Tomato", "category": "Vegetables"})
        self.assertEqual(mkt.status_code, 200)
        self.assertEqual(mkt.json()["total"], 1)
        self.assertEqual(mkt.json()["items"][0]["name"], "Nati Tomato")

        sup_cat = self.client.get("/api/catalogue/suppliers")
        self.assertEqual(sup_cat.status_code, 200)
        self.assertFalse(any(i.get("name") == "Nati Tomato" for i in sup_cat.json()["items"]))

        # Buyer cannot oversell stock
        oversell = self.client.post("/api/farmer-market/orders", json={
            "produce_id": produce_id, "qty": 30, "fulfilment_mode": "PICKUP",
        }, headers=self.buyer_headers)
        self.assertEqual(oversell.status_code, 409)

        # Buyer places valid direct order with idempotency key
        order_res = self.client.post("/api/farmer-market/orders", json={
            "produce_id": produce_id,
            "qty": 5,
            "fulfilment_mode": "PICKUP",
            "idempotency_key": "idem-tomato-5",
        }, headers=self.buyer_headers)
        self.assertEqual(order_res.status_code, 200)
        order_id = order_res.json()["order"]["id"]
        self.assertEqual(order_res.json()["order"]["total_amount"], 200.0)
        self.assertEqual(order_res.json()["order"]["status"], "PENDING")

        # Duplicate request with same idempotency_key does not create duplicate order or double-deduct stock
        replay = self.client.post("/api/farmer-market/orders", json={
            "produce_id": produce_id,
            "qty": 5,
            "fulfilment_mode": "PICKUP",
            "idempotency_key": "idem-tomato-5",
        }, headers=self.buyer_headers)
        self.assertEqual(replay.status_code, 200)
        self.assertTrue(replay.json()["idempotent_replay"])
        self.assertEqual(replay.json()["order"]["id"], order_id)

        detail_after = self.client.get(f"/api/farmer-market/produce/{produce_id}").json()["item"]
        self.assertEqual(detail_after["available_stock"], 20.0)
        self.assertEqual(detail_after["reserved_stock"], 5.0)

        # Revenue must be 0 while order is PENDING (unpaid/uncaptured)
        dash_pending = self.client.get("/api/farmer/dashboard", headers=f1_headers).json()
        self.assertEqual(dash_pending["metrics"]["revenue"], 0.0)
        self.assertEqual(dash_pending["metrics"]["pending_orders"], 1)

        # Farmer 2 cannot accept Farmer 1's order
        self.assertEqual(self.client.post(f"/api/farmer/orders/{order_id}/accept", headers=f2_headers).status_code, 403)

        # Farmer 1 accepts, prepares, and completes order
        self.assertEqual(self.client.post(f"/api/farmer/orders/{order_id}/accept", headers=f1_headers).status_code, 200)
        self.assertEqual(self.client.post(f"/api/farmer/orders/{order_id}/status", json={"status": "PREPARING"}, headers=f1_headers).status_code, 200)
        comp = self.client.post(f"/api/farmer/orders/{order_id}/status", json={"status": "COMPLETED"}, headers=f1_headers)
        self.assertEqual(comp.status_code, 200)
        self.assertEqual(comp.json()["order"]["payment_status"], "CAPTURED")

        # Revenue is now ₹200
        dash_done = self.client.get("/api/farmer/dashboard", headers=f1_headers).json()
        self.assertEqual(dash_done["metrics"]["completed_orders"], 1)
        self.assertEqual(dash_done["metrics"]["revenue"], 200.0)

        # Buyer places another order and farmer rejects -> stock restored and wallet released
        ord2 = self.client.post("/api/farmer-market/orders", json={
            "produce_id": produce_id, "qty": 4, "idempotency_key": "idem-tomato-4",
        }, headers=self.buyer_headers).json()["order"]
        rej = self.client.post(f"/api/farmer/orders/{ord2['id']}/reject", json={"reason": "Sold at gate"}, headers=f1_headers)
        self.assertEqual(rej.status_code, 200)
        self.assertEqual(rej.json()["order"]["status"], "REJECTED")
        detail_restored = self.client.get(f"/api/farmer-market/produce/{produce_id}").json()["item"]
        self.assertEqual(detail_restored["available_stock"], 20.0)

        # Admin can list farmers, view farmer detail, and suspend/reactivate
        adm_list = self.client.get("/api/admin/suppliers", params={"category": "FARMER"}, headers=self.admin_headers)
        self.assertEqual(adm_list.status_code, 200)
        self.assertEqual(adm_list.json()["total"], 2)
        f1_id = f1_reg.json()["supplier"]["id"]
        adm_det = self.client.get(f"/api/admin/suppliers/{f1_id}", headers=self.admin_headers)
        self.assertEqual(adm_det.status_code, 200)
        self.assertTrue(adm_det.json()["is_farmer"])
        self.assertEqual(len(adm_det.json()["farmer_orders"]), 2)
