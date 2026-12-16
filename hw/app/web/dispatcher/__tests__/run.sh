#!/usr/bin/env bash
# B06 Dispatcher tests (Node >= 22.6 type stripping, no extra deps).
#   bash web/dispatcher/__tests__/run.sh                 → unit tests (G4 · G5 · telemetry · AI client)
#   INTEGRATION=1 bash web/dispatcher/__tests__/run.sh   → + PostgreSQL tests in a throwaway postgres:16-alpine
#                                                          container (SKIP LOCKED pick, V9 data-seq, V10 retries)
#   DISPATCHER_TEST_DATABASE_URL=postgres://… run.sh     → + PostgreSQL tests against an existing EMPTY database
set -euo pipefail
cd "$(dirname "$0")"
NODE=(node --no-warnings --experimental-strip-types --import ./resolve-ts.mjs --test --test-concurrency=1)

if [[ "${INTEGRATION:-0}" == "1" && -z "${DISPATCHER_TEST_DATABASE_URL:-}" ]]; then
  NAME="invoiceflow-b06-testdb-$$"
  trap 'docker rm -f "$NAME" >/dev/null 2>&1 || true' EXIT
  # host port chosen by Docker (avoids clashing with other agents' test databases)
  docker run -d --rm --name "$NAME" -e POSTGRES_PASSWORD=t -e POSTGRES_USER=t -e POSTGRES_DB=t \
    -p "127.0.0.1::5432" postgres:16-alpine >/dev/null
  PORT="$(docker port "$NAME" 5432/tcp | head -1 | sed 's/.*://')"
  for _ in $(seq 1 60); do docker exec "$NAME" pg_isready -U t -d t -h 127.0.0.1 >/dev/null 2>&1 && break; sleep 1; done
  sleep 1
  docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -U t -d t < ../../db/schema.sql
  docker exec -i "$NAME" psql -q -v ON_ERROR_STOP=1 -U t -d t < ../../db/seed.sql
  export DISPATCHER_TEST_DATABASE_URL="postgres://t:t@127.0.0.1:${PORT}/t"
fi

"${NODE[@]}" ./*.test.mts
