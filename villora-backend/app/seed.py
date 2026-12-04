"""Idempotent seed: fixed integer _ids + upserts, so running it any number of times leaves
consistent households, catalog products, suppliers, farmer produce, and pools for every
active catalog item. Orders, bids and ledger are never touched.

    python scripts/seed.py
"""
from datetime import datetime, timedelta, timezone
import json
import random
from pathlib import Path
from pymongo import UpdateOne

CLUSTERS = [
    {"_id": 1, "name": "Kolar Rural Cluster", "cluster_code": "KLR-01", "district": "Kolar", "state": "Karnataka", "is_active": True},
    {"_id": 2, "name": "Mulbagal Rural Cluster", "cluster_code": "MLB-01", "district": "Kolar", "state": "Karnataka", "is_active": True},
]

VILLAGES = [  # (village, shg prefix, households)
    ("Chinnapura", "CHN", 130),   # pool 1's village; golden_path.py uses households 1-128
    ("Hosahalli", "HSH", 12),
    ("Kodigehalli", "KDG", 8),
]

BASE_VILLAGE_DOCS = [
    {"_id": 1, "name": "Chinnapura", "name_kn": "ಚಿನ್ನಾಪುರ", "taluk": "Kolar", "pincode": "563101", "village_code": "CHN", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True},
    {"_id": 2, "name": "Hosahalli", "name_kn": "ಹೊಸಹಳ್ಳಿ", "taluk": "Mulbagal", "pincode": "563131", "village_code": "HSH", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True},
    {"_id": 3, "name": "Kodigehalli", "taluk": "Kolar", "village_code": "KDG", "district": "Kolar", "state": "Karnataka", "cluster_id": 1, "is_active": True},
]

_BASE_REPLACED_LGD_CODES = {"621885", "623160"}


def _load_kolar_villages() -> list[dict]:
    data_file = Path(__file__).resolve().parent / "data" / "kolar_villages.json"
    docs = list(BASE_VILLAGE_DOCS)
    if not data_file.exists():
        return docs
    with data_file.open(encoding="utf-8") as f:
        rows = json.load(f)
    next_id = len(BASE_VILLAGE_DOCS) + 1
    for row in rows:
        if row.get("village_code") in _BASE_REPLACED_LGD_CODES:
            continue
        docs.append({
            "_id": next_id,
            "name": row["name"],
            "village_code": row["village_code"],
            "district": row.get("district", "Kolar"),
            "state": row.get("state", "Karnataka"),
            "taluk": row.get("taluk"),
            "name_kn": row.get("name_kn"),
            "pincode": row.get("pincode"),
            "cluster_id": 1,
            "is_active": True,
        })
        next_id += 1
    return docs


VILLAGE_DOCS = _load_kolar_villages()
FIRST_F = ["Lakshmamma", "Gowramma", "Saroja", "Shanthamma", "Nagaratna", "Manjula", "Sumitra", "Kamala",
           "Parvathi", "Yashodha", "Roopa", "Savitha", "Bhagya", "Jayamma", "Chandrakala", "Rathnamma",
           "Shobha", "Pushpa", "Mangala", "Akkamma", "Sunanda", "Kavitha", "Geetha", "Hemavathi"]
FIRST_M = ["Ramesh", "Manjunath", "Shivanna", "Basavaraj", "Nagaraj", "Krishnappa", "Venkatesh", "Mahadevappa",
           "Siddappa", "Thimmaiah", "Ravi", "Prakash", "Chandrashekar", "Puttaswamy", "Lingaraju", "Mallesh",
           "Suresh", "Honnappa", "Kempaiah", "Rangaswamy", "Devaraj", "Anand", "Halappa", "Srinivas"]
SURNAMES = ["Gowda", "Hegde", "Naik", "Patil", "Shetty", "Reddy", "Kumar", "Swamy", "Murthy", "Rao",
            "Achar", "Bhovi", "Nayaka", "Setty", "Poojary", "Kulkarni"]

