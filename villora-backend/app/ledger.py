import hashlib, json, time
from .auction import canon


def entry_hash(prev, etype, payload, ts):
    return hashlib.sha256(f"{prev}|{etype}|{canon(payload)}|{ts}".encode()).hexdigest()


def append(c, etype, payload):
    row = c.execute("SELECT hash FROM ledger ORDER BY id DESC LIMIT 1").fetchone()
    prev = row["hash"] if row else "GENESIS"
    ts = round(time.time(), 3)
    c.execute("INSERT INTO ledger(etype,payload,ts,prev,hash) VALUES(?,?,?,?,?)",
              (etype, canon(payload), ts, prev, entry_hash(prev, etype, payload, ts)))


def verify(c):
    prev = "GENESIS"
    for r in c.execute("SELECT * FROM ledger ORDER BY id"):
        if r["prev"] != prev or r["hash"] != entry_hash(prev, r["etype"], json.loads(r["payload"]), r["ts"]):
            return {"ok": False, "broken_at": r["id"]}
        prev = r["hash"]
    return {"ok": True, "broken_at": None}
