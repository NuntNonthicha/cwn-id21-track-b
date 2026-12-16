#!/usr/bin/env sh
# M3 · validation → results/train/val_predictions.jsonl (implementation: ai/train/eval_val.py)
exec python3 "$(dirname "$0")/../train/eval_val.py" "$@"
