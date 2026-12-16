# ai/eval

Entry points kept here to match the required repository layout. Each script only calls the existing implementation named in its header, so the code that runs on the GPU host is not duplicated.

| Script | Runs |
|---|---|
| `eval_hidden.sh` | C2 · hidden set → results/quality/{baseline_,}predictions.jsonl (implementation: ai/loadgen/hidden_eval.py) |
| `eval_val.sh` | M3 · validation → results/train/val_predictions.jsonl (implementation: ai/train/eval_val.py) |
