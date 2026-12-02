# Villora backend (FastAPI + SQLite)
    python -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    uvicorn app.main:app --reload --port 8000       # API at http://localhost:8000/api , docs at /docs
    python scripts/golden_path.py                   # must be green before every push
Frontend: add to web/vite.config.ts   server: { proxy: { '/api': 'http://localhost:8000' } }
Env: DB_PATH (default villora.db), CORS (default http://localhost:5173), DEV=1 enables /api/dev/reset
