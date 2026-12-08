#!/usr/bin/env bash
# Logical backup of the Snapbase database (custom format, compressed).
# Prod: run from a scheduled job with DATABASE_URL_OWNER from the secrets
# manager, then copy the file to a SEPARATE, versioned, private bucket with
# retention (e.g. 35 daily / 12 monthly). Photos live in R2; enable R2 bucket
# versioning/replication separately — this script covers the database.
set -euo pipefail
: "${DATABASE_URL_OWNER:?set DATABASE_URL_OWNER}"
PG=${PG_BIN:-/opt/homebrew/opt/postgresql@16/bin}
OUT=${1:-.data/backups/snap5-$(date -u +%Y%m%dT%H%M%SZ).dump}
mkdir -p "$(dirname "$OUT")"
"$PG/pg_dump" --format=custom --compress=9 --no-owner --no-privileges --dbname="$DATABASE_URL_OWNER" --file="$OUT"
sha256sum "$OUT" 2>/dev/null || shasum -a 256 "$OUT"
echo "backup written: $OUT ($(du -h "$OUT" | cut -f1))"
