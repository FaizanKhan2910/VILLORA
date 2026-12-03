import hashlib, random, time
from pymongo.errors import DuplicateKeyError
from .auction import canon


def entry_hash(prev, etype, payload, ts):
    return hashlib.sha256(f"{prev}|{etype}|{canon(payload)}|{ts}".encode()).hexdigest()


def append(d, etype, payload, retries=200, *, related_pool_id=None, related_order_id=None, related_payment_id=None):
    """Append without a transaction. Two concurrent writers both read the same tip and compute the same
    seq/prev; the unique indexes on seq and prev let exactly one insert win. The loser gets
    DuplicateKeyError, rereads the new tip and tries again, so the chain never forks or skips."""
    for _ in range(retries):
        tip = d.ledger.find_one(sort=[("seq", -1)], projection={"seq": 1, "hash": 1})
        seq = tip["seq"] + 1 if tip else 1
        prev = tip["hash"] if tip else "GENESIS"
        ts = round(time.time(), 3)
        doc = {"seq": seq, "etype": etype, "payload": payload, "ts": ts, "prev": prev,
               "hash": entry_hash(prev, etype, payload, ts)}
        if related_pool_id is not None:
            doc["related_pool_id"] = related_pool_id
        if related_order_id is not None:
            doc["related_order_id"] = related_order_id
        if related_payment_id is not None:
            doc["related_payment_id"] = related_payment_id
        try:
            d.ledger.insert_one(doc)
            return doc
        except DuplicateKeyError:
            time.sleep(random.uniform(0, 0.005))   # jitter so colliding writers spread out
            continue
    raise RuntimeError("ledger append kept colliding; too much contention")


def verify(d):
    prev, expect = "GENESIS", 1
    for r in d.ledger.find(sort=[("seq", 1)]):
        if r["seq"] != expect or r["prev"] != prev or r["hash"] != entry_hash(prev, r["etype"], r["payload"], r["ts"]):
            return {"ok": False, "broken_at": r["seq"]}
        prev, expect = r["hash"], expect + 1
    return {"ok": True, "broken_at": None}
