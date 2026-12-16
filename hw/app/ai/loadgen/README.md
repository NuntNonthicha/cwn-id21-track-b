# B11 · eval, serving load, failover, dashboard

Smoke checks may be wrapped in `timeout 120`; real runs must not be (one load level alone takes 70 s). Results default to `~/hw/results/{quality,serving}` on the GPU host; override with `HW_RESULTS`. The scripts only make requests to the NGINX endpoint (default `http://127.0.0.1:8080`). Set `AI_API_KEY` in the environment; never put it on a command line or in a result file.

## Hidden evaluation

At T0, copy only the instructor's `hidden_eval/` inputs and `manifest.csv` to the GPU host. Export the issued `NONCE` and set `STUDENT_TAG=hw-21b-2ogiw8`. `hidden_eval.py` verifies every input SHA-256, sorts ids using `sha256(f'{NONCE}:{id}')`, makes one request per id at concurrency 4, and runs baseline then trained without retries. It writes `baseline_predictions.jsonl` and `predictions.jsonl`; any missing/invalid response is retained with null answer and error. A one-time exclusive `eval_started.utc` marker captures T0 eval start; no restart/overwrite is permitted unless `--resume` is explicitly used. A results file over 50 MiB is gzip-compressed after close. If PHASE exists, it must contain `eval`.

```sh
export NONCE=... AI_API_KEY=... STUDENT_TAG=hw-21b-2ogiw8
python3 app/ai/loadgen/hidden_eval.py --hidden-dir ~/hw/hidden_eval
```

## Serving load and failover

`loadgen.py` implements the selected profile's concurrency ladder, 10 s warm-up plus 60 s measurement per level, closed-loop users, stream responses, a 60 s request timeout, exact raw schema, nearest-rank percentiles, and two consecutive SLO failures as the stop rule. It writes every request, including warm-up, to `loadgen_raw.jsonl` and reports `summary.json`. Run each profile separately after configuring the matching B10 cluster and NGINX config; the summary retains the other profiles' results across invocations. To test a short mock server, use `--levels 1 --warmup 1 --duration 2 --endpoint http://127.0.0.1:PORT --allow-short`.

```sh
python3 app/ai/loadgen/loadgen.py --config c1
python3 app/ai/loadgen/loadgen.py --config c2
python3 app/ai/loadgen/loadgen.py --config c3
python3 app/ai/loadgen/failover.py --adapter "$ADAPTER_PATH"
```

Failover starts the 90 s stream run, requests `cluster.sh kill-gpu 1` at t=30, keeps GPU 1 down through t=90, then starts c3 again. The timeline stores actual stop/restart UTC and the relevant NGINX error-log line(s); it checks observed stop time against ±1 s.

## Dashboard

`live_dashboard.py` (ported from the track A loadgen dashboard) follows README step 4. `agent` runs on the GPU host and serves `127.0.0.1:8765/state`: nvidia-smi of both GPUs, `train-log.csv`/`val-log.csv` (val_metric = acc_all %), `val_metrics.json`, hidden-eval progress per upstream (26 items per model), PHASE and the short sha of `~/evidence`. `dashboard` runs on the local machine through an SSH tunnel: a 1280×720 page with 4 panels, where panel 1 is a Playwright screenshot of the Vast.ai Instances page (your own storage state; email, balance and keys blurred before every capture). With `--capture` it saves `train_0001.jpg`… / `eval_0001.jpg`… every 20 s during `train`/`eval` and copies each frame to `~/evidence/evidence/live/timelapse/frames/` on the GPU host straight away with `scp`.

```sh
python3 app/ai/loadgen/live_dashboard.py agent                                   # GPU host
ssh -N -L 18765:127.0.0.1:8765 -p <port> root@<host> &                           # local
python3 app/ai/loadgen/live_dashboard.py dashboard --capture --storage-state ~/vast-state.json \
      --ssh-target root@<host> --ssh-port <port>                                 # local
python3 app/ai/loadgen/live_dashboard.py selftest                                # no GPU/Vast/ssh needed
```

On local machines without vLLM, use `--help` and `--allow-short` with a temporary mock OpenAI SSE server. A short run may not meet SLO; that is expected and is only a wiring smoke check.
