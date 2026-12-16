#!/usr/bin/env sh
# On the local machine: capture the dashboard 1280x720 JPEG q70 every 20 s (implementation: ai/loadgen/dashboard_capture.py · page: ai/loadgen/dashboard.html)
exec python3 "$(dirname "$0")/../ai/loadgen/dashboard_capture.py" "$@"
