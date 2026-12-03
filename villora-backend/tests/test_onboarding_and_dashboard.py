"""End-to-end API tests for registration, 3 families in 1 household, verification RBAC, and villager dashboard."""
from __future__ import annotations

import inspect
import os
import re
import sys
import unittest
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import parse_qs, urlparse

from bson import ObjectId
from fastapi import HTTPException
from fastapi.routing import APIRoute
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

os.environ["DEV"] = "1"
os.environ["DISABLE_RATE_LIMIT"] = "1"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app import db
from app.main import app


class _InMemoryCursor(list):
    def sort(self, key, direction=1):
        if isinstance(key, list):
            key, direction = key[0]
        return _InMemoryCursor(
            sorted(
                self,
                key=lambda x: (0, x.get(key)) if isinstance(x.get(key), (int, float)) else (1, str(x.get(key, ""))),
                reverse=(direction == -1),
            )
        )

    def limit(self, n):
        return _InMemoryCursor(self[:n])


def _match_doc(doc: dict[str, Any], query: dict[str, Any]) -> bool:
    for k, v in query.items():
        if k == "$or":
            if not any(_match_doc(doc, sub) for sub in v):
                return False
            continue
        val = doc.get(k)
        if isinstance(v, dict):
            if "$in" in v and val not in v["$in"]:
                return False
            if "$nin" in v and val in v["$nin"]:
                return False
            if "$ne" in v and val == v["$ne"]:
                return False
            if "$gte" in v and (val is None or val < v["$gte"]):
                return False
            if "$gt" in v and (val is None or val <= v["$gt"]):
                return False
            if "$lte" in v and (val is None or val > v["$lte"]):
                return False
            if "$lt" in v and (val is None or val >= v["$lt"]):
                return False
            if "$exists" in v:
                exists = k in doc and doc[k] is not None
                if bool(v["$exists"]) != exists:
                    return False
            if "$regex" in v:
                import re
                flags = re.IGNORECASE if "i" in v.get("$options", "") else 0
                if not isinstance(val, str) or not re.search(v["$regex"], val, flags):
                    return False
        else:
            if isinstance(val, list):
                if v not in val:
                    return False
            elif val != v:
                return False
    return True


