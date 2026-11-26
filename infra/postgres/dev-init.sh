#!/usr/bin/env bash
# Local Postgres without Docker (Homebrew postgresql@16). Data lives in ./.data/postgres.
# Creates: snap5_owner (owns tables, runs migrations), snap5_app (API, RLS-enforced),
# snap5_worker (background jobs, least privilege). Dev-only passwords.
set -euo pipefail
PG=/opt/homebrew/opt/postgresql@16/bin
DATA=.data/postgres
if [ -d "$DATA" ]; then echo "$DATA already exists — skipping initdb"; exit 0; fi
mkdir -p .data
echo "snap5_owner_dev" > .data/pwfile
"$PG/initdb" -D "$DATA" -U snap5_owner --pwfile=.data/pwfile --auth-local=scram-sha-256 --auth-host=scram-sha-256 >/dev/null
rm .data/pwfile
"$PG/pg_ctl" -D "$DATA" -o "-p 5432 -k /tmp" -l .data/postgres.log start >/dev/null
export PGPASSWORD=snap5_owner_dev
"$PG/psql" -h localhost -U snap5_owner -d postgres -v ON_ERROR_STOP=1 -q <<'SQL'
CREATE DATABASE snap5;
CREATE ROLE snap5_app LOGIN PASSWORD 'snap5_app_dev' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
CREATE ROLE snap5_worker LOGIN PASSWORD 'snap5_worker_dev' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE snap5 TO snap5_app, snap5_worker;
SQL
"$PG/pg_ctl" -D "$DATA" stop >/dev/null
echo "Postgres initialised in $DATA. Start it with: pnpm postgres"
