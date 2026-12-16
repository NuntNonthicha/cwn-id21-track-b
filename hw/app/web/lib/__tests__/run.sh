#!/usr/bin/env bash
# B04 unit tests (Node >= 22.6 type stripping, no extra deps).
#   bash web/lib/__tests__/run.sh            → BUG_MODE=0, all must pass
#   BUG_MODE=1 bash web/lib/__tests__/run.sh → exactly 3 fail: TC-R1-2 · TC-R2-2 · G6 P+n=200
set -euo pipefail
cd "$(dirname "$0")"
exec node --no-warnings --experimental-strip-types --test ./*.test.mts
