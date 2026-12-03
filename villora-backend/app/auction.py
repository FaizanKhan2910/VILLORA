import json


def canon(d):
    return json.dumps(d, sort_keys=True, separators=(",", ":"), default=str)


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
