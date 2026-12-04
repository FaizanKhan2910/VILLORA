"""MongoDB connection + idempotent index setup. No multi-document transactions anywhere:
every write the app relies on is a single-document atomic operation.

Config (env vars, or a .env file next to requirements.txt; real env vars win over .env):
    MONGO_URI   mongodb://localhost:27017 (default, local Docker)  or  mongodb+srv://user:pass@cluster.xxxx.mongodb.net
    MONGO_DB    villora (default)
    MONGO_TIMEOUT_MS  5000 (default)
"""
import os, re
from pathlib import Path

try:                                            # python-dotenv is optional; plain env vars always work
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parent.parent / ".env", override=False)
except ImportError:
    pass

from pymongo import ASCENDING, DESCENDING, TEXT, MongoClient
from pymongo.client_session import ClientSession
from pymongo.database import Database
from pymongo.errors import ConfigurationError, OperationFailure, ServerSelectionTimeoutError

from .models.validators import apply_collection_validators

_client = None


class MongoUnavailable(RuntimeError):
    """Raised with a human-readable fix when MongoDB cannot be reached."""


def settings():
    uri = os.environ.get("MONGO_URI", "").strip() or os.environ.get("MONGODB_URI", "").strip() or "mongodb://localhost:27017"
    db_name = os.environ.get("MONGO_DB", "").strip() or os.environ.get("MONGODB_DB", "").strip() or "villora"
    return uri, db_name


def redact(uri):
    return re.sub(r"//([^:@/]+):([^@/]+)@", r"//\1:****@", uri)


def client() -> MongoClient:
    global _client
    if _client is None:
        uri, _ = settings()
        kw = {"serverSelectionTimeoutMS": int(os.environ.get("MONGO_TIMEOUT_MS", "5000")), "appname": "villora-backend"}
        if uri.startswith("mongodb+srv://") or "tls=true" in uri or "ssl=true" in uri:
            import certifi                      # python.org macOS builds ship without a CA bundle -> Atlas TLS fails without this
            kw["tlsCAFile"] = certifi.where()
        try:
            _client = MongoClient(uri, **kw)
        except ConfigurationError as e:         # bad URI, or SRV DNS lookup failed
            raise MongoUnavailable(f"MONGO_URI is invalid: {redact(uri)}\n  {e}") from None
    return _client


def database() -> Database:
    return client()[settings()[1]]


def get_db():
    """FastAPI dependency. MongoClient pools connections itself, so this just hands out the Database."""
    yield database()


def ping():
    uri, _ = settings()
    try:
        client().admin.command("ping")
    except ServerSelectionTimeoutError as e:
        local = "localhost" in uri or "127.0.0.1" in uri
        how = ("  Start a local MongoDB:\n"
               "    open -a Docker            # wait until 'docker info' works\n"
               "    docker start villora-mongo 2>/dev/null || docker run -d --name villora-mongo -p 27017:27017 mongo:7\n"
               "  or without Docker:  brew tap mongodb/brew && brew install mongodb-community@7.0 && brew services start mongodb-community@7.0\n"
               "  or use Atlas: put MONGO_URI=mongodb+srv://... in villora-backend/.env") if local else (
               "  Check the Atlas URI, user/password, and Network Access (add your current IP).")
        raise MongoUnavailable(f"Cannot reach MongoDB at {redact(uri)}\n{how}\n  (driver said: {str(e).split(',')[0]})") from None
    except OperationFailure as e:
        raise MongoUnavailable(f"MongoDB rejected the login for {redact(uri)}: {e.details.get('errmsg', e)}") from None


