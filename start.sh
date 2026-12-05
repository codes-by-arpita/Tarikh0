#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
export TARIKH0_RULES_PATH="$ROOT_DIR/config/rules/odisha_rules_v2026_12.yaml"

if [ "${1:-}" = "--reset-db" ]; then
  echo "[i] Resetting SQLite database ($ROOT_DIR/backend-java/data/tarikh0.db*)..."
  rm -f "$ROOT_DIR"/backend-java/data/tarikh0.db*
fi

UVICORN_BIN="$ROOT_DIR/ml-service-python/.venv/bin/uvicorn"
if [ ! -x "$UVICORN_BIN" ]; then
  echo "[!] Missing $UVICORN_BIN. Create venv and run: pip install -r ml-service-python/requirements.txt" >&2
  exit 1
fi

echo "[i] Starting FastAPI sidecar (:8000)..."
(cd "$ROOT_DIR/ml-service-python" && "$UVICORN_BIN" app.main:app --host 127.0.0.1 --port 8000) &
ML_PID=$!

echo "[i] Starting Spring Boot gateway (:8080)..."
if [ -x "$ROOT_DIR/backend-java/mvnw" ]; then
  (cd "$ROOT_DIR/backend-java" && ./mvnw spring-boot:run) &
elif command -v mvn >/dev/null 2>&1; then
  (cd "$ROOT_DIR/backend-java" && mvn spring-boot:run) &
else
  echo "[!] Neither backend-java/mvnw nor mvn found on PATH." >&2
  exit 1
fi
BE_PID=$!

echo "[i] Starting React PWA (:5173)..."
(cd "$ROOT_DIR/frontend" && npm run dev -- --port 5173) &
FE_PID=$!

trap 'kill "$ML_PID" "$BE_PID" "$FE_PID" 2>/dev/null || true' EXIT INT TERM
wait
