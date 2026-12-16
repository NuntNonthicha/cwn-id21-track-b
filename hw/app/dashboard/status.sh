#!/usr/bin/env sh
# On the rented host: JSON snapshot for the dashboard (implementation: ai/loadgen/dashboard_status.py)
exec python3 "$(dirname "$0")/../ai/loadgen/dashboard_status.py" "$@"
