#!/usr/bin/env bash
# Restore drill: restore the latest (or given) backup into a scratch database,
# then prove it is usable AND still secure:
#   1. table row counts match the live database
#   2. migrations journal matches
#   3. row-level security is still enforced for the app role
# Never restores over the live database.
set -euo pipefail
: "${DATABASE_URL_OWNER:?set DATABASE_URL_OWNER}"
PG=${PG_BIN:-/opt/homebrew/opt/postgresql@16/bin}
FILE=${1:-$(ls -t .data/backups/*.dump | head -1)}
SCRATCH=snap5_restore_drill
BASE=${DATABASE_URL_OWNER%/*}
"$PG/psql" "$BASE/postgres" -q -c "DROP DATABASE IF EXISTS $SCRATCH" -c "CREATE DATABASE $SCRATCH"
"$PG/pg_restore" --no-owner --no-privileges --dbname="$BASE/$SCRATCH" "$FILE"
# Grants are environment-specific (--no-privileges); re-apply them the same way migrations do.
"$PG/psql" "$BASE/$SCRATCH" -q -v ON_ERROR_STOP=1 <<'SQL'
GRANT USAGE ON SCHEMA public, app TO snap5_app, snap5_worker;
GRANT CONNECT ON DATABASE snap5_restore_drill TO snap5_app, snap5_worker;
SQL
"$PG/psql" "$BASE/$SCRATCH" -q -f infra/backup/regrant.sql
TABLES="users workspaces workspace_members events albums photos event_members invites audit_log subscriptions invoices themes theme_media"
fail=0
for t in $TABLES; do
  a=$("$PG/psql" "$DATABASE_URL_OWNER" -tAc "select count(*) from $t"); b=$("$PG/psql" "$BASE/$SCRATCH" -tAc "select count(*) from $t")
  printf "%-18s live=%-6s restored=%-6s %s\n" "$t" "$a" "$b" "$([ "$a" = "$b" ] && echo ok || echo MISMATCH)"; [ "$a" = "$b" ] || fail=1
done
m1=$("$PG/psql" "$DATABASE_URL_OWNER" -tAc "select count(*) from drizzle.__drizzle_migrations"); m2=$("$PG/psql" "$BASE/$SCRATCH" -tAc "select count(*) from drizzle.__drizzle_migrations")
echo "migrations       live=$m1 restored=$m2"; [ "$m1" = "$m2" ] || fail=1
# RLS still enforced: the app role with no user context sees nothing.
APPURL=$(echo "$BASE/$SCRATCH" | sed -E 's#//[^:]+:[^@]+@#//snap5_app:'"${APP_DB_PASSWORD:-snap5_app_dev}"'@#')
n=$("$PG/psql" "$APPURL" -tAc "select count(*) from photos"); echo "RLS check: app role sees $n photos without a session (expect 0)"; [ "$n" = "0" ] || fail=1
d=$("$PG/psql" "$APPURL" -tAc "delete from audit_log" 2>&1 || true); echo "RLS check: app role delete → ${d:0:40}"; echo "$d" | grep -q "permission denied" || fail=1
"$PG/psql" "$BASE/postgres" -q -c "DROP DATABASE $SCRATCH"
[ $fail = 0 ] && echo "RESTORE DRILL PASSED ($FILE)" || { echo "RESTORE DRILL FAILED"; exit 1; }
