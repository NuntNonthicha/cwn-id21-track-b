#!/usr/bin/env sh
# C2 · hidden set → results/quality/{baseline_,}predictions.jsonl (implementation: ai/loadgen/hidden_eval.py)
exec python3 "$(dirname "$0")/../loadgen/hidden_eval.py" "$@"
