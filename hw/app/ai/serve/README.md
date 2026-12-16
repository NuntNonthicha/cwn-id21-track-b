# InvoiceFlow GPU serving

Serving assets for Track B: `Qwen/Qwen3-VL-2B-Instruct` with one vLLM OpenAI-compatible server per GPU, behind the provided NGINX configs.

## Start the replicas

Run from this directory on the rented GPU machine after installing a vLLM build compatible with Qwen3-VL and setting up the model/adapter files:

```sh
./cluster.sh start c1 --adapter /path/to/adapter   # GPU 0 / :8001 / max-num-seqs=1
./cluster.sh start c2 --adapter /path/to/adapter   # GPU 0 / :8001 / continuous batching
./cluster.sh start c3 --adapter /path/to/adapter   # GPU 0 + GPU 1 / :8001 + :8002
./cluster.sh start c3 --baseline                   # no LoRA adapter
./cluster.sh kill-gpu 1
./cluster.sh stop
```

`MODEL` selects the base model (default `Qwen/Qwen3-VL-2B-Instruct`). `ADAPTER_PATH` may be set instead of `--adapter`; omit it or use `--baseline` for baseline inference. The LoRA is served under the name `invoiceflow`, so clients select it with model name `invoiceflow`. The default served base name is `invoiceflow-vlm`. vLLM accepts `temperature`, `max_tokens`, `logprobs`, and `top_logprobs` in OpenAI-compatible completion requests; the homework invoice request uses temperature 0, max_tokens 256, logprobs true, and top_logprobs 1. Keep the same base model and prompt for baseline and adapter comparisons.

Defaults: GPU 0 is explicitly launched with `CUDA_VISIBLE_DEVICES=0`; GPU 1 with `CUDA_VISIBLE_DEVICES=1`. c1 uses `--max-num-seqs 1`, c2 defaults to 16 (`C2_MAX_NUM_SEQS` can change it, minimum 2), and c3 defaults to 256 (`C3_MAX_NUM_SEQS` can change it). Both replicas use `--gpu-memory-utilization 0.90`; tune `GPU_MEMORY_UTILIZATION` and `MAX_MODEL_LEN` to the actual GPU memory and workload. Process logs and PID files go to `logs/` and `run/`.

## NGINX

Use `nginx_c1.conf` for c1, `nginx_c2.conf` for c2, and `nginx.conf` for c3. Each listens on 8080, uses the required pipe-delimited `hw` log format, `least_conn`, `proxy_buffering off`, `client_max_body_size 32m`, and `proxy_next_upstream error timeout non_idempotent`. A committed config contains only `__AI_API_KEY__`; at machine startup render a private config by replacing that token from the `AI_API_KEY` environment variable, then start/reload NGINX with the rendered file. Do not commit the rendered file. NGINX `$upstream_addr` can contain multiple peers after retries; `bin/resolve_upstream.py` converts a CSV/retry list into ordered GPU groups.

Example key substitution (writes a private runtime config under `run/`):

```sh
AI_API_KEY="$AI_API_KEY" ./bin/render_nginx.py nginx.conf run/nginx.conf
nginx -p "$PWD" -c run/nginx.conf
```

The renderer also replaces `__SERVING_DIR__` with `$HW_RESULTS/serving` (default `~/hw/results/serving`), so `nginx_access.log` and `nginx_error.log` are written straight into the results folder the recorder watches, as the homework requires (never write them elsewhere and copy them in). Keep `HW_RESULTS` the same for every profile so the log stays one continuous file.

Run the same command with `nginx_c1.conf` or `nginx_c2.conf` for those profiles. Set the deployed NGINX `log_format` tag to the assigned tag if this package is reused for a different machine.

## Runtime compatibility

Install vLLM and Transformers from a mutually compatible release that supports Qwen3-VL; verify the selected wheel/image on the rented GPU before downloading model weights. Some older PyTorch images pin Transformers versions that cannot load Qwen3-VL, while newer Transformers majors may not be supported by every vLLM release. The launcher intentionally uses the installed `vllm` command and leaves environment/image selection to the deployment setup. Confirm `vllm serve --help` exposes `--enable-lora`, `--lora-modules`, and `--max-num-seqs` for the selected build.
