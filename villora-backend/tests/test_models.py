"""Unit tests for Villora / Halli Santhe MongoDB schemas, canonical contracts, and invariants."""
from __future__ import annotations

import os
import sys
import unittest
from datetime import datetime, timedelta, timezone

from bson import ObjectId
from pydantic import ValidationError

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from app import auction, ledger
from app.models import (
    AwardDoc,
    BidDoc,
    COLLECTION_VALIDATORS,
    DeliveryDoc,
    FamilyDoc,
    HouseholdDoc,
    LedgerEntryDoc,
    NotificationDoc,
    OrderLineDoc,
    PaymentDoc,
    PaymentStatus,
    PoolDoc,
    ProductDoc,
    SupplierDoc,
    UserDoc,
    UserRole,
    VerificationStatus,
    hash_pickup_otp,
    verify_pickup_otp,
)


class TestIdentityAndFamilies(unittest.TestCase):
    def test_multiple_families_per_physical_household(self):
        hh = HouseholdDoc(
            _id=1,
            household_code="HH-CHN-0001",
            village_id=1,
            village="Chinnapura",
            name="House #14",
            phone="+919845000001",
        )
        f1 = FamilyDoc(
            household_id=hh.id,
            family_code="FAM-CHN-0001-A",
            family_name="Lakshmamma Family",
            primary_contact_user_id=ObjectId(),
            shg_vouching_reference="SHG-CHN-01",
        )
        f2 = FamilyDoc(
            household_id=hh.id,
            family_code="FAM-CHN-0001-B",
            family_name="Ramesh Gowda Family",
            primary_contact_user_id=ObjectId(),
            shg_vouching_reference="SHG-CHN-01",
        )
        self.assertEqual(f1.household_id, f2.household_id)
        self.assertNotEqual(f1.family_code, f2.family_code)
        self.assertEqual(f1.verification_status, VerificationStatus.PENDING.value)
        self.assertIn(f1.primary_contact_user_id, f1.member_user_ids)

    def test_verified_family_requires_verifier(self):
        with self.assertRaises(ValidationError):
            FamilyDoc(
                household_id=1,
                family_code="FAM-CHN-0002-A",
                family_name="Test Family",
                primary_contact_user_id=ObjectId(),
                verification_status=VerificationStatus.VERIFIED,
                verified_by=None,
            )

    def test_user_phone_and_role_validation(self):
        u = UserDoc(
            name="Anitha",
            phone="+919876543210",
            role=UserRole.CAPTAIN,
            preferred_language="kn",
        )
        self.assertEqual(u.role, "CAPTAIN")
        with self.assertRaises(ValidationError):
            UserDoc(name="Bad", phone="abcdefgh", role=UserRole.VILLAGER)


class TestProductsAndPools(unittest.TestCase):
    def test_brand_separation_for_milk(self):
        amul = ProductDoc(
            _id=101,
            catalogue_id="MILK-AMUL-1L",
            name_en="Amul Taaza Milk",
            name_kn="ಅಮುಲ್ ಹಾಲು",
            category="dairy",
            brand="Amul",
            unit="litre",
            shop_price=54.0,
        )
        nandini = ProductDoc(
            _id=102,
            catalogue_id="MILK-NANDINI-1L",
            name_en="Nandini Toned Milk",
            name_kn="ನಂದಿನಿ ಹಾಲು",
            category="dairy",
            brand="Nandini",
            unit="litre",
            shop_price=44.0,
        )
        self.assertNotEqual(amul.id, nandini.id)
        self.assertNotEqual(amul.brand, nandini.brand)
        self.assertEqual(nandini.translations.kn, "ನಂದಿನಿ ಹಾಲು")

    def test_pool_window_validation(self):
        now = datetime.now(timezone.utc)
        p = PoolDoc(
            _id=1,
            product_id=102,
            brand="Nandini",
            cluster_id=1,
            village_id=1,
            village="Chinnapura",
            state="OPEN",
            opens_at=now,
            closes_at=now + timedelta(hours=24),
            shop_price=44.0,
        )
        self.assertEqual(p.state, "OPEN")
        with self.assertRaises(ValidationError):
            PoolDoc(
                _id=2,
                product_id=102,
                village="Chinnapura",
                opens_at=now,
                closes_at=now - timedelta(hours=1),
                shop_price=44.0,
            )


class TestContractsAndPayments(unittest.TestCase):
    def test_order_line_contract_and_hold_validation(self):
        oid = ObjectId()
        order = OrderLineDoc(
            _id=oid,
            pool_id=1,
            household_id=7,
            family_id=ObjectId(),
            qty=3,
            limit_price=150.0,
            hold=450.0,
        )
        contract = order.to_contract()
        self.assertEqual(
            contract.model_dump(),
            {
                "id": str(oid),
                "pool_id": 1,
                "household_id": 7,
                "qty": 3.0,
                "limit_price": 150.0,
                "hold_amount": 450.0,
                "status": "held",
            },
        )
        with self.assertRaises(ValidationError):
            OrderLineDoc(pool_id=1, household_id=7, qty=2, limit_price=100.0, hold=200.0, charged=250.0)

    def test_payment_invariants_and_contract(self):
        pid = ObjectId()
        oid = ObjectId()
        pay = PaymentDoc(
            _id=pid,
            order_line_id=oid,
            hold_amount=300.0,
            charged_amount=247.56,
            refunded_amount=52.44,
            status=PaymentStatus.CHARGED,
        )
        self.assertEqual(
            pay.to_contract().model_dump(),
            {
                "id": str(pid),
                "order_line_id": str(oid),
                "hold_amount": 300.0,
                "charged_amount": 247.56,
                "refunded_amount": 52.44,
                "status": "charged",
            },
        )
        # Cannot refund negative or exceed hold
        with self.assertRaises(ValidationError):
            PaymentDoc(order_line_id=oid, hold_amount=300.0, refunded_amount=-10.0)
        with self.assertRaises(ValidationError):
            PaymentDoc(order_line_id=oid, hold_amount=300.0, charged_amount=250.0, refunded_amount=60.0)

    def test_award_contract(self):
        aid = ObjectId()
        bid_id = ObjectId()
        aw = AwardDoc(
            _id=aid,
            pool_id=1,
            bid_id=bid_id,
            supplier_id=2,
            final_qty=256.0,
            unit_price=123.0,
            delivery_fee=200.0,
            effective_unit_price=123.78,
        )
        self.assertEqual(
            aw.to_contract().model_dump(),
            {
                "id": str(aid),
                "pool_id": 1,
                "bid_id": str(bid_id),
                "final_qty": 256.0,
                "unit_price": 123.0,
                "delivery_fee": 200.0,
                "effective_unit_price": 123.78,
            },
        )


