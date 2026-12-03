#!/usr/bin/env bash
# Run backend (FastAPI :8000) and frontend (Vite :5173) together for local dev.
set -euo pipefail
cd "$(dirname "$0")"

cleanup() { kill 0 2>/dev/null || true; }
trap cleanup EXIT INT TERM

echo "→ backend  http://localhost:8000"
( cd backend && uv run uvicorn app.main:app --reload --port 8000 ) &

echo "→ frontend http://localhost:5173"
( cd frontend && npm run dev ) &

wait
