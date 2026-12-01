#!/usr/bin/env bash
# Spins up a throwaway local Postgres, applies every migration, seeds, and runs the RLS tests.
set -euo pipefail
if [ "$(id -u)" = 0 ] && id postgres >/dev/null 2>&1; then exec runuser -u postgres -- bash "$(readlink -f "$0")" "$@"; fi
cd "$(dirname "$0")/.."
PGBIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1)
DIR=$(mktemp -d); PORT=${PORT:-54329}
trap '"$PGBIN/pg_ctl" -D "$DIR" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
"$PGBIN/initdb" -D "$DIR" -U postgres -A trust >/dev/null
"$PGBIN/pg_ctl" -D "$DIR" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
P="psql -h $DIR -p $PORT -U postgres -d postgres -v ON_ERROR_STOP=1 -q"
$P -f supabase/tests/_local_shim.sql
for f in supabase/migrations/*.sql; do echo "migrate $f"; $P -f "$f"; done
$P -f supabase/seed.sql
$P -t -f supabase/tests/rls_isolation_test.sql 2>&1 | sed -n "s/^psql:[^ ]* NOTICE:  /  /p; /PASSED/p; /ERROR/p"
$P -t -f supabase/tests/modules_rls_test.sql 2>&1 | sed -n "s/^psql:[^ ]* NOTICE:  /  /p; /PASSED/p; /ERROR/p"
$P -t -f supabase/tests/features_test.sql 2>&1 | sed -n "s/^psql:[^ ]* NOTICE:  /  /p; /PASSED/p; /ERROR/p"
