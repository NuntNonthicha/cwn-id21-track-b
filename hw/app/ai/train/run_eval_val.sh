#!/usr/bin/env bash
# B09 · phase eval: baseline + trained on validation through NGINX (127.0.0.1:8080).
#   export AI_API_KEY=...   VAL_MODELS="baseline=<base served name>,trained=<lora name>"
#   bash app/ai/train/run_eval_val.sh            # http (official)
#   MODE=local bash app/ai/train/run_eval_val.sh # fallback: HF on GPU, no NGINX
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HW="${HW_HOME:-$HOME/hw}"
PY="${PYTHON:-python3}"
echo eval > "$HW/PHASE"
"$PY" "$HERE/eval_val.py" --mode "${MODE:-http}" "$@"
"$PY" "$HERE/eval_val.py" --recompute "$HW/results/train/val_predictions.jsonl"
"$PY" "$HERE/verify_results.py" --dir "$HW/results/train"
