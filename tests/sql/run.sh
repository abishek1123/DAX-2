#!/usr/bin/env bash
# Apply every migration to a fresh Postgres database, then run tests/sql/*.test.sql.
# Needs a local Postgres you can reach with psql (PGHOST/PGUSER etc). Usage: tests/sql/run.sh [pattern]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="dax_test_$$"
createdb "$DB"
trap 'dropdb --if-exists "$DB"' EXIT
P=(psql -X -q -v ON_ERROR_STOP=1 -d "$DB")
"${P[@]}" -f tests/sql/supabase_stub.sql >/dev/null
for f in supabase/migrations/*.sql; do "${P[@]}" -f "$f" >/dev/null || { echo "FAILED applying $f"; exit 1; }; done
"${P[@]}" -c "grant execute on function public.test_login(uuid), public.test_logout() to public" >/dev/null
echo "migrations ok"
fail=0
for t in tests/sql/*${1:-}*.test.sql; do
  if out=$("${P[@]}" -f "$t" 2>&1); then echo "pass  $t"; else echo "FAIL  $t"; echo "$out" | tail -5; fail=1; fi
done
exit $fail
