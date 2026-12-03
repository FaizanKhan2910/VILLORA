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

from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from pymongo.errors import ConfigurationError, OperationFailure, ServerSelectionTimeoutError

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
    # Rule 1: a household can hold at most one order per pool. Clean up any legacy non-unique index/duplicates first.
    try:
        d.orders.drop_index("pool_household")
    except OperationFailure:
        pass
    for dup in d.orders.aggregate([
        {"$group": {"_id": {"p": "$pool_id", "h": "$household_id"}, "ids": {"$push": "$_id"}, "n": {"$sum": 1}}},
        {"$match": {"n": {"$gt": 1}}},
    ]):
        d.orders.delete_many({"_id": {"$in": dup["ids"][1:]}})
    d.orders.create_index([("pool_id", ASCENDING), ("household_id", ASCENDING)], unique=True, name="uniq_pool_household")
    # Fast $match for the live basket total.
    d.orders.create_index([("pool_id", ASCENDING), ("status", ASCENDING)], name="pool_status")
    d.bids.create_index([("pool_id", ASCENDING), ("supplier_id", ASCENDING)], unique=True, name="uniq_pool_supplier")
    # Ledger: unique seq -> no two entries can claim the same position.
    #         unique prev -> no two entries can extend the same parent (the chain can never fork).
    d.ledger.create_index([("seq", DESCENDING)], unique=True, name="uniq_seq")
    d.ledger.create_index([("prev", ASCENDING)], unique=True, name="uniq_prev")
    d.households.create_index([("village", ASCENDING)], name="village")
    d.households.create_index([("phone", ASCENDING)], unique=True, name="uniq_phone")
    d.pools.create_index([("village", ASCENDING), ("state", ASCENDING)], name="village_state")


def init(reset=False):
    from .seed import seed
    ping()                                      # fail fast with a clear, actionable message
    d = database()
    if reset:
        for name in ("households", "products", "suppliers", "pools", "orders", "bids", "ledger"):
            d.drop_collection(name)
    ensure_indexes(d)
    if d.households.estimated_document_count() == 0:
        seed(d)
