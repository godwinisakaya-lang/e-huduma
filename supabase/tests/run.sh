#!/usr/bin/env bash
# Runs every migration, then the SQL test suite, against a throwaway database.
# Usage: PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run.sh
set -euo pipefail
export PGOPTIONS="-c client_min_messages=warning"
cd "$(dirname "$0")/.."
DB=${TEST_DB:-ehuduma_test}
# Safety: this script creates/drops roles and a database. Never point it at a Supabase or production server.
n=$(psql -qtAX -d postgres -c "select count(*) from pg_namespace where nspname in ('auth','storage')") || { echo "Cannot connect to PostgreSQL" >&2; exit 1; }
if [ "$n" != "0" ]; then
  echo "Refusing to run: the target server has auth/storage schemas (looks like Supabase). Use a disposable PostgreSQL." >&2; exit 1
fi
psql -qX -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB" >/dev/null
for r in anon authenticated service_role authenticator; do psql -qX -d postgres -c "drop role if exists $r" >/dev/null 2>&1 || true; done
run() { psql -qtAX -v ON_ERROR_STOP=1 -d "$DB" -f "$1"; }
run tests/00_supabase_shim.sql
if [ "${WITH_LEGACY_DATA:-1}" = "1" ]; then
  run tests/legacy_original_schema.sql   # the ORIGINAL schema.sql, exactly as deployed before the upgrade
  run tests/01_legacy_fixture.sql
  start=2
else start=1; fi
for f in migrations/*.sql; do
  n=$(basename "$f" | cut -c13-14)
  if [ "$((10#$n))" -ge "$start" ]; then echo "migrate: $(basename "$f")"; run "$f"; fi
done
echo "re-run migrations (idempotency check)"
for f in migrations/*.sql; do run "$f" >/dev/null; done
for t in tests/1*.sql; do echo "test: $(basename "$t")"; run "$t"; done
echo "test: 20_concurrency.sh"; TEST_DB=$DB tests/20_concurrency.sh
echo "ALL DATABASE TESTS PASSED"