class _InMemoryCollection:
    def __init__(self, name: str):
        self.name = name
        self.rows: list[dict[str, Any]] = []

    def _check_uniques(self, doc: dict[str, Any], exclude_id=None):
        for r in self.rows:
            if exclude_id is not None and r.get("_id") == exclude_id:
                continue
            if self.name == "users" and r.get("phone") == doc.get("phone"):
                raise DuplicateKeyError("uniq_user_phone")
            if self.name == "families":
                if r.get("family_code") == doc.get("family_code"):
                    raise DuplicateKeyError("uniq_family_code")
                if doc.get("is_active", True) and r.get("is_active", True):
                    if r.get("primary_contact_user_id") == doc.get("primary_contact_user_id"):
                        raise DuplicateKeyError("uniq_active_primary_contact_user")
                    if r.get("household_id") == doc.get("household_id") and r.get("family_name_normalized") == doc.get("family_name_normalized"):
                        raise DuplicateKeyError("uniq_household_family_name")
            if self.name == "orders" and doc.get("family_id") is not None:
                if r.get("pool_id") == doc.get("pool_id") and r.get("family_id") == doc.get("family_id") and r.get("status") in ("held", "charged"):
                    raise DuplicateKeyError("uniq_pool_family_active")
            if self.name == "ledger" and r.get("seq") == doc.get("seq"):
                raise DuplicateKeyError("uniq_seq")
            if self.name == "wallets" and r.get("household_id") == doc.get("household_id"):
                raise DuplicateKeyError("uniq_wallet_household")
            if self.name == "wallet_transactions" and r.get("idempotency_key") == doc.get("idempotency_key"):
                raise DuplicateKeyError("uniq_wallet_tx_idempotency")

    def insert_one(self, doc: dict[str, Any], session=None):
        copy = dict(doc)
        if "_id" not in copy or copy["_id"] is None:
            copy["_id"] = ObjectId()
        self._check_uniques(copy)
        self.rows.append(copy)

        class _Res:
            inserted_id = copy["_id"]
        return _Res()

    def insert_many(self, docs: list[dict[str, Any]], session=None):
        ids = []
        for d in docs:
            ids.append(self.insert_one(d, session=session).inserted_id)
        class _Res:
            inserted_ids = ids
        return _Res()

    def find_one(self, query=None, projection=None, sort=None, session=None):
        query = query or {}
        matches = [r for r in self.rows if _match_doc(r, query)]
        if sort:
            key, direction = sort[0]
            matches.sort(
                key=lambda x: (0, x.get(key)) if isinstance(x.get(key), (int, float)) else (1, str(x.get(key, ""))),
                reverse=(direction == -1),
            )
        return dict(matches[0]) if matches else None

    def find(self, query=None, projection=None, sort=None, session=None):
        query = query or {}
        cursor = _InMemoryCursor([dict(r) for r in self.rows if _match_doc(r, query)])
        if sort:
            cursor = cursor.sort(sort)
        return cursor

    def update_one(self, query: dict[str, Any], update: dict[str, Any], upsert: bool = False, session=None):
        target = None
        for r in self.rows:
            if _match_doc(r, query):
                target = r
                break
        if target is None:
            if not upsert:
                class _Res:
                    modified_count = 0
                return _Res()
            target = dict(query)
            if "_id" not in target:
                target["_id"] = ObjectId()
            target.update(update.get("$setOnInsert", {}))
            self.rows.append(target)
        if "$set" in update:
            target.update(update["$set"])
        if "$inc" in update:
            for k, v in update["$inc"].items():
                target[k] = target.get(k, 0) + v
        if "$addToSet" in update:
            for k, v in update["$addToSet"].items():
                lst = target.setdefault(k, [])
                if v not in lst:
                    lst.append(v)
        if "$push" in update:
            for k, v in update["$push"].items():
                if isinstance(v, dict) and "$each" in v:
                    target.setdefault(k, []).extend(v["$each"])
                else:
                    target.setdefault(k, []).append(v)

        class _Res:
            modified_count = 1
        return _Res()

    def update_many(self, query: dict[str, Any], update: dict[str, Any], session=None):
        count = 0
        for target in self.rows:
            if _match_doc(target, query):
                if "$set" in update:
                    target.update(update["$set"])
                if "$inc" in update:
                    for k, v in update["$inc"].items():
                        target[k] = target.get(k, 0) + v
                count += 1
        class _Res:
            modified_count = count
        return _Res()

    def find_one_and_update(self, query: dict[str, Any], update: dict[str, Any], return_document=None, session=None):
        target = None
        for r in self.rows:
            if _match_doc(r, query):
                target = r
                break
        if target is None:
            return None
        if "$set" in update:
            target.update(update["$set"])
        if "$inc" in update:
            for k, v in update["$inc"].items():
                target[k] = target.get(k, 0) + v
        if "$push" in update:
            for k, v in update["$push"].items():
                if isinstance(v, dict) and "$each" in v:
                    target.setdefault(k, []).extend(v["$each"])
                else:
                    target.setdefault(k, []).append(v)
        return dict(target)

    def aggregate(self, pipeline: list[dict[str, Any]], session=None):
        docs = list(self.rows)
        for stage in pipeline:
            if "$match" in stage:
                docs = [d for d in docs if _match_doc(d, stage["$match"])]
            elif "$group" in stage:
                spec = stage["$group"]
                key_expr = spec["_id"]
                groups: dict[Any, list[dict[str, Any]]] = {}
                for d in docs:
                    gk = d.get(key_expr[1:]) if isinstance(key_expr, str) and key_expr.startswith("$") else None
                    groups.setdefault(gk, []).append(d)
                out = []
                for gk, grp in groups.items():
                    row: dict[str, Any] = {"_id": gk}
                    for field, agg in spec.items():
                        if field == "_id":
                            continue
                        if "$sum" in agg:
                            expr = agg["$sum"]
                            if expr == 1:
                                row[field] = len(grp)
                            elif isinstance(expr, str) and expr.startswith("$"):
                                row[field] = sum(x.get(expr[1:], 0) for x in grp)
                        elif "$addToSet" in agg:
                            expr = agg["$addToSet"]
                            fname = expr[1:]
                            row[field] = list({x.get(fname) for x in grp if x.get(fname) is not None})
                    out.append(row)
                docs = out
        return iter(docs)