class TestDeliveryAuctionAndLedger(unittest.TestCase):
    def test_delivery_otp_hashing_never_stores_plaintext(self):
        otp = "654321"
        hashed = hash_pickup_otp(otp)
        self.assertNotIn(otp, hashed)
        self.assertTrue(verify_pickup_otp(otp, hashed))
        self.assertFalse(verify_pickup_otp("000000", hashed))
        d = DeliveryDoc(pool_id=1, supplier_id=2, order_line_id=ObjectId(), pickup_otp_hash=hashed)
        self.assertEqual(d.pickup_otp_hash, hashed)

    def test_commit_reveal_and_award_rules(self):
        bid_payload = {"tiers": [{"from_qty": 0, "to_qty": 299, "price": 123}, {"from_qty": 300, "to_qty": None, "price": 120}], "delivery_fee": 200}
        h = auction.commit_hash(bid_payload, "secret-nonce")
        bid = BidDoc(pool_id=1, supplier_id=2, commit_hash=h, committed_at=100, reveal=bid_payload, valid=True)
        self.assertEqual(bid.status, "REVEALED")
        self.assertEqual(bid.delivery_fee, 200.0)

        orders = [{"id": i, "qty": 2, "limit": 150} for i in range(1, 129)]
        bids = [
            {"supplier_id": 1, "supplier": "Ravi Co", "rating": 4.2, "revealed_ok": True, "committed_at": 1, "delivery_fee": 300, "tiers": [{"from_qty": 0, "to_qty": None, "price": 125}]},
            {"supplier_id": 2, "supplier": "Tumkur Mill", "rating": 4.0, "revealed_ok": True, "committed_at": 2, "delivery_fee": 200, "tiers": [{"from_qty": 0, "to_qty": None, "price": 123}]},
            {"supplier_id": 3, "supplier": "OnlineCo", "rating": 3.8, "revealed_ok": True, "committed_at": 3, "delivery_fee": 0, "tiers": [{"from_qty": 0, "to_qty": None, "price": 126}]},
            # Below 3.5 rating floor -> ignored even though cheaper
            {"supplier_id": 5, "supplier": "NewCo", "rating": 3.0, "revealed_ok": True, "committed_at": 4, "delivery_fee": 0, "tiers": [{"from_qty": 0, "to_qty": None, "price": 100}]},
        ]
        res = auction.award(orders, bids, shop_price=150)
        self.assertIsNotNone(res)
        self.assertEqual(res["supplier"], "Tumkur Mill")

    def test_ledger_hash_chain_and_tamper_detection(self):
        class _FakeCursor(list):
            def sort(self, key, direction=1):
                return _FakeCursor(sorted(self, key=lambda x: x[key], reverse=(direction == -1)))

        class _FakeLedgerCollection:
            def __init__(self):
                self.rows = []

            def find_one(self, sort=None, projection=None):
                if not self.rows:
                    return None
                return sorted(self.rows, key=lambda x: x["seq"], reverse=True)[0]

            def insert_one(self, doc):
                self.rows.append(dict(doc))

            def find(self, *args, **kwargs):
                return _FakeCursor(self.rows)

        class _FakeDB:
            def __init__(self):
                self.ledger = _FakeLedgerCollection()

        fake_db = _FakeDB()
        e1 = ledger.append(fake_db, "order_held", {"pool": 1, "qty": 2})
        e2 = ledger.append(fake_db, "award", {"pool": 1, "supplier": 2})
        LedgerEntryDoc(**e1)
        LedgerEntryDoc(**e2)
        self.assertEqual(ledger.verify(fake_db), {"ok": True, "broken_at": None})

        # Tamper with entry 2 payload -> verify must detect broken_at == 2
        fake_db.ledger.rows[1]["payload"] = {"tampered": True}
        self.assertEqual(ledger.verify(fake_db), {"ok": False, "broken_at": 2})

    def test_validators_and_notification_ttl_model(self):
        self.assertIn("families", COLLECTION_VALIDATORS)
        self.assertIn("payments", COLLECTION_VALIDATORS)
        self.assertIn("deliveries", COLLECTION_VALIDATORS)
        n = NotificationDoc(
            user_id=1,
            title="Pool Awarded",
            message="Tumkur Mill won pool #1",
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        )
        self.assertFalse(n.is_read)


if __name__ == "__main__":
    unittest.main()
