"""Idempotent seed: fixed integer _ids + upserts, so running it any number of times leaves exactly
150 households, the products, 5 suppliers and pool 1. Orders, bids and ledger are never touched.

    python scripts/seed.py
"""
import random
from pymongo import UpdateOne

VILLAGES = [  # (village, shg prefix, households)
    ("Chinnapura", "CHN", 130),   # pool 1's village; golden_path.py uses households 1-128
    ("Hosahalli", "HSH", 12),
    ("Kodigehalli", "KDG", 8),
]
FIRST_F = ["Lakshmamma", "Gowramma", "Saroja", "Shanthamma", "Nagaratna", "Manjula", "Sumitra", "Kamala",
           "Parvathi", "Yashodha", "Roopa", "Savitha", "Bhagya", "Jayamma", "Chandrakala", "Rathnamma",
           "Shobha", "Pushpa", "Mangala", "Akkamma", "Sunanda", "Kavitha", "Geetha", "Hemavathi"]
FIRST_M = ["Ramesh", "Manjunath", "Shivanna", "Basavaraj", "Nagaraj", "Krishnappa", "Venkatesh", "Mahadevappa",
           "Siddappa", "Thimmaiah", "Ravi", "Prakash", "Chandrashekar", "Puttaswamy", "Lingaraju", "Mallesh",
           "Suresh", "Honnappa", "Kempaiah", "Rangaswamy", "Devaraj", "Anand", "Halappa", "Srinivas"]
SURNAMES = ["Gowda", "Hegde", "Naik", "Patil", "Shetty", "Reddy", "Kumar", "Swamy", "Murthy", "Rao",
            "Achar", "Bhovi", "Nayaka", "Setty", "Poojary", "Kulkarni"]

PRODUCTS = [
    {"_id": 1, "name_en": "Cooking oil (sunflower)", "name_kn": "ಅಡುಗೆ ಎಣ್ಣೆ (ಸೂರ್ಯಕಾಂತಿ)", "unit": "litre", "shop_price": 150},
    {"_id": 2, "name_en": "Sona Masoori rice", "name_kn": "ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ", "unit": "kg", "shop_price": 62},
    {"_id": 3, "name_en": "Toor dal", "name_kn": "ತೊಗರಿ ಬೇಳೆ", "unit": "kg", "shop_price": 160},
    {"_id": 4, "name_en": "Ragi", "name_kn": "ರಾಗಿ", "unit": "kg", "shop_price": 48},
    {"_id": 5, "name_en": "Sugar", "name_kn": "ಸಕ್ಕರೆ", "unit": "kg", "shop_price": 46},
    {"_id": 6, "name_en": "Jaggery", "name_kn": "ಬೆಲ್ಲ", "unit": "kg", "shop_price": 70},
    {"_id": 7, "name_en": "Iodised salt", "name_kn": "ಅಯೋಡಿನ್ ಉಪ್ಪು", "unit": "kg", "shop_price": 28},
    {"_id": 8, "name_en": "Urea fertiliser (45 kg)", "name_kn": "ಯೂರಿಯಾ ಗೊಬ್ಬರ (45 ಕೆಜಿ)", "unit": "bag", "shop_price": 267},
    {"_id": 9, "name_en": "DAP fertiliser (50 kg)", "name_kn": "ಡಿಎಪಿ ಗೊಬ್ಬರ (50 ಕೆಜಿ)", "unit": "bag", "shop_price": 1350},
    {"_id": 10, "name_en": "Cattle feed (50 kg)", "name_kn": "ಪಶು ಆಹಾರ (50 ಕೆಜಿ)", "unit": "bag", "shop_price": 1450},
]

# Names and ratings must stay as-is: golden_path.py expects Tumkur Mill to win and NewCo to fall below the 3.5 floor.
SUPPLIERS = [
    {"_id": 1, "name": "Ravi Co", "rating": 4.2},
    {"_id": 2, "name": "Tumkur Mill", "rating": 4.0},
    {"_id": 3, "name": "OnlineCo", "rating": 3.8},
    {"_id": 4, "name": "Rigged Traders", "rating": 4.5},
    {"_id": 5, "name": "NewCo", "rating": 3.0},
]

POOL = {"_id": 1, "village": "Chinnapura", "product_id": 1, "shop_price": 150,
        "tiers": [{"from_qty": 0, "to_qty": 49, "price": 146}, {"from_qty": 50, "to_qty": 149, "price": 131},
                  {"from_qty": 150, "to_qty": 299, "price": 125}, {"from_qty": 300, "to_qty": None, "price": 121}]}


def households():
    rng = random.Random(42)                    # deterministic: same 150 families every run
    out, phones, hid = [], set(), 1
    for village, code, n in VILLAGES:
        for i in range(n):
            first = rng.choice(FIRST_F if rng.random() < 0.6 else FIRST_M)   # most SHG members are women
            phone = None
            while phone is None or phone in phones:
                phone = f"+91{rng.choice('6789')}{rng.randrange(10**8, 10**9)}"
            phones.add(phone)
            out.append({"_id": hid, "village": village, "name": f"{first} {rng.choice(SURNAMES)}",
                        "phone": phone, "shg_code": f"SHG-{code}-{i // 12 + 1:02d}", "status": "active"})
            hid += 1
    return out


def _upsert(doc):
    return UpdateOne({"_id": doc["_id"]}, {"$set": {k: v for k, v in doc.items() if k != "_id"}}, upsert=True)


def seed(d):
    d.households.bulk_write([_upsert(h) for h in households()])
    d.products.bulk_write([_upsert(p) for p in PRODUCTS])
    d.suppliers.bulk_write([_upsert(s) for s in SUPPLIERS])
    # $setOnInsert for state: re-seeding never reopens a pool that is already bidding or awarded.
    d.pools.update_one({"_id": POOL["_id"]}, {"$set": {k: v for k, v in POOL.items() if k != "_id"},
                                              "$setOnInsert": {"state": "open"}}, upsert=True)
    return {c: d[c].count_documents({}) for c in ("households", "products", "suppliers", "pools", "orders")}


if __name__ == "__main__":
    from . import db
    db.init()
    print(seed(db.database()))