class _InMemoryDB:
    def __init__(self):
        self._cols: dict[str, _InMemoryCollection] = {}

    def __getattr__(self, name: str) -> _InMemoryCollection:
        if name.startswith("_"):
            raise AttributeError(name)
        return self._cols.setdefault(name, _InMemoryCollection(name))

    def __getitem__(self, name: str) -> _InMemoryCollection:
        return self._cols.setdefault(name, _InMemoryCollection(name))


class TestOnboardingAndDashboardWorkflow(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        # Seed cluster, village, product, pool, and an authorized village captain
        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar Cluster", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True})
        self.mock_db.products.insert_one({"_id": 1, "name_en": "Nandini Milk", "name_kn": "ನಂದಿನಿ ಹಾಲು", "brand": "Nandini", "category": "dairy", "unit": "litre", "shop_price": 150})
        self.mock_db.pools.insert_one({
            "_id": 1,
            "village": "Chinnapura",
            "cluster_id": 1,
            "product_id": 1,
            "brand": "Nandini",
            "shop_price": 150,
            "state": "open",
            "tiers": [{"from_qty": 0, "to_qty": 49, "price": 146}, {"from_qty": 50, "to_qty": 149, "price": 131}, {"from_qty": 150, "to_qty": None, "price": 125}],
        })
        self.mock_db.users.insert_one({"_id": 99, "name": "Captain Meena", "phone": "+919900000099", "role": "CAPTAIN", "preferred_language": "kn", "is_active": True, "is_phone_verified": True})

        app.dependency_overrides[db.get_db] = lambda: self.mock_db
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

        from app.routes_onboarding import router as onboarding_router
        from app.routes_wallet import router as wallet_router

        class _SyncRouterClient:
            def _call(self, method: str, path: str, json=None, headers=None):
                parsed = urlparse(path)
                qs = {k: v[0] for k, v in parse_qs(parsed.query).items()}
                auth_header = (headers or {}).get("Authorization")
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
                        for pname, param in sig.parameters.items():
                            if pname in kwargs:
                                continue
                            if pname == "d":
                                kwargs[pname] = mock_db
                            elif pname == "user":
                                from app import auth as _auth
                                kwargs[pname] = _auth.get_current_user(authorization=auth_header, d=mock_db)
                            elif pname == "verifier":
                                from app import auth as _auth
                                u = _auth.get_current_user(authorization=auth_header, d=mock_db)
                                kwargs[pname] = _auth.require_verifier(u)
                            elif pname == "authorization":
                                kwargs[pname] = auth_header
                            elif pname == "body":
                                ann = route.dependant.body_params[0].field_info.annotation if route.dependant.body_params else None
                                if ann and issubclass(ann, BaseModel):
                                    kwargs[pname] = ann(**(json or {}))
                                else:
                                    kwargs[pname] = json
                            elif pname in qs:
                                kwargs[pname] = qs[pname]
                        res = route.endpoint(**kwargs)
                        return _Resp(200, res)
                    except HTTPException as exc:
                        return _Resp(exc.status_code, {"detail": exc.detail})
                return _Resp(404, {"detail": "Not found"})

            def get(self, path: str, **kwargs):
                return self._call("GET", path, **kwargs)

            def post(self, path: str, **kwargs):
                return self._call("POST", path, **kwargs)

        self.client = _SyncRouterClient()

    def tearDown(self):
        app.dependency_overrides.clear()
        db.run_in_transaction = self._orig_run_in_txn

    def _register_and_login(self, phone: str, name: str, lang: str = "kn") -> tuple[str, dict]:
        r1 = self.client.post("/api/auth/register", json={"phone": phone, "preferred_language": lang})
        self.assertEqual(r1.status_code, 200, r1.text)
        otp = r1.json()["simulated_otp"]
        r2 = self.client.post("/api/auth/verify-otp", json={"phone": phone, "otp": otp, "purpose": "register", "preferred_language": lang})
        self.assertEqual(r2.status_code, 200, r2.text)
        token = r2.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        r3 = self.client.post("/api/registration/profile", headers=headers, json={"name": name, "preferred_language": lang, "village_id": 1})
        self.assertEqual(r3.status_code, 200, r3.text)
        return token, headers

    def test_duplicate_phone_registration_and_otp_expiry(self):
        _, _ = self._register_and_login("9845011111", "Lakshmamma")
        # Duplicate registration must return 409
        dup = self.client.post("/api/auth/register", json={"phone": "+91 98450 11111", "preferred_language": "kn"})
        self.assertEqual(dup.status_code, 409)

        # OTP expiration check
        r = self.client.post("/api/auth/register", json={"phone": "9845022222", "preferred_language": "en"})
        otp = r.json()["simulated_otp"]
        self.mock_db.otp_challenges.rows[-1]["expires_at"] = datetime.now(timezone.utc) - timedelta(seconds=10)
        exp = self.client.post("/api/auth/verify-otp", json={"phone": "9845022222", "otp": otp, "purpose": "register"})
        self.assertEqual(exp.status_code, 400)
        self.assertIn("expired", exp.json()["detail"].lower())

    def test_three_families_same_household_verification_and_dashboard(self):
        # 1. Three independent users register
        _, h_a = self._register_and_login("9845000001", "Asha Gowda", "kn")
        _, h_b = self._register_and_login("9845000002", "Bhavya Shetty", "te")
        _, h_c = self._register_and_login("9845000003", "Chitra Naik", "hi")

        # 2. User A creates Household H001; Users B and C search and associate with the same Household
        hh_res = self.client.post("/api/households", headers=h_a, json={"village_id": 1, "address": "Ward 2, Near Banyan Tree", "head_of_household": "Gowda House"})
        self.assertEqual(hh_res.status_code, 200, hh_res.text)
        hh = hh_res.json()
        search_res = self.client.get(f"/api/households/search?q={hh['household_code']}", headers=h_b)
        self.assertEqual(search_res.status_code, 200)
        self.assertEqual(len(search_res.json()), 1)

        self.assertEqual(self.client.post("/api/households/join-request", headers=h_b, json={"household_id": hh["id"]}).status_code, 200)
        self.assertEqual(self.client.post("/api/households/join-request", headers=h_c, json={"household_id": hh["id"]}).status_code, 200)

        # 3. All three create independent families in the SAME physical household
        fa = self.client.post("/api/families", headers=h_a, json={"household_id": hh["id"], "family_name": "Asha Family", "member_count": 4, "shg_vouching_reference": "SHG-CHN-01"})
        fb = self.client.post("/api/families", headers=h_b, json={"household_id": hh["id"], "family_name": "Bhavya Family", "member_count": 3, "shg_vouching_reference": "SHG-CHN-02"})
        fc = self.client.post("/api/families", headers=h_c, json={"household_id": hh["id"], "family_name": "Chitra Family", "member_count": 2, "shg_vouching_reference": "SHG-CHN-03"})
        self.assertEqual(fa.status_code, 200, fa.text)
        self.assertEqual(fb.status_code, 200, fb.text)
        self.assertEqual(fc.status_code, 200, fc.text)

        # Duplicate family creation by same user blocked
        dup_fam = self.client.post("/api/families", headers=h_a, json={"household_id": hh["id"], "family_name": "Second Account", "member_count": 2})
        self.assertEqual(dup_fam.status_code, 409)

        # 4. Pending family dashboard blocks pool join & unauthorized verification
        dash_pending = self.client.get("/api/villager/dashboard", headers=h_a).json()
        self.assertEqual(dash_pending["dashboard_state"], "FAMILY_PENDING")
        self.assertEqual(self.client.post("/api/villager/pools/1/join", headers=h_a, json={"qty": 5}).status_code, 403)
        self.assertEqual(self.client.post(f"/api/verification/{fa.json()['id']}/approve", headers=h_a, json={}).status_code, 403)

        # 5. Authorized Captain logs in and verifies all three families
        cap_login = self.client.post("/api/auth/login", json={"phone": "+919900000099"})
        cap_otp = cap_login.json()["simulated_otp"]
        cap_token = self.client.post("/api/auth/verify-otp", json={"phone": "+919900000099", "otp": cap_otp, "purpose": "login"}).json()["token"]
        h_cap = {"Authorization": f"Bearer {cap_token}"}

        pending_list = self.client.get("/api/verification/pending", headers=h_cap).json()
        self.assertEqual(len(pending_list), 3)
        self.assertEqual(pending_list[0]["sibling_family_count"], 3)

        for f_resp in (fa, fb, fc):
            fid = f_resp.json()["id"]
            ok = self.client.post(f"/api/verification/{fid}/approve", headers=h_cap, json={"notes": "SHG vouched"})
            self.assertEqual(ok.status_code, 200, ok.text)
            self.assertEqual(ok.json()["verification_status"], "VERIFIED")

        # 6. Top up shared household wallet once; all three verified families at the same household can independently join Pool 1!
        self.assertEqual(self.client.post("/api/wallet/topup", headers=h_a, json={"amount": 15000}).status_code, 200)
        for hdr, qty in ((h_a, 10), (h_b, 20), (h_c, 25)):
            jr = self.client.post("/api/villager/pools/1/join", headers=hdr, json={"qty": qty})
            self.assertEqual(jr.status_code, 200, jr.text)

        dash_a = self.client.get("/api/villager/dashboard", headers=h_a).json()
        self.assertEqual(dash_a["dashboard_state"], "FAMILY_VERIFIED")
        self.assertEqual(dash_a["pools"][0]["total_qty"], 55.0)
        self.assertEqual(dash_a["pools"][0]["current_unit_price"], 131)
        self.assertEqual(len(dash_a["orders"]), 1)
        self.assertEqual(dash_a["orders"][0]["qty"], 10)

    def test_join_existing_family_and_unauthorized_approval(self):
        _, h_owner = self._register_and_login("9845000011", "Owner User")
        hh = self.client.post("/api/households", headers=h_owner, json={"village_id": 1, "address": "Main Road"}).json()
        fam = self.client.post("/api/families", headers=h_owner, json={"household_id": hh["id"], "family_name": "Owner Family", "member_count": 2}).json()

        _, h_member = self._register_and_login("9845000012", "Member User")
        _, h_stranger = self._register_and_login("9845000013", "Stranger User")

        req = self.client.post("/api/families/join-request", headers=h_member, json={"family_code": fam["family_code"], "relationship": "Sister"})
        self.assertEqual(req.status_code, 200, req.text)
        req_id = req.json()["id"]

        # Stranger cannot approve membership
        unauth = self.client.post(f"/api/families/{fam['id']}/members/{req_id}/approve", headers=h_stranger, json={"approve": True})
        self.assertEqual(unauth.status_code, 403)

        # Primary contact approves membership
        auth_ok = self.client.post(f"/api/families/{fam['id']}/members/{req_id}/approve", headers=h_owner, json={"approve": True})
        self.assertEqual(auth_ok.status_code, 200)
        self.assertEqual(auth_ok.json()["status"], "APPROVED")


if __name__ == "__main__":
    unittest.main()
