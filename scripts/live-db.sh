#!/usr/bin/env bash
# Starts a throwaway local Postgres with every migration applied (no seed), for trying live mode
# (Better Auth + the real database) without Supabase. Prints the DATABASE_URL to use. Stop it with: scripts/live-db.sh stop
set -euo pipefail
if [ "$(id -u)" = 0 ] && id postgres >/dev/null 2>&1; then exec runuser -u postgres -- bash "$(readlink -f "$0")" "$@"; fi
cd "$(dirname "$0")/.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DIR=${LIVE_DB_DIR:-/tmp/occur-live-db}; PORT=${PORT:-54330}
if [ "${1:-}" = stop ]; then "$PGBIN/pg_ctl" -D "$DIR" stop -m immediate 2>/dev/null || true; rm -rf "$DIR"; exit 0; fi
rm -rf "$DIR"; mkdir -p "$DIR"
"$PGBIN/initdb" -D "$DIR" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
P="psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$P -f supabase/tests/_local_shim.sql
for f in supabase/migrations/*.sql; do $P -f "$f" >/dev/null; done
echo "postgres://postgres@localhost/postgres?host=$DIR&port=$PORT"
