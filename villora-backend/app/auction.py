import hashlib, json


def canon(d):
    return json.dumps(d, sort_keys=True, separators=(",", ":"))


def commit_hash(bid: dict, nonce: str) -> str:
    return hashlib.sha256((canon(bid) + "|" + nonce).encode()).hexdigest()


def unit_price(tiers, qty):
    for t in tiers:
        hi = t.get("to_qty") if t.get("to_qty") is not None else float("inf")
        if t["from_qty"] <= qty <= hi:
            return t["price"]
    return None


def next_tier(tiers, qty):
    for t in tiers:
        if t["from_qty"] > qty:
            return t["from_qty"], t["price"]
    return None, None


def clear(qty, bids, shop_price, min_rating=3.5, min_bids=3):
    ok = []
    for b in bids:
        if not b["revealed_ok"] or b["rating"] < min_rating:
            continue
        p = unit_price(b["tiers"], qty)
        if p is None or p > shop_price:      # a bid that is not cheaper than the shop is not a bid
            continue
        eff = p + b["delivery_fee"] / qty
        ok.append((eff * qty, b["committed_at"], b, p, eff))
    if len(ok) < min_bids:
        return None
    ok.sort(key=lambda x: (x[0], x[1]))
    total, _, b, p, eff = ok[0]
    return {"supplier_id": b["supplier_id"], "supplier": b["supplier"], "unit_price": p,
            "delivery_fee": b["delivery_fee"], "effective": round(eff, 2), "total": round(total, 2)}


def award(orders, bids, shop_price):
    """orders: list of dicts with id, qty, limit. Drops households whose limit is below the price."""
    for _ in range(5):
        qty = sum(o["qty"] for o in orders)
        if qty <= 0:
            return None
        w = clear(qty, bids, shop_price)
        if not w:
            return None
        keep = [o for o in orders if o["limit"] >= w["effective"]]
        if len(keep) == len(orders):
            return w | {"qty": qty, "kept": [o["id"] for o in orders]}
        orders = keep
    return None
