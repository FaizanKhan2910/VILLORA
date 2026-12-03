# Villora backend (FastAPI + MongoDB)

## 1. Start MongoDB (pick one)
**A. Docker Desktop**
    open -a Docker                                   # start the daemon; wait for the whale icon to stop animating
    until docker info >/dev/null 2>&1; do sleep 2; done; echo docker ready
    docker start villora-mongo 2>/dev/null || docker run -d --name villora-mongo -p 27017:27017 mongo:7
**B. Homebrew (no Docker)**
    brew tap mongodb/brew && brew install mongodb-community@7.0 mongosh
    brew services start mongodb-community@7.0
**C. Atlas**
    cp .env.example .env    # set MONGO_URI=mongodb+srv://... and allow your IP in Atlas > Network Access
Check it is up: `nc -z localhost 27017 && echo open` or `mongosh --eval 'db.runCommand({ping:1})'`
No replica set is needed: the app never uses multi-document transactions.

## 2. Install, seed, run
    python -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    python scripts/seed.py                          # idempotent: 150 households, 10 products, 5 suppliers, 1 open pool
    uvicorn app.main:app --reload --port 8000       # API at http://localhost:8000/api , docs at /docs
    python scripts/golden_path.py                   # must be green before every push (uses a separate 'villora_golden' db)

## 3. Try a Buy
    curl -s localhost:8000/api/pools/1 | python -m json.tool          # total_qty 0, households 0
    curl -s -X POST localhost:8000/api/pools/1/orders -H 'content-type: application/json' \
         -d '{"household_id": 7, "qty": 3}' | python -m json.tool      # total_qty 3, households 1
    curl -s -X POST localhost:8000/api/pools/1/orders -H 'content-type: application/json' \
         -d '{"household_id": 7, "qty": 3}'                            # 409: household already has an order in this pool
    curl -s localhost:8000/api/ledger/verify                           # {"ok": true, ...}
Check in the shell: `mongosh villora --eval 'db.orders.find()'`

## How the rules are enforced
- One order per family per pool: unique index `orders(pool_id, household_id)`; a duplicate returns 409.
- Basket total is never stored; `GET /api/pools/{id}` sums `qty` over held/charged orders with `$match` + `$group`.
- Each order holds its own `hold`, `charged` and `refunded`, so every write is a single-document atomic update.
- Ledger: unique indexes on `seq` and `prev`. Concurrent appends that collide retry, so the hash chain never forks.

Frontend: add to web/vite.config.ts   server: { proxy: { '/api': 'http://localhost:8000' } }
Env (shell or .env): MONGO_URI (default mongodb://localhost:27017), MONGO_DB (default villora), GOLDEN_DB (default villora_golden), CORS (default http://localhost:5173), DEV=1 enables /api/dev/reset
