#!/usr/bin/env bash
# B09 · phases setup -> train on the rented machine (after recorder.py is running).
#   export NONCE=<12 chars from T0>      # never commit it
#   bash app/ai/train/run_train.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
HW="${HW_HOME:-$HOME/hw}"
PY="${PYTHON:-python3}"
: "${NONCE:?export NONCE first}"
mkdir -p "$HW/results/train" "$HW/logs"
export TOKENIZERS_PARALLELISM=false PYTHONHASHSEED=0

echo setup > "$HW/PHASE"
if [[ "${SKIP_PIP:-0}" != 1 ]]; then "$PY" -m pip install -q -r "$HERE/requirements-train.txt"; fi
"$PY" "$HERE/check_env.py"
"$PY" "$HERE/prepare_data.py"
# warm the model cache in setup so the train phase is pure training
"$PY" -c "from huggingface_hub import snapshot_download; snapshot_download('Qwen/Qwen3-VL-2B-Instruct')"

echo train > "$HW/PHASE"
CUDA_VISIBLE_DEVICES="${TRAIN_GPU:-0}" "$PY" "$HERE/train_lora.py" --max-minutes "${MAX_MINUTES:-40}" "$@" \
  2>&1 | tee "$HW/logs/train_stdout.log"
echo "train done · next: start serving (B10) then: echo eval > $HW/PHASE && bash $HERE/run_eval_val.sh"
