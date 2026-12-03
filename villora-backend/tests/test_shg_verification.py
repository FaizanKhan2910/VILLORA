"""Tests for SHG verification dashboard, revocation, append-only history, and village-level isolation."""
from __future__ import annotations

import inspect
import os
import re
import sys
import unittest
from typing import Any
from urllib.parse import parse_qs, urlparse

from fastapi import HTTPException
from fastapi.routing import APIRoute
from pydantic import BaseModel

os.environ["DEV"] = "1"
os.environ["DISABLE_RATE_LIMIT"] = "1"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app import auth, db
from app.routes_onboarding import router as onboarding_router
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestShgVerificationDashboard(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True})
        self.mock_db.villages.insert_one({"_id": 2, "name": "Hosahalli", "village_code": "HSH", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True})
        self.mock_db.products.insert_one({"_id": 1, "name_en": "Nandini Milk", "brand": "Nandini", "unit": "litre", "shop_price": 150})
        self.mock_db.pools.insert_one({
            "_id": 1,
            "village": "Chinnapura",
            "cluster_id": 1,
            "product_id": 1,
            "shop_price": 150,
            "state": "open",
            "tiers": [{"from_qty": 0, "to_qty": None, "price": 131}],
        })

        # Users:
        # 10: SHG verifier for village 1 WITHOUT revoke permission
        # 11: Senior SHG verifier for village 1 WITH revoke permission
        # 12: Inactive SHG verifier
        # 20: Villager in village 1
        # 21: Villager in village 2
        self.mock_db.users.insert_one({
            "_id": 10, "name": "SHG Junior", "phone": "+919900000010", "role": "SHG",
            "is_active": True, "is_authorized_verifier": True, "can_revoke": False, "assigned_village_ids": [1],
        })
        self.mock_db.users.insert_one({
            "_id": 11, "name": "SHG Senior", "phone": "+919900000011", "role": "SHG",
            "is_active": True, "is_authorized_verifier": True, "can_revoke": True, "assigned_village_ids": [1],
        })
        self.mock_db.users.insert_one({
            "_id": 12, "name": "SHG Suspended", "phone": "+919900000012", "role": "SHG",
            "is_active": False, "is_authorized_verifier": True, "can_revoke": True, "assigned_village_ids": [1],
        })
        self.mock_db.users.insert_one({"_id": 20, "name": "Asha", "phone": "+919845000020", "role": "VILLAGER", "village_id": 1, "is_active": True})
        self.mock_db.users.insert_one({"_id": 21, "name": "Bhanu", "phone": "+919845000021", "role": "VILLAGER", "village_id": 2, "is_active": True})

        # Households & Families
        self.mock_db.households.insert_one({"_id": 100, "household_code": "HS-HH-100", "village_id": 1, "village": "Chinnapura", "name": "House 100", "phone": "+919845000020", "address": "Ward 1"})
        self.mock_db.households.insert_one({"_id": 200, "household_code": "HS-HH-200", "village_id": 2, "village": "Hosahalli", "name": "House 200", "phone": "+919845000021", "address": "Ward 2"})

        self.mock_db.families.insert_one({
            "_id": 1001, "household_id": 100, "family_code": "HS-FAM-001001", "family_name": "Asha Family",
            "family_name_normalized": "asha family", "primary_contact_user_id": 20, "member_user_ids": [20],
            "member_count": 4, "shg_vouching_reference": "SHG-CHN-01", "verification_status": "PENDING",
            "verification_history": [], "is_active": True,
        })
        self.mock_db.families.insert_one({
            "_id": 2001, "household_id": 200, "family_code": "HS-FAM-002001", "family_name": "Bhanu Family",
            "family_name_normalized": "bhanu family", "primary_contact_user_id": 21, "member_user_ids": [21],
            "member_count": 3, "shg_vouching_reference": "SHG-HSH-01", "verification_status": "PENDING",
            "verification_history": [], "is_active": True,
        })

        self._orig_run_in_txn = db.run_in_transaction
        db.run_in_transaction = lambda fn, require_txn=False: fn(None)

        mock_db = self.mock_db

        class _Resp:
            def __init__(self, status_code: int, data: Any):
                self.status_code = status_code
                self._data = data
                self.text = str(data)

            def json(self):
                return self._data

        class _SyncRouterClient:
            def _call(self, method: str, path: str, json=None, headers=None):
                parsed = urlparse(path)
                qs = {k: v[0] for k, v in parse_qs(parsed.query).items()}
                auth_header = (headers or {}).get("Authorization")
                from app.routes_wallet import router as wallet_router
                for route in [*onboarding_router.routes, *wallet_router.routes]:
                    if not isinstance(route, APIRoute) or method not in route.methods:
                        continue
                    pattern = "^" + re.sub(r"\{([^}]+)\}", r"(?P<\1>[^/]+)", route.path) + "$"
                    m = re.match(pattern, parsed.path)
                    if not m:
                        continue
                    sig = inspect.signature(route.endpoint)
                    kwargs: dict[str, Any] = dict(m.groupdict())
                    try:
                        for pname in sig.parameters:
                            if pname in kwargs:
                                continue
                            if pname == "d":
                                kwargs[pname] = mock_db
                            elif pname == "user":
                                kwargs[pname] = auth.get_current_user(authorization=auth_header, d=mock_db)
                            elif pname == "verifier":
                                u = auth.get_current_user(authorization=auth_header, d=mock_db)
                                kwargs[pname] = auth.require_verifier(u)
                            elif pname == "body":
                                ann = route.dependant.body_params[0].field_info.annotation if route.dependant.body_params else None
                                if ann and issubclass(ann, BaseModel):
                                    kwargs[pname] = ann(**(json or {}))
                                else:
                                    kwargs[pname] = json
                            elif pname in qs:
                                kwargs[pname] = qs[pname]
                        return _Resp(200, route.endpoint(**kwargs))
                    except HTTPException as exc:
                        return _Resp(exc.status_code, {"detail": exc.detail})
                return _Resp(404, {"detail": "Not found"})

            def get(self, path: str, **kwargs):
                return self._call("GET", path, **kwargs)

            def post(self, path: str, **kwargs):
                return self._call("POST", path, **kwargs)

        self.client = _SyncRouterClient()

    def tearDown(self):
        db.run_in_transaction = self._orig_run_in_txn

    def _hdr(self, uid: int, role: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {auth.create_access_token(uid, role)}"}

    def test_verify_revoke_reverify_and_append_only_history(self):
        h_jr = self._hdr(10, "SHG")
        h_sr = self._hdr(11, "SHG")
        h_vil = self._hdr(20, "VILLAGER")

        # Overview shows 1 pending in village 1 (village 2 is isolated!)
        ov = self.client.get("/api/verification/overview", headers=h_jr).json()
        self.assertEqual(ov["total_assigned"], 1)
        self.assertEqual(ov["pending_count"], 1)
        self.assertFalse(ov["can_revoke"])

        # Junior SHG verifies family 1001
        v1 = self.client.post("/api/verification/1001/approve", headers=h_jr, json={"notes": "SHG vouched"})
        self.assertEqual(v1.status_code, 200, v1.text)
        self.assertEqual(v1.json()["verification_status"], "VERIFIED")

        # Duplicate approve returns 409
        dup = self.client.post("/api/verification/1001/approve", headers=h_jr, json={"notes": "Again"})
        self.assertEqual(dup.status_code, 409)

        # Verified villager tops up wallet and can join pool 1
        self.assertEqual(self.client.post("/api/wallet/topup", headers=h_vil, json={"amount": 2000}).status_code, 200)
        j1 = self.client.post("/api/villager/pools/1/join", headers=h_vil, json={"qty": 4})
        self.assertEqual(j1.status_code, 200, j1.text)

        # Junior SHG WITHOUT revoke permission gets 403
        no_rev = self.client.post("/api/verification/1001/revoke", headers=h_jr, json={"category": "Other", "reason": "Test"})
        self.assertEqual(no_rev.status_code, 403)

        # Senior SHG WITH revoke permission revokes family 1001
        rev = self.client.post(
            "/api/verification/1001/revoke",
            headers=h_sr,
            json={"category": "Duplicate family identified", "reason": "Confirmed duplicate entry"},
        )
        self.assertEqual(rev.status_code, 200, rev.text)
        self.assertEqual(rev.json()["verification_status"], "REVOKED")

        # Existing order was NOT deleted
        self.assertEqual(len(self.mock_db.orders.rows), 1)

        # Revoked family is blocked from pool 1 (403)
        j2 = self.client.post("/api/villager/pools/1/join", headers=h_vil, json={"qty": 2})
        self.assertEqual(j2.status_code, 403)

        # Senior SHG re-verifies family 1001 -> creates REVERIFIED event without erasing history
        reverify = self.client.post("/api/verification/1001/approve", headers=h_sr, json={"notes": "Resolved"})
        self.assertEqual(reverify.status_code, 200)

        detail = self.client.get("/api/verification/families/1001", headers=h_sr).json()
        actions = [log["action"] for log in detail["audit_logs"]]
        self.assertEqual(set(actions), {"VERIFIED", "REVOKED", "REVERIFIED"})
        self.assertEqual(len(detail["verification_history"]), 3)

        # History filtering & activity
        hist_revoked = self.client.get("/api/verification/history?action=REVOKED", headers=h_sr).json()
        self.assertEqual(hist_revoked["total"], 1)
        act_sr = self.client.get("/api/verification/activity", headers=h_sr).json()
        self.assertEqual(act_sr["revoked_count"], 1)
        self.assertEqual(act_sr["reverified_count"], 1)

    def test_village_isolation_and_rbac_security(self):
        h_jr = self._hdr(10, "SHG")
        h_vil = self._hdr(20, "VILLAGER")
        h_susp = self._hdr(12, "SHG")

        # Non-SHG villager gets 403 on all SHG routes
        self.assertEqual(self.client.get("/api/verification/overview", headers=h_vil).status_code, 403)
        self.assertEqual(self.client.get("/api/verification/history", headers=h_vil).status_code, 403)

        # Inactive/suspended SHG member gets 401
        self.assertEqual(self.client.get("/api/verification/overview", headers=h_susp).status_code, 401)

        # SHG member assigned to village 1 CANNOT access or reject village 2 family (2001)
        self.assertEqual(self.client.get("/api/verification/families/2001", headers=h_jr).status_code, 403)
        self.assertEqual(self.client.post("/api/verification/2001/approve", headers=h_jr, json={}).status_code, 403)

        # Rejection requires a reason (422 if empty)
        self.assertEqual(self.client.post("/api/verification/1001/reject", headers=h_jr, json={"notes": ""}).status_code, 422)


if __name__ == "__main__":
    unittest.main()
