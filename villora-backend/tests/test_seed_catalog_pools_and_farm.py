"""Tests for idempotent seeding of all catalog pools, extended catalog items, and farm produce items."""
from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["DISABLE_RATE_LIMIT"] = "1"
os.environ["DEV"] = "1"
os.environ["ENABLE_MANUAL_WALLET_TOPUP"] = "1"

from app import auth
from app import db as app_db
from app import main as app_main
from app.seed import FARMER_PRODUCE_ITEMS, PRODUCTS, seed
from tests.test_onboarding_and_dashboard import _InMemoryCollection, _InMemoryDB


def _attach_bulk_write(mock_db: _InMemoryDB) -> None:
    if not hasattr(_InMemoryCollection, "bulk_write"):
        def bulk_write(self, ops):
            for op in ops:
                filt = getattr(op, "_filter", None)
                doc = getattr(op, "_doc", None)
                upsert = getattr(op, "_upsert", False)
                if filt is not None and doc is not None:
                    self.update_one(filt, doc, upsert=upsert)

        _InMemoryCollection.bulk_write = bulk_write

    if not hasattr(_InMemoryCollection, "count_documents"):
        def count_documents(self, filt=None):
            return len(list(self.find(filt or {})))

        _InMemoryCollection.count_documents = count_documents


class TestSeedCatalogPoolsAndFarm(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        _attach_bulk_write(self.mock_db)
        app_main.app.dependency_overrides[app_db.get_db] = lambda: self.mock_db
        self._orig_txn = app_db.run_in_transaction
        app_db.run_in_transaction = lambda fn, require_txn=False: fn(None)
        self.client = TestClient(app_main.app)

    def tearDown(self):
        app_main.app.dependency_overrides.clear()
        app_db.run_in_transaction = self._orig_txn

    def test_seed_creates_pools_for_all_catalog_items_and_is_idempotent(self):
        # Simulate pre-existing user-created product & supplier_product (like IDs 1..4 / 20 in live DB)
        self.mock_db.products.insert_one({
            "_id": 20,
            "catalogue_id": "custom-basmati-20",
            "name_en": "basmati riceee",
            "category": "Rice and grains",
            "brand": "rice basmati",
            "unit": "kg",
            "shop_price": 75.0,
            "is_active": True,
            "available_clusters": [1, 2],
        })
        self.mock_db.pools.insert_one({
            "_id": 10,
            "product_id": 20,
            "brand": "rice basmati",
            "village": "Chinnapura",
            "cluster_id": 1,
            "shop_price": 75.0,
            "state": "COMPLETED",
        })
        self.mock_db.supplier_products.insert_one({
            "_id": 1,
            "supplier_id": 99,
            "product_id": 20,
            "name": "Existing supplier item",
            "category": "Rice and grains",
            "brand": "rice basmati",
            "unit": "kg",
            "pricing_tiers": [{"min_qty": 1, "price_per_unit": 70.0}],
            "is_active": True,
        })

        counts1 = seed(self.mock_db)

        # Every active product (all seeded PRODUCTS + pre-existing product 20) must have an open pool
        active_products = list(self.mock_db.products.find({"is_active": {"$ne": False}}))
        self.assertGreaterEqual(len(active_products), len(PRODUCTS) + 1)
        for prod in active_products:
            open_pool = self.mock_db.pools.find_one({
                "product_id": prod["_id"],
                "state": {"$in": ["open", "OPEN"]},
            })
            self.assertIsNotNone(open_pool, f"Missing open pool for product {prod['_id']} ({prod.get('name_en')})")
            self.assertEqual(open_pool["cluster_id"], 1)

        # Pre-existing supplier_product _id=1 was not clobbered
        preserved = self.mock_db.supplier_products.find_one({"_id": 1})
        self.assertEqual(preserved["supplier_id"], 99)

        # Idempotency check
        counts2 = seed(self.mock_db)
        self.assertEqual(counts1["products"], counts2["products"])
        self.assertEqual(counts1["pools"], counts2["pools"])
        self.assertEqual(counts1["suppliers"], counts2["suppliers"])
        self.assertEqual(counts1["supplier_products"], counts2["supplier_products"])

    def test_seeded_catalog_pools_and_join_flow_via_api(self):
        seed(self.mock_db)
        villager_headers = {"Authorization": f"Bearer {auth.create_access_token(1, 'VILLAGER')}"}

        res = self.client.get("/api/catalog/products", headers=villager_headers)
        self.assertEqual(res.status_code, 200, res.text)
        products = res.json()["products"]

        # Every brand of every catalog product should have an active_pool_id
        product_keys = {p["product_key"] for p in products}
        self.assertIn("moong-dal", product_keys)
        self.assertIn("npk-fertiliser", product_keys)
        for prod in products:
            for brand in prod["brands"]:
                self.assertIsNotNone(
                    brand["active_pool_id"],
                    f"Brand {brand['brand']} of {prod['product_key']} has no active_pool_id",
                )

        # Match pool for newly seeded product 21 (Moong dal)
        match_res = self.client.post(
            "/api/pools/match",
            json={"product_id": 21, "brand": "Farm Fresh"},
            headers=villager_headers,
        )
        self.assertEqual(match_res.status_code, 200, match_res.text)
        pool_id = match_res.json()["pool_id"]

        # Top up wallet & join the newly seeded pool
        topup = self.client.post(
            "/api/wallet/topup",
            json={"amount": 2000, "idempotency_key": "seed-test-topup-1"},
            headers=villager_headers,
        )
        self.assertEqual(topup.status_code, 200, topup.text)

        join_res = self.client.post(
            f"/api/pools/{pool_id}/join",
            json={"qty": 5, "idempotency_key": "seed-test-join-1"},
            headers=villager_headers,
        )
        self.assertEqual(join_res.status_code, 200, join_res.text)
        self.assertEqual(join_res.json()["order"]["qty"], 5)

    def test_seeded_farm_items_and_direct_order_via_api(self):
        seed(self.mock_db)

        market_res = self.client.get("/api/farmer-market/produce")
        self.assertEqual(market_res.status_code, 200, market_res.text)
        items = market_res.json()["items"]
        self.assertEqual(len(items), len(FARMER_PRODUCE_ITEMS))
        for item in items:
            self.assertTrue(item["farmer_is_verified"])
            self.assertEqual(item["availability_status"], "AVAILABLE")

        # Filter by category
        veg_res = self.client.get("/api/farmer-market/produce?category=Vegetables")
        self.assertEqual(veg_res.status_code, 200)
        self.assertGreaterEqual(len(veg_res.json()["items"]), 3)

        # Place direct order as verified villager
        villager_headers = {"Authorization": f"Bearer {auth.create_access_token(1, 'VILLAGER')}"}
        self.client.post(
            "/api/wallet/topup",
            json={"amount": 2000, "idempotency_key": "seed-farm-topup-1"},
            headers=villager_headers,
        )
        order_res = self.client.post(
            "/api/farmer-market/orders",
            json={"produce_id": 101, "qty": 3, "fulfilment_mode": "PICKUP", "idempotency_key": "seed-farm-order-1"},
            headers=villager_headers,
        )
        self.assertEqual(order_res.status_code, 200, order_res.text)
        self.assertEqual(order_res.json()["order"]["status"], "PENDING")
        self.assertEqual(order_res.json()["order"]["qty"], 3.0)


if __name__ == "__main__":
    unittest.main()
