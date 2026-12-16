#!/usr/bin/env sh
# On the local machine: Live Training Dashboard 1280x720 + capture every 20 s + scp to the rented host (implementation: ai/loadgen/live_dashboard.py dashboard)
exec python3 "$(dirname "$0")/../ai/loadgen/live_dashboard.py" dashboard "$@"