PRODUCTS = [
    {"_id": 1, "catalogue_id": "cooking-oil-sunpure", "product_group": "cooking-oil", "group_name_en": "Cooking oil (sunflower)", "group_name_kn": "ಅಡುಗೆ ಎಣ್ಣೆ (ಸೂರ್ಯಕಾಂತಿ)", "name_en": "Cooking oil (sunflower)", "name_kn": "ಅಡುಗೆ ಎಣ್ಣೆ (ಸೂರ್ಯಕಾಂತಿ)", "category": "Cooking oil", "brand": "Sunpure", "unit": "litre", "shop_price": 150, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 2, "catalogue_id": "rice-kaveri", "product_group": "sona-masoori-rice", "group_name_en": "Sona Masoori rice", "group_name_kn": "ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ", "name_en": "Sona Masoori rice", "name_kn": "ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ", "category": "Rice and grains", "brand": "Kaveri", "unit": "kg", "shop_price": 62, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 3, "catalogue_id": "toor-dal-farm", "product_group": "toor-dal", "group_name_en": "Toor dal", "group_name_kn": "ತೊಗರಿ ಬೇಳೆ", "name_en": "Toor dal", "name_kn": "ತೊಗರಿ ಬೇಳೆ", "category": "Pulses", "brand": "Farm Fresh", "unit": "kg", "shop_price": 160, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 4, "catalogue_id": "ragi-kolar", "product_group": "ragi", "group_name_en": "Ragi", "group_name_kn": "ರಾಗಿ", "name_en": "Ragi", "name_kn": "ರಾಗಿ", "category": "Rice and grains", "brand": "Kolar Local", "unit": "kg", "shop_price": 48, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 5, "catalogue_id": "sugar-madhur", "product_group": "sugar", "group_name_en": "Sugar", "group_name_kn": "ಸಕ್ಕರೆ", "name_en": "Sugar", "name_kn": "ಸಕ್ಕರೆ", "category": "Daily essentials", "brand": "Madhur", "unit": "kg", "shop_price": 46, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 6, "catalogue_id": "jaggery-mandya", "product_group": "jaggery", "group_name_en": "Jaggery", "group_name_kn": "ಬೆಲ್ಲ", "name_en": "Jaggery", "name_kn": "ಬೆಲ್ಲ", "category": "Daily essentials", "brand": "Mandya Organic", "unit": "kg", "shop_price": 70, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 7, "catalogue_id": "salt-tata", "product_group": "iodised-salt", "group_name_en": "Iodised salt", "group_name_kn": "ಅಯೋಡಿನ್ ಉಪ್ಪು", "name_en": "Iodised salt", "name_kn": "ಅಯೋಡಿನ್ ಉಪ್ಪು", "category": "Daily essentials", "brand": "Tata Salt", "unit": "kg", "shop_price": 28, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 8, "catalogue_id": "urea-iffco", "product_group": "urea-fertiliser", "group_name_en": "Urea fertiliser (45 kg)", "group_name_kn": "ಯೂರಿಯಾ ಗೊಬ್ಬರ (45 ಕೆಜಿ)", "name_en": "Urea fertiliser (45 kg)", "name_kn": "ಯೂರಿಯಾ ಗೊಬ್ಬರ (45 ಕೆಜಿ)", "category": "Other available village products", "brand": "IFFCO", "unit": "bag", "shop_price": 267, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 9, "catalogue_id": "dap-iffco", "product_group": "dap-fertiliser", "group_name_en": "DAP fertiliser (50 kg)", "group_name_kn": "ಡಿಎಪಿ ಗೊಬ್ಬರ (50 ಕೆಜಿ)", "name_en": "DAP fertiliser (50 kg)", "name_kn": "ಡಿಎಪಿ ಗೊಬ್ಬರ (50 ಕೆಜಿ)", "category": "Other available village products", "brand": "IFFCO", "unit": "bag", "shop_price": 1350, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 10, "catalogue_id": "cattle-feed-nandini", "product_group": "cattle-feed", "group_name_en": "Cattle feed (50 kg)", "group_name_kn": "ಪಶು ಆಹಾರ (50 ಕೆಜಿ)", "name_en": "Cattle feed (50 kg)", "name_kn": "ಪಶು ಆಹಾರ (50 ಕೆಜಿ)", "category": "Other available village products", "brand": "Nandini Gold", "unit": "bag", "shop_price": 1450, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 11, "catalogue_id": "milk-amul", "product_group": "milk", "group_name_en": "Milk", "group_name_kn": "ಹಾಲು", "name_en": "Milk", "name_kn": "ಹಾಲು", "category": "Milk and dairy", "brand": "Amul", "unit": "litre", "shop_price": 56, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 12, "catalogue_id": "milk-nandini", "product_group": "milk", "group_name_en": "Milk", "group_name_kn": "ಹಾಲು", "name_en": "Milk", "name_kn": "ಹಾಲು", "category": "Milk and dairy", "brand": "Nandini", "unit": "litre", "shop_price": 48, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 13, "catalogue_id": "cooking-oil-freedom", "product_group": "cooking-oil", "group_name_en": "Cooking oil (sunflower)", "group_name_kn": "ಅಡುಗೆ ಎಣ್ಣೆ (ಸೂರ್ಯಕಾಂತಿ)", "name_en": "Cooking oil (sunflower)", "name_kn": "ಅಡುಗೆ ಎಣ್ಣೆ (ಸೂರ್ಯಕಾಂತಿ)", "category": "Cooking oil", "brand": "Freedom", "unit": "litre", "shop_price": 158, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 14, "catalogue_id": "rice-royal", "product_group": "sona-masoori-rice", "group_name_en": "Sona Masoori rice", "group_name_kn": "ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ", "name_en": "Sona Masoori rice", "name_kn": "ಸೋನಾ ಮಸೂರಿ ಅಕ್ಕಿ", "category": "Rice and grains", "brand": "Royal Harvest", "unit": "kg", "shop_price": 68, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 15, "catalogue_id": "tomatoes-kolar", "product_group": "tomatoes", "group_name_en": "Fresh Tomatoes", "group_name_kn": "ತಾಜಾ ಟೊಮ್ಯಾಟೊ", "name_en": "Fresh Tomatoes", "name_kn": "ತಾಜಾ ಟೊಮ್ಯಾಟೊ", "category": "Vegetables", "brand": "Kolar Farm Fresh", "unit": "kg", "shop_price": 40, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 16, "catalogue_id": "soap-mysore", "product_group": "bathing-soap", "group_name_en": "Bathing Soap (Pack of 4)", "group_name_kn": "ಸ್ನಾನದ ಸಾಬೂನು (4 ಪ್ಯಾಕ್)", "name_en": "Bathing Soap (Pack of 4)", "name_kn": "ಸ್ನಾನದ ಸಾಬೂನು (4 ಪ್ಯಾಕ್)", "category": "Daily essentials", "brand": "Mysore Sandal", "unit": "pack", "shop_price": 140, "is_active": True, "available_clusters": [1, 2]},
    # Extended catalog items (IDs 21+ to avoid colliding with user-created products 17-20)
    {"_id": 21, "catalogue_id": "moong-dal-farm", "product_group": "moong-dal", "group_name_en": "Moong dal", "group_name_kn": "ಹೆಸರು ಬೇಳೆ", "name_en": "Moong dal", "name_kn": "ಹೆಸರು ಬೇಳೆ", "category": "Pulses", "brand": "Farm Fresh", "unit": "kg", "shop_price": 135, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 22, "catalogue_id": "chana-dal-kaveri", "product_group": "chana-dal", "group_name_en": "Chana dal", "group_name_kn": "ಕಡಲೆ ಬೇಳೆ", "name_en": "Chana dal", "name_kn": "ಕಡಲೆ ಬೇಳೆ", "category": "Pulses", "brand": "Kaveri", "unit": "kg", "shop_price": 98, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 23, "catalogue_id": "wheat-flour-aashirvaad", "product_group": "wheat-flour", "group_name_en": "Whole wheat atta", "group_name_kn": "ಗೋಧಿ ಹಿಟ್ಟು", "name_en": "Whole wheat atta", "name_kn": "ಗೋಧಿ ಹಿಟ್ಟು", "category": "Rice and grains", "brand": "Aashirvaad", "unit": "kg", "shop_price": 54, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 24, "catalogue_id": "groundnut-oil-sunpure", "product_group": "groundnut-oil", "group_name_en": "Groundnut cooking oil", "group_name_kn": "ಕಡಲೆಕಾಯಿ ಎಣ್ಣೆ", "name_en": "Groundnut cooking oil", "name_kn": "ಕಡಲೆಕಾಯಿ ಎಣ್ಣೆ", "category": "Cooking oil", "brand": "Sunpure", "unit": "litre", "shop_price": 185, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 25, "catalogue_id": "tea-powder-redlabel", "product_group": "tea-powder", "group_name_en": "Tea powder (500g)", "group_name_kn": "ಚಹಾ ಪುಡಿ (500g)", "name_en": "Tea powder (500g)", "name_kn": "ಚಹಾ ಪುಡಿ (500g)", "category": "Daily essentials", "brand": "Red Label", "unit": "pack", "shop_price": 145, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 26, "catalogue_id": "detergent-surf", "product_group": "detergent-powder", "group_name_en": "Washing detergent", "group_name_kn": "ಬಟ್ಟೆ ಸಾಬೂನು ಪುಡಿ", "name_en": "Washing detergent", "name_kn": "ಬಟ್ಟೆ ಸಾಬೂನು ಪುಡಿ", "category": "Daily essentials", "brand": "Surf Excel", "unit": "kg", "shop_price": 130, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 27, "catalogue_id": "curd-nandini", "product_group": "curd", "group_name_en": "Fresh curd", "group_name_kn": "ಮೊಸರು", "name_en": "Fresh curd", "name_kn": "ಮೊಸರು", "category": "Milk and dairy", "brand": "Nandini", "unit": "litre", "shop_price": 52, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 28, "catalogue_id": "onions-kolar", "product_group": "onions", "group_name_en": "Fresh Onions", "group_name_kn": "ಈರುಳ್ಳಿ", "name_en": "Fresh Onions", "name_kn": "ಈರುಳ್ಳಿ", "category": "Vegetables", "brand": "Kolar Farm Fresh", "unit": "kg", "shop_price": 38, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 29, "catalogue_id": "potatoes-hassan", "product_group": "potatoes", "group_name_en": "Fresh Potatoes", "group_name_kn": "ಆಲೂಗಡ್ಡೆ", "name_en": "Fresh Potatoes", "name_kn": "ಆಲೂಗಡ್ಡೆ", "category": "Vegetables", "brand": "Hassan Fresh", "unit": "kg", "shop_price": 36, "is_active": True, "available_clusters": [1, 2]},
    {"_id": 30, "catalogue_id": "npk-fertiliser-iffco", "product_group": "npk-fertiliser", "group_name_en": "NPK 19:19:19 fertiliser (50 kg)", "group_name_kn": "ಎನ್‌ಪಿಕೆ ಗೊಬ್ಬರ (50 ಕೆಜಿ)", "name_en": "NPK 19:19:19 fertiliser (50 kg)", "name_kn": "ಎನ್‌ಪಿಕೆ ಗೊಬ್ಬರ (50 ಕೆಜಿ)", "category": "Other available village products", "brand": "IFFCO", "unit": "bag", "shop_price": 1280, "is_active": True, "available_clusters": [1, 2]},
]

