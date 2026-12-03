"""Unit and workflow tests for Catalog -> Product -> Brand -> Pool -> Order & Payment."""
from __future__ import annotations

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

from bson import ObjectId
from fastapi.testclient import TestClient
from pymongo.errors import DuplicateKeyError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import db as app_db
from app import main as app_main
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestCatalogAndPoolWorkflow(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()

        # Patch unique index enforcement on FakeDB for pools and orders
        orig_orders_insert = self.mock_db.orders.insert_one
        orig_pools_insert = self.mock_db.pools.insert_one

        def checked_orders_insert(doc, session=None):
            for r in self.mock_db.orders.rows:
                if (
                    r.get("pool_id") == doc.get("pool_id")
                    and r.get("family_id") is not None
                    and r.get("family_id") == doc.get("family_id")
                    and r.get("status") in ("held", "charged")
                ):
                    raise DuplicateKeyError("uniq_pool_family_active")
                if doc.get("idempotency_key") and r.get("idempotency_key") == doc.get("idempotency_key"):
                    raise DuplicateKeyError("uniq_order_idempotency")
            return orig_orders_insert(doc, session=session)

        def checked_pools_insert(doc):
            for r in self.mock_db.pools.rows:
                if (
                    r.get("product_id") == doc.get("product_id")
                    and r.get("brand") == doc.get("brand")
                    and r.get("cluster_id") == doc.get("cluster_id")
                    and str(r.get("state", "")).lower() == "open"
                ):
                    raise DuplicateKeyError("uniq_open_pool_product_brand_cluster")
            return orig_pools_insert(doc)

        self.mock_db.orders.insert_one = checked_orders_insert
        self.mock_db.pools.insert_one = checked_pools_insert

        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self.client = TestClient(app_main.app)

        # Seed clusters, villages, products (including Milk Amul & Nandini + inactive + cluster-2 only)
        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar Rural Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.clusters.insert_one({"_id": 2, "name": "Mulbagal Rural Cluster", "cluster_code": "MLB-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "cluster_id": 1, "is_active": True})
        self.mock_db.villages.insert_one({"_id": 2, "name": "Mulbagal Town", "village_code": "MLB", "district": "Kolar", "cluster_id": 2, "is_active": True})

        self.mock_db.products.insert_one({
            "_id": 11, "catalogue_id": "milk-amul", "product_group": "milk",
            "group_name_en": "Milk", "name_en": "Milk", "name_kn": "ಹಾಲು",
            "category": "Milk and dairy", "brand": "Amul", "unit": "litre",
            "shop_price": 56, "is_active": True, "available_clusters": [1, 2],
        })
        self.mock_db.products.insert_one({
            "_id": 12, "catalogue_id": "milk-nandini", "product_group": "milk",
            "group_name_en": "Milk", "name_en": "Milk", "name_kn": "ಹಾಲು",
            "category": "Milk and dairy", "brand": "Nandini", "unit": "litre",
            "shop_price": 48, "is_active": True, "available_clusters": [1, 2],
        })
        self.mock_db.products.insert_one({
            "_id": 13, "catalogue_id": "milk-inactive", "product_group": "milk",
            "group_name_en": "Milk", "name_en": "Milk",
            "category": "Milk and dairy", "brand": "OldBrand", "unit": "litre",
            "shop_price": 50, "is_active": False, "available_clusters": [1, 2],
        })
        self.mock_db.products.insert_one({
            "_id": 14, "catalogue_id": "cluster2-only", "product_group": "cluster2-oil",
            "name_en": "Cluster2 Special Oil", "category": "Cooking oil", "brand": "Local",
            "unit": "litre", "shop_price": 140, "is_active": True, "available_clusters": [2],
        })

        # Create captain + verified household 1 with two independent families + pending family + cluster 2 family
        self.mock_db.households.insert_one({"_id": 1, "village": "Chinnapura", "village_id": 1, "name": "House 1", "phone": "+919000000001", "status": "active"})
        self.mock_db.households.insert_one({"_id": 2, "village": "Mulbagal Town", "village_id": 2, "name": "House 2", "phone": "+919000000002", "status": "active"})

        self.u1 = self._make_user(1, "+919800000011", "Lakshmi", 1, "Chinnapura", 1)
        self.u2 = self._make_user(2, "+919800000012", "Ramesh", 1, "Chinnapura", 1)
        self.u_pending = self._make_user(3, "+919800000013", "PendingUser", 1, "Chinnapura", 1)
        self.u_c2 = self._make_user(4, "+919800000014", "Cluster2User", 2, "Mulbagal Town", 2)

        self.f1 = self._make_family(101, 1, "FAM-A", "Lakshmi Family", 1, "VERIFIED")
        self.f2 = self._make_family(102, 1, "FAM-B", "Ramesh Family", 2, "VERIFIED")
        self.f_pending = self._make_family(103, 1, "FAM-C", "Pending Family", 3, "PENDING")
        self.f_c2 = self._make_family(104, 2, "FAM-D", "Cluster2 Family", 4, "VERIFIED")

    def tearDown(self):
        app_main.app.dependency_overrides.clear()

    def _make_user(self, uid, phone, name, vid, vname, hid):
        self.mock_db.users.insert_one({
            "_id": uid, "phone": phone, "name": name, "role": "VILLAGER",
            "preferred_language": "en", "village_id": vid, "village_name": vname,
            "household_id": hid, "is_active": True, "is_phone_verified": True,
        })
        from app import auth
        return {"Authorization": f"Bearer {auth.create_access_token(uid, 'VILLAGER')}"}

    def _make_family(self, fid, hid, code, name, uid, status):
        self.mock_db.families.insert_one({
            "_id": fid, "household_id": hid, "family_code": code,
            "family_name": name, "family_name_normalized": name.lower(),
            "primary_contact_user_id": uid, "member_user_ids": [uid],
            "member_count": 3, "verification_status": status, "is_active": True,
        })
        return fid

    def test_catalog_filters_inactive_and_cluster_unavailable_products(self):
        res = self.client.get("/api/catalog/products", headers=self.u1)
        self.assertEqual(res.status_code, 200)
        products = res.json()["products"]
        # Cluster 1 user should see Milk (with Amul & Nandini, NOT OldBrand) and NOT Cluster2 Special Oil
        self.assertEqual(len(products), 1)
        self.assertEqual(products[0]["product_key"], "milk")
        brands = [b["brand"] for b in products[0]["brands"]]
        self.assertEqual(brands, ["Amul", "Nandini"])

        # Search & category filter
        cats = self.client.get("/api/catalog/categories", headers=self.u1).json()["categories"]
        self.assertEqual(cats[0]["name"], "Milk and dairy")

        empty = self.client.get("/api/catalog/products?q=nonexistent", headers=self.u1).json()["products"]
        self.assertEqual(empty, [])

    def _seed_supplier_pool(self, pool_id: int, product_id: int, brand: str, shop_price: float, cluster_id: int = 1):
        self.mock_db.pools.insert_one({
            "_id": pool_id,
            "product_id": product_id,
            "brand": brand,
            "cluster_id": cluster_id,
            "village_id": cluster_id,
            "village": "Chinnapura" if cluster_id == 1 else "Mulbagal Town",
            "state": "OPEN",
            "created_by_supplier": True,
            "supplier_id": 1,
            "shop_price": shop_price,
            "tiers": [
                {"from_qty": 0, "to_qty": 49, "price": round(shop_price * 0.95, 2)},
                {"from_qty": 50, "to_qty": None, "price": round(shop_price * 0.85, 2)},
            ],
            "minimum_demand": 20,
            "maximum_demand": 1000,
        })

    def test_brand_separation_and_idempotent_pool_matching(self):
        # Without a supplier-created pool, /api/pools/match must return 404 (no auto-creation)
        missing = self.client.post("/api/pools/match", headers=self.u1, json={"product_id": 11, "brand": "Amul"})
        self.assertEqual(missing.status_code, 404)

        # Seed supplier-created pools for Amul and Nandini
        self._seed_supplier_pool(1, 11, "Amul", 56.0)
        self._seed_supplier_pool(2, 12, "Nandini", 48.0)

        # Match Amul in cluster 1 -> returns existing supplier pool 1
        m1 = self.client.post("/api/pools/match", headers=self.u1, json={"product_id": 11, "brand": "Amul"})
        self.assertEqual(m1.status_code, 200)
        p_amul_id = m1.json()["pool_id"]
        self.assertFalse(m1.json()["created"])

        # Refresh / second call returns same pool, created=False
        m1_again = self.client.post("/api/pools/match", headers=self.u2, json={"product_id": 11, "brand": "Amul"})
        self.assertEqual(m1_again.status_code, 200)
        self.assertEqual(m1_again.json()["pool_id"], p_amul_id)
        self.assertFalse(m1_again.json()["created"])

        # Match Nandini -> returns SEPARATE pool
        m2 = self.client.post("/api/pools/match", headers=self.u1, json={"product_id": 12, "brand": "Nandini"})
        self.assertEqual(m2.status_code, 200)
        p_nandini_id = m2.json()["pool_id"]
        self.assertNotEqual(p_amul_id, p_nandini_id)

        # Mismatched brand rejected
        bad_brand = self.client.post("/api/pools/match", headers=self.u1, json={"product_id": 11, "brand": "Nandini"})
        self.assertEqual(bad_brand.status_code, 422)

        # Cluster 2 cannot match Cluster 1 explicitly
        bad_cluster = self.client.post("/api/pools/match", headers=self.u_c2, json={"product_id": 11, "brand": "Amul", "cluster_id": 1})
        self.assertEqual(bad_cluster.status_code, 403)

    def test_verified_join_creates_order_and_payment_and_blocks_duplicates_and_unverified(self):
        self._seed_supplier_pool(1, 11, "Amul", 56.0)
        p_amul_id = self.client.post("/api/pools/match", headers=self.u1, json={"product_id": 11, "brand": "Amul"}).json()["pool_id"]
        # Top up household wallet via manual demo mode
        self.assertEqual(self.client.post("/api/wallet/topup", headers=self.u1, json={"amount": 5000}).status_code, 200)

        # Unverified family blocked
        r_pend = self.client.post(f"/api/pools/{p_amul_id}/join", headers=self.u_pending, json={"qty": 4})
        self.assertEqual(r_pend.status_code, 403)

        # Cluster 2 family blocked from Cluster 1 pool
        r_c2 = self.client.post(f"/api/pools/{p_amul_id}/join", headers=self.u_c2, json={"qty": 4})
        self.assertEqual(r_c2.status_code, 403)

        # Invalid quantities rejected
        self.assertEqual(self.client.post(f"/api/pools/{p_amul_id}/join", headers=self.u1, json={"qty": 0}).status_code, 422)
        self.assertEqual(self.client.post(f"/api/pools/{p_amul_id}/join", headers=self.u1, json={"qty": -5}).status_code, 422)
        self.assertEqual(self.client.post(f"/api/pools/{p_amul_id}/join", headers=self.u1, json={"qty": 999}).status_code, 422)

        # Verified family 1 joins with idempotency key
        r1 = self.client.post(
            f"/api/pools/{p_amul_id}/join",
            headers=self.u1,
            json={"qty": 10, "idempotency_key": "idem-u1-pool1"},
        )
        self.assertEqual(r1.status_code, 200)
        body1 = r1.json()
        self.assertEqual(body1["hold_amount"], 560.0)
        self.assertEqual(body1["order"]["status"], "held")
        self.assertEqual(body1["payment"]["status"], "held")
        self.assertEqual(body1["payment"]["hold_amount"], 560.0)

        # Retry with same idempotency key replays cleanly
        r1_replay = self.client.post(
            f"/api/pools/{p_amul_id}/join",
            headers=self.u1,
            json={"qty": 10, "idempotency_key": "idem-u1-pool1"},
        )
        self.assertEqual(r1_replay.status_code, 200)
        self.assertTrue(r1_replay.json()["idempotent_replay"])
        self.assertEqual(r1_replay.json()["order_id"], body1["order_id"])

        # Same family trying to join again with a different key -> 409
        r1_dup = self.client.post(
            f"/api/pools/{p_amul_id}/join",
            headers=self.u1,
            json={"qty": 5, "idempotency_key": "idem-u1-pool1-new"},
        )
        self.assertEqual(r1_dup.status_code, 409)

        # Second independent family in the SAME physical household joins successfully
        r2 = self.client.post(
            f"/api/pools/{p_amul_id}/join",
            headers=self.u2,
            json={"qty": 40},
        )
        self.assertEqual(r2.status_code, 200)

        # Verify pool demand aggregated to 50 litres (unlocking tier 2!) and 2 families
        pool_state = self.client.get(f"/api/pools/{p_amul_id}").json()
        self.assertEqual(pool_state["total_qty"], 50.0)
        self.assertEqual(pool_state["order_count"], 2)
        self.assertEqual(pool_state["brand"], "Amul")

        # Closing pool blocks new orders
        self.client.post(f"/api/pools/{p_amul_id}/close")
        r_closed = self.client.post(f"/api/pools/{p_amul_id}/join", headers=self.u1, json={"qty": 2})
        self.assertEqual(r_closed.status_code, 409)

    def test_real_time_viewer_presence_tracking(self):
        self._seed_supplier_pool(1, 11, "Amul", 56.0)
        p_id = self.client.post("/api/pools/match", headers=self.u1, json={"product_id": 11, "brand": "Amul"}).json()["pool_id"]
        r1 = self.client.post(f"/api/pools/{p_id}/presence", json={"viewer_id": "tab-1"})
        self.assertEqual(r1.status_code, 200)
        self.assertEqual(r1.json()["active_viewers"], 1)

        r2 = self.client.post(f"/api/pools/{p_id}/presence", json={"viewer_id": "tab-2"})
        self.assertEqual(r2.json()["active_viewers"], 2)

        pool_res = self.client.get(f"/api/pools/{p_id}").json()
        self.assertEqual(pool_res["active_viewers"], 2)

        r_del = self.client.delete(f"/api/pools/{p_id}/presence?viewer_id=tab-1")
        self.assertEqual(r_del.status_code, 200)
        self.assertEqual(r_del.json()["active_viewers"], 1)


if __name__ == "__main__":
    unittest.main()
