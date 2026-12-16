#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="$ROOT/bin"
RUN_DIR="${RUN_DIR:-$ROOT/run}"
LOG_DIR="${LOG_DIR:-$ROOT/logs}"
MODEL="${MODEL:-Qwen/Qwen3-VL-2B-Instruct}"
SERVED_MODEL_NAME="${SERVED_MODEL_NAME:-invoiceflow-vlm}"
ADAPTER_PATH="${ADAPTER_PATH:-}"
VLLM_BIN="${VLLM_BIN:-vllm}"
PYTHON="${PYTHON:-python3}"
PORT0="${PORT0:-8001}"
PORT1="${PORT1:-8002}"
HOST="${HOST:-127.0.0.1}"
GPU_MEMORY_UTILIZATION="${GPU_MEMORY_UTILIZATION:-0.90}"
MAX_MODEL_LEN="${MAX_MODEL_LEN:-8192}"

mkdir -p "$RUN_DIR" "$LOG_DIR"

usage() {
  cat <<USAGE
Usage:
  $0 start c1|c2|c3 [--adapter PATH|--baseline]
  $0 stop [c1|c2|c3]
  $0 status
  $0 kill-gpu 0|1

Environment: MODEL, ADAPTER_PATH (empty means baseline), VLLM_BIN,
             GPU_MEMORY_UTILIZATION, MAX_MODEL_LEN, PORT0, PORT1, HOST.
USAGE
}

pid_file() { printf '%s/vllm-gpu%s.pid' "$RUN_DIR" "$1"; }

is_running() {
  local f="$1" pid
  [[ -f "$f" ]] || return 1
  pid="$(cat "$f")"
  kill -0 "$pid" 2>/dev/null
}

stop_gpu() {
  local gpu="$1" f pid
  f="$(pid_file "$gpu")"
  if is_running "$f"; then
    pid="$(cat "$f")"
    kill -TERM "$pid" 2>/dev/null || true
    for _ in {1..30}; do
      kill -0 "$pid" 2>/dev/null || break
      sleep 1
    done
    kill -KILL "$pid" 2>/dev/null || true
    printf 'stopped gpu=%s pid=%s\n' "$gpu" "$pid"
  else
    printf 'not running gpu=%s\n' "$gpu"
  fi
  rm -f "$f"
}

start_gpu() {
  local gpu="$1" port="$2" max_seqs="$3" f log
  f="$(pid_file "$gpu")"
  if is_running "$f"; then
    printf 'already running gpu=%s pid=%s\n' "$gpu" "$(cat "$f")"
    return 0
  fi
  rm -f "$f"
  log="$LOG_DIR/vllm-gpu${gpu}.log"
  local -a args
  args=(serve "$MODEL" --host "$HOST" --port "$port"
        --served-model-name "$SERVED_MODEL_NAME"
        --gpu-memory-utilization "$GPU_MEMORY_UTILIZATION"
        --max-model-len "$MAX_MODEL_LEN"
        --max-num-seqs "$max_seqs"
        --enable-log-requests)
  if [[ -n "$ADAPTER_PATH" ]]; then
    [[ -d "$ADAPTER_PATH" ]] || { echo "Adapter directory missing: $ADAPTER_PATH" >&2; return 1; }
    args+=(--enable-lora --lora-modules "invoiceflow=$ADAPTER_PATH")
  fi
  echo "starting gpu=$gpu port=$port max_num_seqs=$max_seqs adapter=${ADAPTER_PATH:-baseline}"
  CUDA_VISIBLE_DEVICES="$gpu" nohup "$VLLM_BIN" "${args[@]}" >>"$log" 2>&1 </dev/null &
  echo "$!" > "$f"
  echo "pid=$(cat "$f") log=$log"
}

start_cluster() {
  local mode="$1" seqs=256
  shift
  while (($#)); do
    case "$1" in
      --adapter) [[ $# -ge 2 ]] || { usage >&2; exit 2; }; ADAPTER_PATH="$2"; shift 2 ;;
      --baseline) ADAPTER_PATH=""; shift ;;
      *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
  done
  case "$mode" in
    c1) seqs=1; stop_gpu 1 >/dev/null; start_gpu 0 "$PORT0" "$seqs" ;;
    c2) seqs="${C2_MAX_NUM_SEQS:-16}"; stop_gpu 1 >/dev/null; start_gpu 0 "$PORT0" "$seqs" ;;
    c3) seqs="${C3_MAX_NUM_SEQS:-256}"; start_gpu 0 "$PORT0" "$seqs"; start_gpu 1 "$PORT1" "$seqs" ;;
    *) echo "Unknown profile: $mode" >&2; usage >&2; exit 2 ;;
  esac
}

case "${1:-}" in
  start) (($# >= 2)) || { usage >&2; exit 2; }; mode="$2"; shift 2; start_cluster "$mode" "$@" ;;
  stop) stop_gpu 0; stop_gpu 1 ;;
  status)
    for gpu in 0 1; do
      f="$(pid_file "$gpu")"
      if is_running "$f"; then echo "gpu=$gpu running pid=$(cat "$f")"; else echo "gpu=$gpu stopped"; fi
    done ;;
  kill-gpu)
    [[ "${2:-}" == 0 || "${2:-}" == 1 ]] || { usage >&2; exit 2; }
    stop_gpu "$2" ;;
  *) usage; exit 2 ;;
esac