# Names and ratings must stay as-is: golden_path.py expects Tumkur Mill to win and NewCo to fall below the 3.5 floor.
SUPPLIERS = [
    {"_id": 1, "user_id": 5, "name": "Ravi Co", "business_name": "Ravi Co", "owner_name": "Ravi Kumar", "mobile_number": "+919000000006", "village_or_town": "Kolar", "district": "Kolar", "business_category": "Groceries & Dairy", "serviceable_clusters": [1, 2], "available_delivery_locations": ["Chinnapura", "Hosahalli", "Kodigehalli"], "rating": 4.2, "reliability_score": 96.0, "verification_status": "VERIFIED", "is_verified": True, "is_active": True},
    {"_id": 2, "user_id": 4, "name": "Tumkur Mill", "business_name": "Tumkur Mill", "owner_name": "Basavaraj", "mobile_number": "+919000000005", "village_or_town": "Tumkur", "district": "Tumkur", "business_category": "Cooking Oil & Grains", "serviceable_clusters": [1, 2], "available_delivery_locations": ["Chinnapura", "Hosahalli", "Kodigehalli"], "rating": 4.0, "reliability_score": 98.0, "verification_status": "VERIFIED", "is_verified": True, "is_active": True},
    {"_id": 3, "name": "OnlineCo", "business_name": "OnlineCo", "serviceable_clusters": [1, 2], "rating": 3.8, "reliability_score": 88.0, "verification_status": "VERIFIED", "is_verified": True, "is_active": True},
    {"_id": 4, "name": "Rigged Traders", "business_name": "Rigged Traders", "serviceable_clusters": [1], "rating": 4.5, "reliability_score": 80.0, "verification_status": "SUSPENDED", "is_verified": False, "is_active": False},
    {"_id": 5, "name": "NewCo", "business_name": "NewCo", "serviceable_clusters": [1], "rating": 3.0, "reliability_score": 70.0, "verification_status": "PENDING", "is_verified": False, "is_active": True},
    {"_id": 101, "user_id": 101, "name": "Kolar Organic Farms", "business_name": "Kolar Organic Farms", "owner_name": "Manjunath Gowda", "mobile_number": "+919000000101", "village_or_town": "Chinnapura", "district": "Kolar", "business_category": "Agriculture & Farm Produce", "products_supplied": ["Vegetables", "Grains and Cereals", "Oilseeds", "Dairy and Farm Produce"], "serviceable_clusters": [1, 2], "available_delivery_locations": ["Chinnapura", "Hosahalli", "Kodigehalli"], "rating": 4.8, "reliability_score": 98.0, "verification_status": "VERIFIED", "is_verified": True, "is_active": True, "is_categorised": True, "supplier_category": "FARMER"},
    {"_id": 102, "user_id": 102, "name": "Mulbagal Green Harvest", "business_name": "Mulbagal Green Harvest", "owner_name": "Lakshmi Devi", "mobile_number": "+919000000102", "village_or_town": "Hosahalli", "district": "Kolar", "business_category": "Horticulture & Pulses", "products_supplied": ["Fruits", "Pulses and Legumes", "Spices"], "serviceable_clusters": [1, 2], "available_delivery_locations": ["Chinnapura", "Hosahalli", "Kodigehalli"], "rating": 4.7, "reliability_score": 97.0, "verification_status": "VERIFIED", "is_verified": True, "is_active": True, "is_categorised": True, "supplier_category": "FARMER"},
]

