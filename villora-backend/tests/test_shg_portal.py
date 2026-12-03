"""Tests for SHG profile, member management, household history search, audit logs, reports, and isolation."""
from __future__ import annotations

import os
import sys
import unittest

os.environ["DEV"] = "1"
os.environ["DISABLE_RATE_LIMIT"] = "1"

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from fastapi.testclient import TestClient

from app import auth, db
from app.main import app
from tests.test_onboarding_and_dashboard import _InMemoryDB


class TestShgPortalComplete(unittest.TestCase):
    def setUp(self):
        self.mock_db = _InMemoryDB()
        self.mock_db.clusters.insert_one({"_id": 1, "name": "Kolar", "cluster_code": "KLR-01", "district": "Kolar", "is_active": True})
        self.mock_db.villages.insert_one({"_id": 1, "name": "Chinnapura", "village_code": "CHN", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True})
        self.mock_db.villages.insert_one({"_id": 2, "name": "Hosahalli", "village_code": "HSH", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True})

        self.mock_db.shg_groups.insert_one({
            "_id": 1,
            "shg_code": "SHG-CHN-01",
            "name": "Chinnapura Mahila SHG",
            "village_id": 1,
            "village_name": "Chinnapura",
            "gram_panchayat": "Chinnapura GP",
            "district": "Kolar",
            "coordinator_user_id": 11,
            "coordinator_name": "SHG Senior",
            "contact_number": "+919900000011",
            "verification_status": "VERIFIED",
            "is_active": True,
        })
        self.mock_db.shg_groups.insert_one({
            "_id": 2,
            "shg_code": "SHG-HSH-01",
            "name": "Hosahalli Mahila SHG",
            "village_id": 2,
            "village_name": "Hosahalli",
            "gram_panchayat": "Hosahalli GP",
            "district": "Kolar",
            "coordinator_user_id": 15,
            "coordinator_name": "Hosahalli Lead",
            "contact_number": "+919900000015",
            "verification_status": "VERIFIED",
            "is_active": True,
        })

        # Users
        self.mock_db.users.insert_one({
            "_id": 10, "name": "SHG Junior", "phone": "+919900000010", "role": "SHG",
            "is_active": True, "is_authorized_verifier": True, "can_revoke": False, "assigned_village_ids": [1], "shg_id": 1,
        })
        self.mock_db.users.insert_one({
            "_id": 11, "name": "SHG Senior", "phone": "+919900000011", "role": "SHG",
            "is_active": True, "is_authorized_verifier": True, "can_revoke": True, "assigned_village_ids": [1], "shg_id": 1,
        })
        self.mock_db.users.insert_one({
            "_id": 15, "name": "Hosahalli Lead", "phone": "+919900000015", "role": "SHG",
            "is_active": True, "is_authorized_verifier": True, "can_revoke": True, "assigned_village_ids": [2], "shg_id": 2,
        })
        self.mock_db.users.insert_one({"_id": 20, "name": "Asha Devi", "phone": "+919845000020", "role": "VILLAGER", "village_id": 1, "is_active": True})
        self.mock_db.users.insert_one({"_id": 21, "name": "Bhanu Priya", "phone": "+919845000021", "role": "VILLAGER", "village_id": 2, "is_active": True})

        self.mock_db.shg_members.insert_one({
            "_id": 1, "shg_id": 1, "user_id": 11, "member_code": "SHG-MEM-001",
            "name": "SHG Senior", "phone": "+919900000011", "shg_role": "COORDINATOR", "status": "ACTIVE",
        })
        self.mock_db.shg_members.insert_one({
            "_id": 2, "shg_id": 2, "user_id": 15, "member_code": "SHG-MEM-002",
            "name": "Hosahalli Lead", "phone": "+919900000015", "shg_role": "COORDINATOR", "status": "ACTIVE",
        })

        self.mock_db.households.insert_one({"_id": 100, "household_code": "HS-HH-100", "village_id": 1, "village": "Chinnapura", "name": "House 100", "phone": "+919845000020", "address": "Ward 1"})
        self.mock_db.households.insert_one({"_id": 200, "household_code": "HS-HH-200", "village_id": 2, "village": "Hosahalli", "name": "House 200", "phone": "+919845000021", "address": "Ward 2"})

        self.mock_db.families.insert_one({
            "_id": 1001, "household_id": 100, "family_code": "HS-FAM-001001", "family_name": "Asha Family",
            "family_name_normalized": "asha family", "primary_contact_user_id": 20, "member_user_ids": [20],
            "member_count": 4, "shg_vouching_reference": "SHG-CHN-01", "verification_status": "PENDING",
            "verification_evidence": "Signed SHG register page 12", "verification_history": [], "is_active": True,
        })
        self.mock_db.families.insert_one({
            "_id": 2001, "household_id": 200, "family_code": "HS-FAM-002001", "family_name": "Bhanu Family",
            "family_name_normalized": "bhanu family", "primary_contact_user_id": 21, "member_user_ids": [21],
            "member_count": 3, "shg_vouching_reference": "SHG-HSH-01", "verification_status": "PENDING",
            "verification_history": [], "is_active": True,
        })

        app.dependency_overrides[db.get_db] = lambda: self.mock_db
        self.client = TestClient(app)

    def tearDown(self):
        app.dependency_overrides.clear()

    def _hdr(self, uid: int, role: str) -> dict[str, str]:
        return {"Authorization": f"Bearer {auth.create_access_token(uid, role)}"}

    def test_shg_profile_and_protected_fields(self):
        h_sr = self._hdr(11, "SHG")
        h_jr = self._hdr(10, "SHG")

        res = self.client.get("/api/shg/profile", headers=h_sr)
        self.assertEqual(res.status_code, 200, res.text)
        data = res.json()
        self.assertEqual(data["shg_code"], "SHG-CHN-01")
        self.assertEqual(data["associated_members_count"], 1)

        # Junior SHG cannot edit profile
        deny = self.client.patch("/api/shg/profile", headers=h_jr, json={"gram_panchayat": "New GP"})
        self.assertEqual(deny.status_code, 403)

        # Protected fields cannot be modified directly
        prot = self.client.patch("/api/shg/profile", headers=h_sr, json={"verification_status": "PENDING"})
        self.assertEqual(prot.status_code, 403)
        prot2 = self.client.patch("/api/shg/profile", headers=h_sr, json={"shg_code": "HACKED"})
        self.assertEqual(prot2.status_code, 403)

        # Permitted update persists and records audit log
        upd = self.client.patch(
            "/api/shg/profile",
            headers=h_sr,
            json={"gram_panchayat": "Chinnapura South GP", "meeting_schedule": "Fridays 5 PM"},
        )
        self.assertEqual(upd.status_code, 200, upd.text)
        self.assertEqual(upd.json()["gram_panchayat"], "Chinnapura South GP")
        self.assertEqual(upd.json()["meeting_schedule"], "Fridays 5 PM")

        logs = self.client.get("/api/shg/audit-logs?action_type=SHG_PROFILE_UPDATED", headers=h_sr).json()
        self.assertEqual(logs["total"], 1)

    def test_shg_members_crud_and_isolation(self):
        h_sr = self._hdr(11, "SHG")
        h_jr = self._hdr(10, "SHG")
        h_other = self._hdr(15, "SHG")

        # Junior cannot add member
        self.assertEqual(
            self.client.post("/api/shg/members", headers=h_jr, json={"name": "Kavitha", "phone": "9876543210"}).status_code,
            403,
        )

        # Senior adds member
        add = self.client.post(
            "/api/shg/members",
            headers=h_sr,
            json={"name": "Kavitha Rao", "phone": "9876543210", "shg_role": "TREASURER"},
        )
        self.assertEqual(add.status_code, 200, add.text)
        mid = add.json()["id"]
        self.assertEqual(add.json()["shg_role"], "TREASURER")

        # Update member
        upd = self.client.patch(f"/api/shg/members/{mid}", headers=h_sr, json={"shg_role": "SECRETARY"})
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["shg_role"], "SECRETARY")

        # Deactivate requires reason
        no_reason = self.client.post(f"/api/shg/members/{mid}/status", headers=h_sr, json={"active": False, "reason": ""})
        self.assertEqual(no_reason.status_code, 422)

        deact = self.client.post(
            f"/api/shg/members/{mid}/status",
            headers=h_sr,
            json={"active": False, "reason": "Relocated to another village"},
        )
        self.assertEqual(deact.status_code, 200)
        self.assertEqual(deact.json()["status"], "INACTIVE")

        # SHG B (Hosahalli) cannot view or modify SHG A's member
        self.assertEqual(self.client.get(f"/api/shg/members/{mid}/activity", headers=h_other).status_code, 404)
        self.assertEqual(self.client.patch(f"/api/shg/members/{mid}", headers=h_other, json={"name": "Hijack"}).status_code, 404)

    def test_household_search_overview_and_reports(self):
        h_sr = self._hdr(11, "SHG")
        h_other = self._hdr(15, "SHG")

        # Search by household_code and representative name
        by_hh = self.client.get("/api/verification/families?status=ALL&search=HS-HH-100", headers=h_sr).json()
        self.assertEqual(by_hh["total"], 1)
        self.assertEqual(by_hh["items"][0]["family_code"], "HS-FAM-001001")

        by_rep = self.client.get("/api/verification/families?status=ALL&search=Asha%20Devi", headers=h_sr).json()
        self.assertEqual(by_rep["total"], 1)

        # Approve family 1001
        app_res = self.client.post("/api/verification/1001/approve", headers=h_sr, json={"notes": "Verified in person"})
        self.assertEqual(app_res.status_code, 200)

        # Overview has real counts
        ov = self.client.get("/api/verification/overview", headers=h_sr).json()
        self.assertEqual(ov["total_shgs"], 1)
        self.assertEqual(ov["total_households"], 1)
        self.assertEqual(ov["verified_count"], 1)

        # Reports & CSV export
        rep = self.client.get("/api/shg/reports", headers=h_sr).json()
        self.assertEqual(rep["summary"]["verified_count"], 1)
        self.assertGreaterEqual(len(rep["member_activity"]), 1)

        csv_res = self.client.get("/api/shg/reports/export", headers=h_sr)
        self.assertEqual(csv_res.status_code, 200)
        self.assertIn("text/csv", csv_res.headers["content-type"])
        self.assertIn("Verified Families,1", csv_res.text)

        # SHG B's report does NOT see SHG A's verified family
        rep_b = self.client.get("/api/shg/reports", headers=h_other).json()
        self.assertEqual(rep_b["summary"]["verified_count"], 0)


if __name__ == "__main__":
    unittest.main()
