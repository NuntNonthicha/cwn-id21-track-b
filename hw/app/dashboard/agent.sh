#!/usr/bin/env sh
# On the rented host: JSON of nvidia-smi + train logs + eval progress (implementation: ai/loadgen/live_dashboard.py agent)
exec python3 "$(dirname "$0")/../ai/loadgen/live_dashboard.py" agent "$@"