SUPPLIER_PRODUCTS = [
    {
        "_id": 1, "supplier_id": 2, "user_id": 4, "product_id": 1,
        "name": "Cooking oil (sunflower)", "category": "Cooking oil", "brand": "Sunpure", "unit": "litre",
        "description": "Cold-pressed sunflower cooking oil in bulk 1L pouches.",
        "available_stock": 1200.0, "reserved_stock": 0.0, "min_order_qty": 10.0, "max_supply_qty": 5000.0,
        "delivery_available": True, "delivery_fee": 200.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [
            {"min_qty": 1, "max_qty": 49, "price_per_unit": 145.0},
            {"min_qty": 50, "max_qty": 149, "price_per_unit": 129.0},
            {"min_qty": 150, "max_qty": 299, "price_per_unit": 123.0},
            {"min_qty": 300, "max_qty": None, "price_per_unit": 120.0},
        ],
        "is_active": True, "out_of_stock": False,
    },
    {
        "_id": 2, "supplier_id": 1, "user_id": 5, "product_id": 1,
        "name": "Cooking oil (sunflower)", "category": "Cooking oil", "brand": "Sunpure", "unit": "litre",
        "description": "Sunpure refined sunflower oil wholesale supply.",
        "available_stock": 800.0, "reserved_stock": 0.0, "min_order_qty": 10.0, "max_supply_qty": 3000.0,
        "delivery_available": True, "delivery_fee": 300.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [
            {"min_qty": 1, "max_qty": 49, "price_per_unit": 146.0},
            {"min_qty": 50, "max_qty": 149, "price_per_unit": 131.0},
            {"min_qty": 150, "max_qty": 299, "price_per_unit": 125.0},
            {"min_qty": 300, "max_qty": None, "price_per_unit": 121.0},
        ],
        "is_active": True, "out_of_stock": False,
    },
    {
        "_id": 3, "supplier_id": 1, "user_id": 5, "product_id": 11,
        "name": "Milk", "category": "Milk and dairy", "brand": "Amul", "unit": "litre",
        "description": "Fresh chilled Amul Taaza milk.",
        "available_stock": 500.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 2000.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli"],
        "pricing_tiers": [
            {"min_qty": 1, "max_qty": 49, "price_per_unit": 54.0},
            {"min_qty": 50, "max_qty": 99, "price_per_unit": 50.0},
            {"min_qty": 100, "max_qty": None, "price_per_unit": 47.0},
        ],
        "is_active": True, "out_of_stock": False,
    },
    {
        "_id": 4, "supplier_id": 2, "user_id": 4, "product_id": 2,
        "name": "Sona Masoori rice", "category": "Rice and grains", "brand": "Kaveri", "unit": "kg",
        "description": "Aged Kaveri Sona Masoori rice.",
        "available_stock": 2500.0, "reserved_stock": 0.0, "min_order_qty": 25.0, "max_supply_qty": 10000.0,
        "delivery_available": True, "delivery_fee": 150.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [
            {"min_qty": 25, "max_qty": 99, "price_per_unit": 58.0},
            {"min_qty": 100, "max_qty": 499, "price_per_unit": 54.0},
            {"min_qty": 500, "max_qty": None, "price_per_unit": 51.0},
        ],
        "is_active": True, "out_of_stock": False,
    },
]