def ensure_indexes(d: Database):
    """create_index is a no-op when an identical index already exists, so this is safe on every startup."""
    apply_collection_validators(d)

    # --- Users ---
    # Unique phone for authentication lookup; partial unique email when provided.
    d.users.create_index([("phone", ASCENDING)], unique=True, name="uniq_user_phone")
    d.users.create_index(
        [("email", ASCENDING)],
        unique=True,
        partialFilterExpression={"email": {"$type": "string"}},
        name="uniq_user_email",
    )
    d.users.create_index([("role", ASCENDING), ("is_active", ASCENDING)], name="role_active")

    # --- Clusters & Villages ---
    d.clusters.create_index([("cluster_code", ASCENDING)], unique=True, name="uniq_cluster_code")
    d.villages.create_index([("village_code", ASCENDING)], unique=True, name="uniq_village_code")
    d.villages.create_index([("cluster_id", ASCENDING), ("is_active", ASCENDING)], name="cluster_active")

    # --- Households ---
    d.households.create_index([("village", ASCENDING)], name="village")
    d.households.create_index([("phone", ASCENDING)], unique=True, name="uniq_phone")
    d.households.create_index([("village_id", ASCENDING), ("verification_status", ASCENDING)], name="village_verification")
    d.households.create_index(
        [("household_code", ASCENDING)],
        unique=True,
        partialFilterExpression={"household_code": {"$type": "string"}},
        name="uniq_household_code",
    )

    # --- Families (multiple independent families per physical household) ---
    d.families.create_index([("family_code", ASCENDING)], unique=True, name="uniq_family_code")
    # Prevent one user from creating multiple active family accounts to manipulate demand.
    d.families.create_index(
        [("primary_contact_user_id", ASCENDING)],
        unique=True,
        partialFilterExpression={"is_active": True},
        name="uniq_active_primary_contact_user",
    )
    # Allow multiple distinct families per house, but block duplicate registration of the same family in one house.
    d.families.create_index(
        [("household_id", ASCENDING), ("family_name_normalized", ASCENDING)],
        unique=True,
        partialFilterExpression={"is_active": True},
        name="uniq_household_family_name",
    )
    d.families.create_index([("household_id", ASCENDING), ("verification_status", ASCENDING)], name="household_verification")

    # --- Household Members ---
    d.household_members.create_index([("family_id", ASCENDING), ("user_id", ASCENDING)], name="family_user")
    d.household_members.create_index(
        [("family_id", ASCENDING), ("user_id", ASCENDING)],
        unique=True,
        partialFilterExpression={"user_id": {"$exists": True}},
        name="uniq_family_user_present",
    )

    # --- Products & Suppliers ---
    d.products.create_index(
        [("catalogue_id", ASCENDING)],
        unique=True,
        partialFilterExpression={"catalogue_id": {"$type": "string"}},
        name="uniq_catalogue_id",
    )
    d.products.create_index([("category", ASCENDING), ("brand", ASCENDING), ("is_active", ASCENDING)], name="category_brand_active")
    d.products.create_index(
        [("name_en", TEXT), ("name_kn", TEXT), ("brand", TEXT), ("category", TEXT)],
        name="text_product_search",
    )
    d.suppliers.create_index(
        [("user_id", ASCENDING)],
        unique=True,
        partialFilterExpression={"user_id": {"$exists": True}},
        name="uniq_supplier_user",
    )
    d.suppliers.create_index([("serviceable_clusters", ASCENDING), ("is_active", ASCENDING), ("rating", DESCENDING)], name="cluster_rating_active")
    d.suppliers.create_index([("verification_status", ASCENDING), ("is_active", ASCENDING)], name="supplier_verification_active")
    d.suppliers.create_index([("is_categorised", ASCENDING), ("supplier_category", ASCENDING), ("is_active", ASCENDING)], name="supplier_category_active")

    # --- Supplier Catalogue & Assignments ---
    d.supplier_products.create_index([("supplier_id", ASCENDING), ("is_active", ASCENDING)], name="sp_supplier_active")
    d.supplier_products.create_index([("product_id", ASCENDING), ("is_active", ASCENDING), ("out_of_stock", ASCENDING)], name="sp_product_active")
    d.supplier_products.create_index([("listing_type", ASCENDING), ("is_active", ASCENDING), ("category", ASCENDING)], name="sp_listing_type_active")
    d.supplier_assignments.create_index([("pool_id", ASCENDING), ("status", ASCENDING)], name="sa_pool_status")
    d.supplier_assignments.create_index([("supplier_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)], name="sa_supplier_status")

    # --- Direct Farmer Orders ---
    d.farmer_orders.create_index([("farmer_supplier_id", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)], name="fo_farmer_status")
    d.farmer_orders.create_index([("buyer_user_id", ASCENDING), ("created_at", DESCENDING)], name="fo_buyer_created")
    d.farmer_orders.create_index([("produce_id", ASCENDING), ("status", ASCENDING)], name="fo_produce_status")
    d.farmer_orders.create_index(
        [("idempotency_key", ASCENDING), ("buyer_user_id", ASCENDING)],
        unique=True,
        partialFilterExpression={"idempotency_key": {"$type": "string"}},
        name="uniq_farmer_order_idempotency",
    )

    # --- Pools ---
    d.pools.create_index([("village", ASCENDING), ("state", ASCENDING)], name="village_state")
    d.pools.create_index([("product_id", ASCENDING), ("cluster_id", ASCENDING), ("state", ASCENDING)], name="product_cluster_state")
    d.pools.create_index([("supplier_id", ASCENDING), ("state", ASCENDING), ("created_at", DESCENDING)], name="supplier_state_created")
    d.pools.create_index([("state", ASCENDING), ("decision_deadline", ASCENDING)], name="state_decision_deadline")
    d.pools.create_index([("parent_offering_id", ASCENDING)], name="pool_parent_offering")
    d.pools.create_index([("aggregation_group_id", ASCENDING)], name="pool_aggregation_group")
    try:
        if "uniq_open_pool_product_brand_cluster" in d.pools.index_information():
            d.pools.drop_index("uniq_open_pool_product_brand_cluster")
    except OperationFailure:
        pass
    d.pools.create_index(
        [("product_id", ASCENDING), ("brand", ASCENDING), ("village", ASCENDING)],
        unique=True,
        partialFilterExpression={"state": {"$in": ["open", "OPEN"]}},
        name="uniq_open_pool_product_brand_village",
    )
    d.pools.create_index([("state", ASCENDING), ("closes_at", ASCENDING)], name="state_closes_at")

    # --- Pool Offerings (Parent Offerings for Area-Based Pools) ---
    d.pool_offerings.create_index([("supplier_id", ASCENDING), ("created_at", DESCENDING)], name="offering_supplier_created")
    d.pool_offerings.create_index([("aggregation_group_id", ASCENDING)], name="offering_agg_group")

    # --- Wallets & Wallet Transactions ---
    d.wallets.create_index([("household_id", ASCENDING)], unique=True, name="uniq_wallet_household")
    d.wallet_transactions.create_index([("idempotency_key", ASCENDING)], unique=True, name="uniq_wallet_tx_idempotency")
    d.wallet_transactions.create_index([("household_id", ASCENDING), ("created_at", DESCENDING)], name="wallet_tx_hh_created")
    d.wallet_transactions.create_index([("wallet_id", ASCENDING), ("type", ASCENDING), ("created_at", DESCENDING)], name="wallet_tx_type_created")
    d.wallet_transactions.create_index([("order_id", ASCENDING)], name="wallet_tx_order")
    d.wallet_transactions.create_index([("pool_id", ASCENDING)], name="wallet_tx_pool")

    # --- Orders (OrderLines) ---
    # Rule 1: a household (legacy) or family can hold at most one active order per pool.
    for old_name in ("pool_household", "uniq_pool_household"):
        try:
            idx_info = d.orders.index_information()
            if old_name == "pool_household" or (old_name in idx_info and "partialFilterExpression" not in idx_info[old_name]):
                d.orders.drop_index(old_name)
        except OperationFailure:
            pass
    for dup in d.orders.aggregate([
        {"$match": {"family_id": {"$exists": False}}},
        {"$group": {"_id": {"p": "$pool_id", "h": "$household_id"}, "ids": {"$push": "$_id"}, "n": {"$sum": 1}}},
        {"$match": {"n": {"$gt": 1}}},
    ]):
        d.orders.delete_many({"_id": {"$in": dup["ids"][1:]}})
    d.orders.create_index(
        [("pool_id", ASCENDING), ("household_id", ASCENDING)],
        unique=True,
        partialFilterExpression={"order_scope": "household"},
        name="uniq_pool_household",
    )
    # Also enforce at most one active order per family per pool when family_id is populated.
    d.orders.create_index(
        [("pool_id", ASCENDING), ("family_id", ASCENDING)],
        unique=True,
        partialFilterExpression={"family_id": {"$exists": True}, "status": {"$in": ["held", "charged"]}},
        name="uniq_pool_family_active",
    )
    # Fast $match for the live basket total.
    d.orders.create_index([("pool_id", ASCENDING), ("status", ASCENDING)], name="pool_status")
    d.orders.create_index(
        [("idempotency_key", ASCENDING)],
        unique=True,
        partialFilterExpression={"idempotency_key": {"$type": "string"}},
        name="uniq_order_idempotency",
    )

    # --- Bids & Awards ---
    d.bids.create_index([("pool_id", ASCENDING), ("supplier_id", ASCENDING)], unique=True, name="uniq_pool_supplier")
    d.bids.create_index([("pool_id", ASCENDING), ("status", ASCENDING), ("valid", ASCENDING)], name="pool_status_valid")
    d.awards.create_index([("pool_id", ASCENDING)], unique=True, name="uniq_award_pool")
    d.awards.create_index([("supplier_id", ASCENDING), ("awarded_at", DESCENDING)], name="supplier_awarded_at")

    # --- Payments ---
    d.payments.create_index([("order_line_id", ASCENDING)], unique=True, name="uniq_payment_order_line")
    d.payments.create_index(
        [("idempotency_key", ASCENDING)],
        unique=True,
        partialFilterExpression={"idempotency_key": {"$type": "string"}},
        name="uniq_payment_idempotency",
    )
    d.payments.create_index([("pool_id", ASCENDING), ("status", ASCENDING)], name="payment_pool_status")

    # --- Deliveries ---
    d.deliveries.create_index([("order_line_id", ASCENDING)], unique=True, name="uniq_delivery_order_line")
    d.deliveries.create_index([("supplier_id", ASCENDING), ("delivery_status", ASCENDING)], name="supplier_delivery_status")
    d.deliveries.create_index([("pool_id", ASCENDING), ("delivery_status", ASCENDING)], name="pool_delivery_status")

    # --- Ledger ---
    # Ledger: unique seq -> no two entries can claim the same position.
    #         unique prev -> no two entries can extend the same parent (the chain can never fork).
    d.ledger.create_index([("seq", DESCENDING)], unique=True, name="uniq_seq")
    d.ledger.create_index([("prev", ASCENDING)], unique=True, name="uniq_prev")
    d.ledger.create_index([("related_pool_id", ASCENDING), ("seq", ASCENDING)], name="ledger_pool_seq")

    # --- Notifications (TTL) ---
    d.notifications.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_notifications_expires")
    d.notifications.create_index([("user_id", ASCENDING), ("is_read", ASCENDING), ("created_at", DESCENDING)], name="user_read_created")

    # --- Auth OTP & Revoked Tokens (TTL) ---
    d.otp_challenges.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_otp_expires")
    d.otp_challenges.create_index([("phone", ASCENDING), ("used", ASCENDING), ("created_at", DESCENDING)], name="otp_phone_used")
    d.revoked_tokens.create_index([("expires_at", ASCENDING)], expireAfterSeconds=0, name="ttl_revoked_tokens")
    d.revoked_tokens.create_index([("jti", ASCENDING)], unique=True, name="uniq_revoked_jti")

    # --- Join / Village Requests ---
    d.family_join_requests.create_index([("family_id", ASCENDING), ("status", ASCENDING)], name="family_join_status")
    d.family_join_requests.create_index([("user_id", ASCENDING), ("family_id", ASCENDING)], name="family_join_user")
    d.household_join_requests.create_index([("household_id", ASCENDING), ("status", ASCENDING)], name="hh_join_status")

    # --- Verification Audit Logs (Append-only) ---
    d.verification_audit_logs.create_index([("family_id", ASCENDING), ("timestamp", DESCENDING)], name="audit_family_ts")
    d.verification_audit_logs.create_index([("verifier_id", ASCENDING), ("timestamp", DESCENDING)], name="audit_verifier_ts")
    d.verification_audit_logs.create_index([("action", ASCENDING), ("timestamp", DESCENDING)], name="audit_action_ts")
    d.verification_audit_logs.create_index([("village_id", ASCENDING), ("timestamp", DESCENDING)], name="audit_village_ts")

    # --- SHG Groups, Members & Activity Logs ---
    d.shg_groups.create_index([("shg_code", ASCENDING)], unique=True, name="uniq_shg_code")
    d.shg_groups.create_index([("village_id", ASCENDING), ("is_active", ASCENDING)], name="shg_village_active")
    d.shg_members.create_index([("shg_id", ASCENDING), ("status", ASCENDING)], name="shg_member_status")
    d.shg_members.create_index([("shg_id", ASCENDING), ("phone", ASCENDING)], unique=True, name="uniq_shg_member_phone")
    d.shg_activity_logs.create_index([("shg_id", ASCENDING), ("timestamp", DESCENDING)], name="shg_log_ts")
    d.shg_activity_logs.create_index([("village_id", ASCENDING), ("timestamp", DESCENDING)], name="shg_log_village_ts")
    d.shg_activity_logs.create_index([("action_type", ASCENDING), ("timestamp", DESCENDING)], name="shg_log_action_ts")


def run_in_transaction(fn, *, require_txn: bool = False):
    """Execute `fn(session)` inside a MongoDB transaction when supported (replica set / Atlas).

    Falls back to `fn(None)` on standalone MongoDB instances unless `require_txn=True`.
    """
    c = client()
    try:
        with c.start_session() as session:
            try:
                return session.with_transaction(lambda s: fn(s))
            except OperationFailure as e:
                if e.code in (20, 263) or "Transaction numbers are only allowed" in str(e):
                    if require_txn:
                        raise
                    return fn(None)
                raise
    except ConfigurationError:
        if require_txn:
            raise
        return fn(None)


def init(reset=False):
    from .seed import seed
    ping()                                      # fail fast with a clear, actionable message
    d = database()
    if reset:
        for name in (
            "users", "clusters", "villages", "households", "families", "household_members",
            "products", "suppliers", "supplier_products", "supplier_assignments", "pools", "orders", "farmer_orders", "bids", "awards", "payments",
            "deliveries", "ledger", "notifications", "otp_challenges", "revoked_tokens",
            "wallets", "wallet_transactions", "supplier_cancellations",
            "family_join_requests", "household_join_requests", "village_requests",
            "verification_audit_logs", "shg_groups", "shg_members", "shg_activity_logs",
        ):
            d.drop_collection(name)
    ensure_indexes(d)
    if d.households.estimated_document_count() == 0 or d.villages.estimated_document_count() == 0:
        seed(d)
