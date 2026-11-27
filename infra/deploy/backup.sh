#!/usr/bin/env bash
# Nightly Postgres backup on the server (installed by server-setup.sh).
set -euo pipefail
cd /srv/snap5
OUT=/srv/snap5-backups/snap5-$(date -u +%Y%m%dT%H%M%SZ).dump
docker compose -f infra/deploy/docker-compose.yml --env-file infra/deploy/.env.server \
  exec -T postgres pg_dump -U snap5_owner -d snap5 --format=custom --compress=9 > "$OUT"
chmod 600 "$OUT"
find /srv/snap5-backups -name 'snap5-*.dump' -mtime +14 -delete
echo "$(date -u) backup ok: $OUT ($(du -h "$OUT" | cut -f1))"