FARMER_PRODUCE_ITEMS = [
    {
        "_id": 101, "supplier_id": 101, "user_id": 101, "product_id": None,
        "name": "Farm Fresh Nati Tomatoes", "name_kn": "ನಾಟಿ ಟೊಮ್ಯಾಟೊ",
        "category": "Vegetables", "brand": "Farm Direct", "unit": "kg",
        "description": "Naturally ripened country tomatoes harvested fresh from Chinnapura fields.",
        "available_stock": 400.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 2000.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 32.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 32.0,
        "harvest_date": "2026-12-03", "availability_status": "AVAILABLE", "farm_location": "Chinnapura",
    },
    {
        "_id": 102, "supplier_id": 101, "user_id": 101, "product_id": None,
        "name": "Organic Red Onions", "name_kn": "ಸಾವಯವ ಕೆಂಪು ಈರುಳ್ಳಿ",
        "category": "Vegetables", "brand": "Farm Direct", "unit": "kg",
        "description": "Cured red onions grown without synthetic pesticides.",
        "available_stock": 600.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 3000.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 34.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 34.0,
        "harvest_date": "2026-12-01", "availability_status": "AVAILABLE", "farm_location": "Chinnapura",
    },
    {
        "_id": 103, "supplier_id": 101, "user_id": 101, "product_id": None,
        "name": "Fresh Green Beans", "name_kn": "ತಾಜಾ ಹಸಿರು ಬೀನ್ಸ್",
        "category": "Vegetables", "brand": "Farm Direct", "unit": "kg",
        "description": "Crisp morning-picked French beans.",
        "available_stock": 250.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 1000.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 48.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 48.0,
        "harvest_date": "2026-12-04", "availability_status": "AVAILABLE", "farm_location": "Chinnapura",
    },
    {
        "_id": 104, "supplier_id": 102, "user_id": 102, "product_id": None,
        "name": "Kolar Alphonso Mangoes", "name_kn": "ಕೋಲಾರ ಆಲ್ಫೋನ್ಸೋ ಮಾವು",
        "category": "Fruits", "brand": "Farm Direct", "unit": "dozen",
        "description": "Naturally ripened orchard mangoes from Mulbagal belt.",
        "available_stock": 120.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 500.0,
        "delivery_available": True, "delivery_fee": 15.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 320.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 320.0,
        "harvest_date": "2026-12-02", "availability_status": "AVAILABLE", "farm_location": "Hosahalli",
    },
    {
        "_id": 105, "supplier_id": 102, "user_id": 102, "product_id": None,
        "name": "Yelakki Bananas", "name_kn": "ಏಲಕ್ಕಿ ಬಾಳೆಹಣ್ಣು",
        "category": "Fruits", "brand": "Farm Direct", "unit": "bunch",
        "description": "Sweet small Yelakki banana bunches harvested fresh.",
        "available_stock": 200.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 1000.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 65.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 65.0,
        "harvest_date": "2026-12-03", "availability_status": "AVAILABLE", "farm_location": "Hosahalli",
    },
    {
        "_id": 106, "supplier_id": 101, "user_id": 101, "product_id": None,
        "name": "Organic Finger Millet (Ragi)", "name_kn": "ಸಾವಯವ ರಾಗಿ",
        "category": "Grains and Cereals", "brand": "Farm Direct", "unit": "kg",
        "description": "Sun-dried and cleaned rainfed Kolar ragi grain.",
        "available_stock": 1000.0, "reserved_stock": 0.0, "min_order_qty": 5.0, "max_supply_qty": 5000.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 44.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 44.0,
        "harvest_date": "2026-11-25", "availability_status": "AVAILABLE", "farm_location": "Chinnapura",
    },
    {
        "_id": 107, "supplier_id": 102, "user_id": 102, "product_id": None,
        "name": "Farm Toor Dal (Unpolished)", "name_kn": "ಪಾಲಿಶ್ ಮಾಡದ ತೊಗರಿ ಬೇಳೆ",
        "category": "Pulses and Legumes", "brand": "Farm Direct", "unit": "kg",
        "description": "Single-origin unpolished red gram dal.",
        "available_stock": 350.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 2000.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 145.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 145.0,
        "harvest_date": "2026-11-28", "availability_status": "AVAILABLE", "farm_location": "Hosahalli",
    },
    {
        "_id": 108, "supplier_id": 102, "user_id": 102, "product_id": None,
        "name": "Kolar Turmeric Powder", "name_kn": "ಕೋಲಾರ ಅರಿಶಿನ ಪುಡಿ",
        "category": "Spices", "brand": "Farm Direct", "unit": "kg",
        "description": "High-curcumin sun-dried turmeric rhizomes stone-ground on the farm.",
        "available_stock": 150.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 500.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 210.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 210.0,
        "harvest_date": "2026-11-20", "availability_status": "AVAILABLE", "farm_location": "Hosahalli",
    },
    {
        "_id": 109, "supplier_id": 101, "user_id": 101, "product_id": None,
        "name": "Raw Groundnut Pods", "name_kn": "ಕಡಲೆಕಾಯಿ",
        "category": "Oilseeds", "brand": "Farm Direct", "unit": "kg",
        "description": "Freshly harvested dry groundnut pods rich in oil content.",
        "available_stock": 500.0, "reserved_stock": 0.0, "min_order_qty": 2.0, "max_supply_qty": 2500.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 95.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 95.0,
        "harvest_date": "2026-11-29", "availability_status": "AVAILABLE", "farm_location": "Chinnapura",
    },
    {
        "_id": 110, "supplier_id": 101, "user_id": 101, "product_id": None,
        "name": "Fresh A2 Cow Milk", "name_kn": "ತಾಜಾ ಎ2 ಹಸುವಿನ ಹಾಲು",
        "category": "Dairy and Farm Produce", "brand": "Farm Direct", "unit": "litre",
        "description": "Pure Hallikar A2 cow milk delivered within 2 hours of morning milking.",
        "available_stock": 180.0, "reserved_stock": 0.0, "min_order_qty": 1.0, "max_supply_qty": 500.0,
        "delivery_available": True, "delivery_fee": 0.0,
        "serviceable_clusters": [1, 2], "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
        "pricing_tiers": [{"min_qty": 1, "max_qty": None, "price_per_unit": 58.0}],
        "is_active": True, "out_of_stock": False,
        "listing_type": "FARMER_PRODUCE", "selling_price": 58.0,
        "harvest_date": "2026-12-04", "availability_status": "AVAILABLE", "farm_location": "Chinnapura",
    },
]

