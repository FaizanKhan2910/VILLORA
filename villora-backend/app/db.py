import os, sqlite3, json

DB_PATH = os.environ.get("DB_PATH", "villora.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS households(id INTEGER PRIMARY KEY, village TEXT, name TEXT);
CREATE TABLE IF NOT EXISTS suppliers(id INTEGER PRIMARY KEY, name TEXT, rating REAL);
CREATE TABLE IF NOT EXISTS pools(id INTEGER PRIMARY KEY, village TEXT, product TEXT, unit TEXT,
  shop_price REAL, tiers TEXT, state TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, pool_id INT, household_id INT, qty REAL,
  limit_price REAL, hold REAL, charged REAL DEFAULT 0, refunded REAL DEFAULT 0, status TEXT,
  UNIQUE(pool_id, household_id));
CREATE TABLE IF NOT EXISTS bids(id INTEGER PRIMARY KEY, pool_id INT, supplier_id INT, commit_hash TEXT,
  committed_at INT, reveal_json TEXT, valid INT DEFAULT 0, UNIQUE(pool_id, supplier_id));
CREATE TABLE IF NOT EXISTS awards(id INTEGER PRIMARY KEY, pool_id INT, supplier_id INT, final_qty REAL,
  unit_price REAL, delivery_fee REAL, effective_unit_price REAL, total REAL);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY, etype TEXT, payload TEXT, ts REAL, prev TEXT, hash TEXT);
"""


def conn():
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.row_factory = sqlite3.Row
    return c


def get_db():
    c = conn()
    try:
        yield c
        c.commit()
    finally:
        c.close()


def init(reset=False):
    if reset and os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    c = conn()
    c.executescript(SCHEMA)
    if c.execute("SELECT COUNT(*) FROM households").fetchone()[0] == 0:
        seed(c)
    c.commit()
    c.close()


def seed(c):
    c.executemany("INSERT INTO households(village,name) VALUES(?,?)",
                  [("Chinnapura", f"Family {i:03d}") for i in range(1, 151)])
    c.executemany("INSERT INTO suppliers(name,rating) VALUES(?,?)",
                  [("Ravi Co", 4.2), ("Tumkur Mill", 4.0), ("OnlineCo", 3.8), ("Rigged Traders", 4.5), ("NewCo", 3.0)])
    tiers = [dict(from_qty=0, to_qty=49, price=146), dict(from_qty=50, to_qty=149, price=131),
             dict(from_qty=150, to_qty=299, price=125), dict(from_qty=300, to_qty=None, price=121)]
    c.execute("INSERT INTO pools(village,product,unit,shop_price,tiers,state) VALUES(?,?,?,?,?,?)",
              ("Chinnapura", "Cooking oil", "litre", 150, json.dumps(tiers), "OPEN"))
