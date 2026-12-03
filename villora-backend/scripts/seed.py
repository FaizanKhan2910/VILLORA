"""Seed MongoDB (idempotent). Run: python scripts/seed.py   (reads MONGO_URI / MONGO_DB from env or .env)"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from app import db
from app.seed import seed

try:
    db.init()
    counts = seed(db.database())
except db.MongoUnavailable as e:
    sys.exit(f"ERROR: {e}")
uri, name = db.settings()
print(f"seeded {db.redact(uri)} / {name}: {counts}")
