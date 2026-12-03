"""MongoDB native $jsonSchema collection validators for database-level enforcement."""
from __future__ import annotations

from typing import Any

from pymongo.database import Database
from pymongo.errors import OperationFailure


COLLECTION_VALIDATORS: dict[str, dict[str, Any]] = {
    "users": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["name", "phone", "role"],
            "properties": {
                "name": {"bsonType": "string", "minLength": 1},
                "phone": {"bsonType": "string", "minLength": 8},
                "role": {"enum": ["VILLAGER", "SUPPLIER", "CAPTAIN", "SHG", "GRAM_SEVAK", "ADMIN"]},
                "preferred_language": {"enum": ["kn", "te", "hi", "en"]},
                "is_active": {"bsonType": "bool"},
                "is_phone_verified": {"bsonType": "bool"},
            },
        }
    },
    "clusters": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["name", "cluster_code", "district"],
            "properties": {
                "name": {"bsonType": "string", "minLength": 1},
                "cluster_code": {"bsonType": "string", "minLength": 2},
                "district": {"bsonType": "string", "minLength": 1},
                "is_active": {"bsonType": "bool"},
            },
        }
    },
    "villages": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["name", "village_code", "district", "cluster_id"],
            "properties": {
                "name": {"bsonType": "string", "minLength": 1},
                "village_code": {"bsonType": "string", "minLength": 2},
                "district": {"bsonType": "string", "minLength": 1},
                "is_active": {"bsonType": "bool"},
            },
        }
    },
    "households": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["village", "name", "phone"],
            "properties": {
                "village": {"bsonType": "string", "minLength": 1},
                "name": {"bsonType": "string", "minLength": 1},
                "phone": {"bsonType": "string", "minLength": 8},
                "verification_status": {"enum": ["PENDING", "UNDER_REVIEW", "VERIFIED", "REJECTED", "REVOKED", "NEEDS_REVIEW", "NEEDS_CORRECTION", "SUSPENDED"]},
            },
        }
    },
    "families": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["household_id", "family_code", "family_name", "primary_contact_user_id", "verification_status"],
            "properties": {
                "family_code": {"bsonType": "string", "minLength": 3},
                "family_name": {"bsonType": "string", "minLength": 1},
                "member_count": {"bsonType": ["int", "long"], "minimum": 1},
                "verification_status": {"enum": ["PENDING", "UNDER_REVIEW", "VERIFIED", "REJECTED", "REVOKED", "NEEDS_REVIEW", "NEEDS_CORRECTION", "SUSPENDED"]},
                "is_active": {"bsonType": "bool"},
            },
        }
    },
    "household_members": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["family_id", "name", "relationship"],
            "properties": {
                "name": {"bsonType": "string", "minLength": 1},
                "relationship": {"bsonType": "string", "minLength": 1},
                "verification_status": {"enum": ["PENDING", "UNDER_REVIEW", "VERIFIED", "REJECTED", "REVOKED", "NEEDS_REVIEW", "NEEDS_CORRECTION", "SUSPENDED"]},
            },
        }
    },
    "products": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["name_en", "unit", "shop_price"],
            "properties": {
                "name_en": {"bsonType": "string", "minLength": 1},
                "unit": {"bsonType": "string", "minLength": 1},
                "shop_price": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "exclusiveMinimum": True},
                "brand": {"bsonType": "string", "minLength": 1},
                "is_active": {"bsonType": "bool"},
            },
        }
    },
    "suppliers": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["name", "rating"],
            "properties": {
                "name": {"bsonType": "string", "minLength": 1},
                "rating": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "maximum": 5},
                "is_verified": {"bsonType": "bool"},
                "is_active": {"bsonType": "bool"},
            },
        }
    },
    "pools": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["village", "product_id", "shop_price", "state"],
            "properties": {
                "village": {"bsonType": "string", "minLength": 1},
                "shop_price": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "exclusiveMinimum": True},
                "state": {"enum": [
                    "open", "target_reached", "extended", "awaiting_supplier", "confirmed",
                    "bidding", "reveal", "awarding", "matched", "pending_match", "awarded",
                    "in_delivery", "completed", "settled", "cancelled", "failed",
                    "OPEN", "TARGET_REACHED", "EXTENDED", "AWAITING_SUPPLIER", "CONFIRMED",
                    "BIDDING", "REVEAL", "AWARDING", "MATCHED", "PENDING_MATCH", "AWARDED",
                    "IN_DELIVERY", "COMPLETED", "SETTLED", "CANCELLED", "FAILED",
                ]},
            },
        }
    },
    "orders": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["pool_id", "household_id", "qty", "limit_price", "hold", "status"],
            "properties": {
                "qty": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "exclusiveMinimum": True},
                "limit_price": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "exclusiveMinimum": True},
                "hold": {"bsonType": ["double", "int", "decimal"], "minimum": 0},
                "charged": {"bsonType": ["double", "int", "decimal"], "minimum": 0},
                "refunded": {"bsonType": ["double", "int", "decimal"], "minimum": 0},
                "status": {"enum": [
                    "pending", "held", "confirmed", "in_delivery", "delivered", "completed",
                    "charged", "dropped", "refunded", "cancelled", "failed",
                ]},
            },
        }
    },
    "bids": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["pool_id", "supplier_id", "commit_hash", "committed_at"],
            "properties": {
                "commit_hash": {"bsonType": "string", "minLength": 32},
                "valid": {"bsonType": "bool"},
            },
        }
    },
    "awards": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["pool_id", "bid_id", "supplier_id", "final_qty", "unit_price", "effective_unit_price"],
            "properties": {
                "final_qty": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "exclusiveMinimum": True},
                "unit_price": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "exclusiveMinimum": True},
                "delivery_fee": {"bsonType": ["double", "int", "decimal"], "minimum": 0},
                "effective_unit_price": {"bsonType": ["double", "int", "decimal"], "minimum": 0, "exclusiveMinimum": True},
            },
        }
    },
    "payments": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["order_line_id", "hold_amount", "charged_amount", "refunded_amount", "status"],
            "properties": {
                "hold_amount": {"bsonType": ["double", "int", "decimal"], "minimum": 0},
                "charged_amount": {"bsonType": ["double", "int", "decimal"], "minimum": 0},
                "refunded_amount": {"bsonType": ["double", "int", "decimal"], "minimum": 0},
                "status": {"enum": ["held", "charged", "released", "refunded"]},
            },
        }
    },
    "deliveries": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["pool_id", "supplier_id", "order_line_id", "delivery_status"],
            "properties": {
                "delivery_status": {"enum": [
                    "PENDING", "CONFIRMED", "PREPARING", "DISPATCHED", "IN_TRANSIT",
                    "DELIVERED_TO_PICKUP_POINT", "READY_FOR_PICKUP", "DELIVERED",
                    "COMPLETED", "DISPUTED", "CANCELLED",
                ]},
                "complaint_status": {"enum": ["NONE", "OPEN", "RESOLVED"]},
            },
        }
    },
    "wallets": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["household_id", "total_balance_paise", "reserved_balance_paise", "available_balance_paise", "currency", "status"],
            "properties": {
                "total_balance_paise": {"bsonType": ["int", "long"], "minimum": 0},
                "reserved_balance_paise": {"bsonType": ["int", "long"], "minimum": 0},
                "available_balance_paise": {"bsonType": ["int", "long"], "minimum": 0},
                "currency": {"bsonType": "string", "minLength": 3},
                "status": {"enum": ["ACTIVE", "FROZEN", "SUSPENDED"]},
            },
        }
    },
    "wallet_transactions": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["wallet_id", "household_id", "type", "amount_paise", "status", "idempotency_key"],
            "properties": {
                "type": {"enum": ["TOPUP_MANUAL_DEMO", "RESERVE", "CAPTURE", "RELEASE", "REFUND"]},
                "amount_paise": {"bsonType": ["int", "long"], "minimum": 1},
                "status": {"enum": ["COMPLETED", "FAILED", "REVERSED"]},
                "idempotency_key": {"bsonType": "string", "minLength": 1},
            },
        }
    },
    "ledger": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["seq", "etype", "payload", "ts", "prev", "hash"],
            "properties": {
                "seq": {"bsonType": ["int", "long"], "minimum": 1},
                "etype": {"bsonType": "string", "minLength": 1},
                "prev": {"bsonType": "string", "minLength": 1},
                "hash": {"bsonType": "string", "minLength": 64},
            },
        }
    },
    "notifications": {
        "$jsonSchema": {
            "bsonType": "object",
            "required": ["user_id", "title", "message", "expires_at"],
            "properties": {
                "title": {"bsonType": "string", "minLength": 1},
                "message": {"bsonType": "string", "minLength": 1},
                "is_read": {"bsonType": "bool"},
            },
        }
    },
}


def apply_collection_validators(d: Database) -> None:
    """Create collections if absent and attach/update $jsonSchema validators idempotently."""
    existing = set(d.list_collection_names())
    for name, validator in COLLECTION_VALIDATORS.items():
        if name not in existing:
            d.create_collection(name, validator=validator, validationLevel="moderate", validationAction="error")
        else:
            try:
                d.command("collMod", name, validator=validator, validationLevel="moderate", validationAction="error")
            except OperationFailure:
                # Some managed/restricted Mongo tiers disallow collMod; indexes still protect integrity.
                pass
