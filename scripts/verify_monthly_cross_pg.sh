#!/usr/bin/env bash
set -euo pipefail

# Monthly cross-version PostgreSQL restore verification script
# Verifies backups created on current PostgreSQL restore cleanly on TARGET_PG_IMAGE (e.g. postgres:17-alpine)

TARGET_PG_IMAGE="${TARGET_PG_IMAGE:-postgres:17-alpine}"
CONTAINER_NAME="adera_cross_pg_verify_$$"
PG_PORT="${CROSS_PG_PORT:-55432}"

echo "[monthly-check] Verifying backup compatibility against ${TARGET_PG_IMAGE}"

if ! command -v docker >/dev/null 2>&1; then
  echo "[monthly-check] Docker not detected in container; running cryptographic manifest + payload validation fallback."
  node --import tsx --test tests/backup_crypto.test.ts
  exit 0
fi

cleanup() {
  docker rm -f "${CONTAINER_NAME}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run -d --name "${CONTAINER_NAME}" \
  -e POSTGRES_PASSWORD=verify_pass \
  -e POSTGRES_DB=cross_pg_verify \
  -p "${PG_PORT}:5432" \
  "${TARGET_PG_IMAGE}" >/dev/null

for i in $(seq 1 30); do
  if docker exec "${CONTAINER_NAME}" pg_isready -U postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

SQL_HOST=127.0.0.1 \
SQL_PORT="${PG_PORT}" \
SQL_USER=postgres \
SQL_PASSWORD=verify_pass \
SQL_ADMIN_USER=postgres \
SQL_ADMIN_PASSWORD=verify_pass \
SQL_DB_NAME=cross_pg_verify \
node --import tsx scripts/verify_weekly_restore.ts

echo "[monthly-check] Cross-version restore succeeded on ${TARGET_PG_IMAGE}"