POOL = {"_id": 1, "village": "Chinnapura", "product_id": 1, "brand": "Sunpure", "shop_price": 150,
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


def _safe_upsert_by(d, collection_name: str, docs: list[dict], alt_keys: tuple[str, ...] = ()):
    col = d[collection_name]
    for doc in docs:
        clauses = [{"_id": doc["_id"]}]
        for key in alt_keys:
            if doc.get(key) is not None:
                clauses.append({key: doc[key]})
        existing = col.find_one({"$or": clauses})
        if existing:
            patch = {k: v for k, v in doc.items() if k != "_id" and k not in alt_keys}
            if patch:
                col.update_one({"_id": existing["_id"]}, {"$set": patch})
        else:
            col.insert_one(doc)


def _next_int_id(d, collection_name: str, minimum: int = 1) -> int:
    last = d[collection_name].find_one({"_id": {"$type": "number"}}, sort=[("_id", -1)], projection={"_id": 1})
    return max(int(last["_id"]) + 1 if last else 1, minimum)


def _build_tiers_for_price(shop_price: float) -> list[dict]:
    p1 = round(shop_price * 0.96, 2)
    p2 = round(shop_price * 0.90, 2)
    p3 = round(shop_price * 0.85, 2)
    p4 = round(shop_price * 0.80, 2)
    return [
        {"from_qty": 0, "to_qty": 49, "price": p1},
        {"from_qty": 50, "to_qty": 149, "price": p2},
        {"from_qty": 150, "to_qty": 299, "price": p3},
        {"from_qty": 300, "to_qty": None, "price": p4},
    ]


def ensure_catalog_pools(d) -> int:
    """Create an open Chinnapura (cluster 1) pool for every active catalog product that lacks an active pool."""
    active_states = [
        "open", "OPEN", "target_reached", "TARGET_REACHED",
        "extended", "EXTENDED", "awaiting_supplier", "AWAITING_SUPPLIER",
        "confirmed", "CONFIRMED", "in_delivery", "IN_DELIVERY",
    ]
    now = datetime.now(timezone.utc)
    closes_at = now + timedelta(days=7)
    created = 0

    for prod in d.products.find({"is_active": {"$ne": False}}).sort("_id", 1):
        pid = prod["_id"]
        if d.pools.find_one({"product_id": pid, "state": {"$in": active_states}}):
            continue

        brand = prod.get("brand") or "Standard"
        unit = prod.get("unit") or "unit"
        shop_price = float(prod.get("shop_price") or 50.0)
        tiers = _build_tiers_for_price(shop_price)

        sp = d.supplier_products.find_one({"product_id": pid, "listing_type": {"$ne": "FARMER_PRODUCE"}})
        if not sp:
            sp_id = _next_int_id(d, "supplier_products", minimum=201)
            sp = {
                "_id": sp_id,
                "supplier_id": 2,
                "user_id": 4,
                "product_id": pid,
                "name": prod.get("name_en") or prod.get("name") or f"Product {pid}",
                "name_kn": prod.get("name_kn"),
                "category": prod.get("category") or "Daily essentials",
                "brand": brand,
                "unit": unit,
                "description": prod.get("description") or f"Bulk wholesale supply of {prod.get('name_en') or prod.get('name')}.",
                "available_stock": 2000.0,
                "reserved_stock": 0.0,
                "min_order_qty": 1.0,
                "max_supply_qty": 10000.0,
                "delivery_available": True,
                "delivery_fee": 100.0,
                "serviceable_clusters": [1, 2],
                "serviceable_villages": ["Chinnapura", "Hosahalli", "Kodigehalli"],
                "pricing_tiers": [
                    {"min_qty": 1, "max_qty": 49, "price_per_unit": tiers[0]["price"]},
                    {"min_qty": 50, "max_qty": 149, "price_per_unit": tiers[1]["price"]},
                    {"min_qty": 150, "max_qty": 299, "price_per_unit": tiers[2]["price"]},
                    {"min_qty": 300, "max_qty": None, "price_per_unit": tiers[3]["price"]},
                ],
                "is_active": True,
                "out_of_stock": False,
                "created_at": now,
                "updated_at": now,
            }
            d.supplier_products.insert_one(sp)

        pool_id = _next_int_id(d, "pools", minimum=2)
        d.pools.insert_one({
            "_id": pool_id,
            "product_id": pid,
            "supplier_id": sp["supplier_id"],
            "supplier_product_id": sp["_id"],
            "created_by_supplier": True,
            "brand": brand,
            "cluster_id": 1,
            "village_id": 1,
            "village": "Chinnapura",
            "quantity_unit": unit,
            "state": "open",
            "opens_at": now,
            "closes_at": closes_at,
            "collection_duration_days": 7,
            "additional_collection_days": 3,
            "max_extension_count": 2,
            "expected_delivery_hours": 24,
            "shop_price": shop_price,
            "tiers": tiers,
            "minimum_demand": 20.0,
            "maximum_demand": 500.0,
            "is_area_instance": False,
            "created_at": now,
            "updated_at": now,
        })
        created += 1
    return created


def seed(d):
    hh_list = households()
    d.clusters.bulk_write([_upsert(c) for c in CLUSTERS])
    d.villages.bulk_write([_upsert(v) for v in VILLAGE_DOCS])
    d.households.bulk_write([_upsert(h) for h in hh_list])

    # Seed users & families for the first 3 households (including 2 independent families in household 1).
    sample_users = [
        {"_id": 1, "name": hh_list[0]["name"], "phone": hh_list[0]["phone"], "role": "VILLAGER", "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "household_id": 1, "is_active": True, "is_phone_verified": True},
        {"_id": 2, "name": "Ramesh Gowda (Joint Family)", "phone": "+919800000002", "role": "VILLAGER", "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "household_id": 1, "is_active": True, "is_phone_verified": True},
        {"_id": 3, "name": hh_list[1]["name"], "phone": hh_list[1]["phone"], "role": "CAPTAIN", "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "household_id": 2, "is_active": True, "is_phone_verified": True},
        {"_id": 4, "name": "Tumkur Mill", "phone": "+919000000005", "role": "SUPPLIER", "roles": ["SUPPLIER", "VILLAGER"], "supplier_id": 2, "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "is_active": True, "is_phone_verified": True},
        {"_id": 5, "name": "Ravi Co", "phone": "+919000000006", "role": "SUPPLIER", "roles": ["SUPPLIER", "VILLAGER"], "supplier_id": 1, "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "is_active": True, "is_phone_verified": True},
        {"_id": 6, "name": "Platform Admin", "phone": "+919000000009", "role": "ADMIN", "roles": ["ADMIN"], "preferred_language": "en", "is_active": True, "is_phone_verified": True},
        {"_id": 101, "name": "Manjunath Gowda", "phone": "+919000000101", "role": "SUPPLIER", "roles": ["SUPPLIER", "VILLAGER"], "supplier_id": 101, "preferred_language": "kn", "village_id": 1, "village_name": "Chinnapura", "is_active": True, "is_phone_verified": True},
        {"_id": 102, "name": "Lakshmi Devi", "phone": "+919000000102", "role": "SUPPLIER", "roles": ["SUPPLIER", "VILLAGER"], "supplier_id": 102, "preferred_language": "kn", "village_id": 2, "village_name": "Hosahalli", "is_active": True, "is_phone_verified": True},
    ]
    _safe_upsert_by(d, "users", sample_users, alt_keys=("phone",))

    sample_families = [
        {
            "_id": 1,
            "household_id": 1,
            "family_code": "FAM-CHN-0001-A",
            "family_name": f"{hh_list[0]['name']} Family",
            "family_name_normalized": f"{hh_list[0]['name'].lower()} family",
            "primary_contact_user_id": 1,
            "member_user_ids": [1],
            "member_count": 4,
            "shg_vouching_reference": hh_list[0]["shg_code"],
            "verification_status": "VERIFIED",
            "verified_by": 3,
            "is_active": True,
        },
        {
            "_id": 2,
            "household_id": 1,
            "family_code": "FAM-CHN-0001-B",
            "family_name": "Ramesh Gowda Family",
            "family_name_normalized": "ramesh gowda family",
            "primary_contact_user_id": 2,
            "member_user_ids": [2],
            "member_count": 3,
            "shg_vouching_reference": hh_list[0]["shg_code"],
            "verification_status": "VERIFIED",
            "verified_by": 3,
            "is_active": True,
        },
    ]
    _safe_upsert_by(d, "families", sample_families, alt_keys=("family_code", "primary_contact_user_id"))

    d.products.bulk_write([_upsert(p) for p in PRODUCTS])
    _safe_upsert_by(d, "suppliers", SUPPLIERS, alt_keys=("user_id",))
    d.supplier_products.bulk_write([
        UpdateOne({"_id": sp["_id"]}, {"$setOnInsert": {k: v for k, v in sp.items() if k != "_id"}}, upsert=True)
        for sp in SUPPLIER_PRODUCTS
    ])
    d.supplier_products.bulk_write([_upsert(fp) for fp in FARMER_PRODUCE_ITEMS])

    # Seed primary SHG group & initial members for Chinnapura
    d.shg_groups.update_one(
        {"_id": 1},
        {
            "$set": {
                "shg_code": "SHG-CHN-01",
                "name": "Chinnapura Mahila SHG",
                "village_id": 1,
                "village_name": "Chinnapura",
                "gram_panchayat": "Chinnapura Gram Panchayat",
                "district": "Kolar",
                "coordinator_user_id": 3,
                "coordinator_name": hh_list[1]["name"],
                "coordinator_role": "SHG Coordinator",
                "contact_number": hh_list[1]["phone"],
                "verification_status": "VERIFIED",
                "meeting_schedule": "Every Tuesday, 4:00 PM",
                "description": "Primary women's Self-Help Group coordinating household verification and collective pooling in Chinnapura.",
                "is_active": True,
            }
        },
        upsert=True,
    )
    d.shg_members.update_one(
        {"_id": 1},
        {
            "$set": {
                "shg_id": 1,
                "user_id": 3,
                "member_code": "SHG-MEM-001",
                "name": hh_list[1]["name"],
                "phone": hh_list[1]["phone"],
                "shg_role": "COORDINATOR",
                "status": "ACTIVE",
                "can_verify": True,
                "can_manage_members": True,
            }
        },
        upsert=True,
    )

    # $setOnInsert for state: re-seeding never reopens a pool that is already bidding or awarded.
    d.pools.update_one(
        {"_id": POOL["_id"]},
        {
            "$set": {**{k: v for k, v in POOL.items() if k != "_id"}, "cluster_id": 1, "village_id": 1},
            "$setOnInsert": {"state": "open"},
        },
        upsert=True,
    )
    ensure_catalog_pools(d)
    return {c: d[c].count_documents({}) for c in ("clusters", "villages", "households", "families", "products", "suppliers", "supplier_products", "pools", "orders")}


if __name__ == "__main__":
    from . import db
    db.init()
    print(seed(db.database()))
