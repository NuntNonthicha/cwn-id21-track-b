# B11 · eval, serving load, failover, dashboard

All commands here are safe to invoke with `timeout 120`. Results default to `~/hw/results/{quality,serving}` on the GPU host; override with `HW_RESULTS`. The scripts only make requests to the NGINX endpoint (default `http://127.0.0.1:8080`). Set `AI_API_KEY` in the environment; never put it on a command line or in a result file.

## Hidden evaluation

At T0, copy only the instructor's `hidden_eval/` inputs and `manifest.csv` to the GPU host. Export the issued `NONCE` and set `STUDENT_TAG=hw-21b-2ogiw8`. `hidden_eval.py` verifies every input SHA-256, sorts ids using `sha256(f'{NONCE}:{id}')`, makes one request per id at concurrency 4, and runs baseline then trained without retries. It writes `baseline_predictions.jsonl` and `predictions.jsonl`; any missing/invalid response is retained with null answer and error. A one-time exclusive `eval_started.utc` marker captures T0 eval start; no restart/overwrite is permitted unless `--resume` is explicitly used. A results file over 50 MiB is gzip-compressed after close. If PHASE exists, it must contain `eval`.

```sh
export NONCE=... AI_API_KEY=... STUDENT_TAG=hw-21b-2ogiw8
timeout 120 python3 app/ai/loadgen/hidden_eval.py --hidden-dir ~/hw/hidden_eval
```

## Serving load and failover

`loadgen.py` implements the selected profile's concurrency ladder, 10 s warm-up plus 60 s measurement per level, closed-loop users, stream responses, a 60 s request timeout, exact raw schema, nearest-rank percentiles, and two consecutive SLO failures as the stop rule. It writes every request, including warm-up, to `loadgen_raw.jsonl` and reports `summary.json`. Run each profile separately after configuring the matching B10 cluster and NGINX config; the summary retains the other profiles' results across invocations. To test a short mock server, use `--levels 1 --warmup 1 --duration 2 --endpoint http://127.0.0.1:PORT --allow-short`.

```sh
timeout 120 python3 app/ai/loadgen/loadgen.py --config c1
timeout 120 python3 app/ai/loadgen/loadgen.py --config c2
timeout 120 python3 app/ai/loadgen/loadgen.py --config c3
timeout 120 python3 app/ai/loadgen/failover.py --adapter "$ADAPTER_PATH"
```

Failover starts the 90 s stream run, requests `cluster.sh kill-gpu 1` at t=30, keeps GPU 1 down through t=90, then starts c3 again. The timeline stores actual stop/restart UTC and the relevant NGINX error-log line(s); it checks observed stop time against ±1 s.

## Dashboard

`dashboard_status.py` polls the train/validation CSVs, hidden prediction JSONL, `nvidia-smi`, PHASE and evidence commit into an atomically refreshed JSON snapshot (26 hidden items per model). Supply a sanitized instance JSON snapshot for Vast.ai label/id/rate. Serve `dashboard.html` on the local machine and point its `?data=/status.json` at that snapshot. `dashboard_capture.py` uses Playwright to capture 1280×720 JPEG quality 70 every 20 s, names frames by phase, and can run until interrupted. Example: `timeout 120 python3 app/ai/loadgen/dashboard_capture.py --url http://127.0.0.1:3431/dashboard.html --out ~/evidence/evidence/live/timelapse/frames --phase eval --count 3`.

On local machines without vLLM, use `--help` and `--allow-short` with a temporary mock OpenAI SSE server. A short run may not meet SLO; that is expected and is only a wiring smoke check.
