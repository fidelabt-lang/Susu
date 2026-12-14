#!/usr/bin/env bash
set -euo pipefail

# One-command staging drill:
# 1. Verifies signed backup manifest & decrypts backup (if BACKUP_DIR & keys provided)
# 2. Restores into staging DB (if STAGING_SQL_DB_NAME provided)
# 3. Executes the complete automated test suite against the staging/verified environment

echo "[staging-drill] Starting one-command staging restoration and test drill..."

if [ -n "${BACKUP_DIR:-}" ] && [ -d "${BACKUP_DIR}" ] && [ -n "${MANIFEST_SIGNING_PUBLIC_KEY:-}" ] && [ -n "${BACKUP_PRIVATE_KEY_PEM:-}" ]; then
  echo "[staging-drill] Step 1: Verifying signed manifest & restoring latest encrypted backup..."
  node --import tsx scripts/verify_weekly_restore.ts
else
  echo "[staging-drill] Step 1: Running end-to-end backup encryption, forged-manifest rejection & restore tests..."
  node --import tsx --test tests/backup_crypto.test.ts
fi

echo "[staging-drill] Step 2: Running full automated application test suite..."
npm test

echo "[staging-drill] Staging drill completed cleanly."
