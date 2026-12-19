#!/usr/bin/env python3
"""M3 · Baseline (no adapter) and trained (LoRA) on our validation split (50) -> val_predictions.jsonl

Phase: `eval`.  Schema = README "schema ของ predictions.jsonl" + `truth`.

Modes
  http  (official, default): POST {endpoint}/v1/chat/completions via NGINX (127.0.0.1:8080),
        4 concurrent, 1 request per item, timeout 60 s, NO retries.  request_id / x_upstream are
        copied from the X-Request-Id / X-Upstream response headers.
  local (fallback when serving is not up yet): HF transformers greedy decode on GPU;
        request_id = null, x_upstream = "local-hf".

Same prompt, image_size (common.prepare_image_bytes), temperature 0, max_tokens 256 for both models.

  python eval_val.py                                   # both models over http
  python eval_val.py --models baseline=invoiceflow-vlm,trained=invoiceflow   # names from ai/serve/cluster.sh
  python eval_val.py --mode local
  python eval_val.py --recompute ~/hw/results/train/val_predictions.jsonl   # verify + metrics only
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import threading
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402

DEFAULT_MODELS = os.environ.get("VAL_MODELS", f"baseline={C.SERVED_BASE_NAME},trained={C.SERVED_LORA_NAME}")


def load_val() -> list[dict]:
    from prepare_data import load_split_checked

    out = []
    for r in load_split_checked("validation"):
        jpeg = C.prepare_image_bytes(r["image"])
        size = C.image_from_bytes(jpeg).size
        if not C.image_conforms(*size):  # same image_size as training / serving-image.json
            raise SystemExit(f"{r['id']}: resized image {size} does not match image_size {C.IMAGE_SIZE}")
        out.append({"id": r["id"], "jpeg": jpeg, "truth": C.truth_answer(C.gt_fields(r["ground_truth"]))})
    return out


def make_line(label: str, item: dict, *, request_id, x_upstream, t_send, t_recv, status, text, token_lps,
              completion_tokens, error) -> dict:
    glp = C.gross_logprobs(text, token_lps) if text is not None else []
    answer = None
    if error is None:
        answer = C.parse_answer(text, glp)
        if answer is None:
            error = "unparseable JSON"
        elif not token_lps:
            error, answer = "no logprobs", None
    return {
        "tag": C.TAG, "id": item["id"], "model": label, "request_id": request_id, "x_upstream": x_upstream,
        "t_send": t_send, "t_recv": t_recv, "status": status,
        "raw": {"text": text, "logprobs": glp, "completion_tokens": completion_tokens},
        "answer": answer, "truth": item["truth"], "error": error,
    }


# --------------------------------------------------------------------------- http
def call_http(endpoint: str, api_key: str, served: str, item: dict, timeout: float) -> dict:
    body = json.dumps(C.request_body(served, item["jpeg"])).encode()
    req = urllib.request.Request(endpoint.rstrip("/") + "/v1/chat/completions", data=body, method="POST",
                                 headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key}",
                                          "X-Item-Id": item["id"], "X-Item-Filename": f"{item['id']}.jpg", "X-Item-Attempt": "1"})
    t_send = C.utc_now_iso()
    rid = ups = None
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status, rid, ups = resp.status, resp.headers.get("X-Request-Id"), resp.headers.get("X-Upstream")
            data = json.loads(resp.read())
        ch = data["choices"][0]
        text = ch["message"]["content"]
        lps = [{"token": t["token"], "logprob": t["logprob"]} for t in ((ch.get("logprobs") or {}).get("content") or [])]
        ntok = (data.get("usage") or {}).get("completion_tokens", len(lps))
        return dict(request_id=rid, x_upstream=ups, t_send=t_send, t_recv=C.utc_now_iso(), status=status, text=text,
                    token_lps=lps, completion_tokens=ntok, error=None if status == 200 else f"http {status}")
    except urllib.error.HTTPError as e:
        return dict(request_id=e.headers.get("X-Request-Id"), x_upstream=e.headers.get("X-Upstream"), t_send=t_send,
                    t_recv=C.utc_now_iso(), status=e.code, text=None, token_lps=[], completion_tokens=0, error=f"http {e.code}")
    except Exception as e:  # timeout / connection error -> status 0
        return dict(request_id=rid, x_upstream=ups, t_send=t_send, t_recv=C.utc_now_iso(), status=0, text=None,
                    token_lps=[], completion_tokens=0, error=f"{type(e).__name__}: {e}"[:300])


def run_http(label: str, served: str, items: list[dict], args, out_f, lock) -> list[dict]:
    lines = []
    with ThreadPoolExecutor(max_workers=args.concurrency) as ex:
        futs = {ex.submit(call_http, args.endpoint, args.api_key, served, it, args.timeout): it for it in items}
        for fut in as_completed(futs):
            line = make_line(label, futs[fut], **fut.result())
            with lock:
                out_f.write(json.dumps(line, ensure_ascii=False) + "\n")
                out_f.flush()
            lines.append(line)
            print(f"[{label}] {len(lines)}/{len(items)} {line['id']} status={line['status']} err={line['error']}", flush=True)
    return lines


# --------------------------------------------------------------------------- local
def run_local(items: list[dict], args, out_f) -> dict[str, list[dict]]:
    import tarfile
    import tempfile

    import torch
    from peft import PeftModel
    from transformers import AutoModelForImageTextToText, AutoProcessor

    from train_lora import Encoder, generate_texts

    if not torch.cuda.is_available() and os.environ.get("ALLOW_CPU") != "1":
        # never fall back to CPU silently: on the rented box that burns the budget and fails K4
        raise SystemExit("no CUDA GPU visible (torch.cuda.is_available() is False) - fix torch/driver, or ALLOW_CPU=1")
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    processor = AutoProcessor.from_pretrained(C.BASE_MODEL)
    enc = Encoder(processor)
    model = AutoModelForImageTextToText.from_pretrained(
        C.BASE_MODEL, dtype=torch.bfloat16).to(device).eval()
    adapter = Path(args.adapter).expanduser()
    if adapter.suffix == ".gz":
        tmp = Path(tempfile.mkdtemp(prefix="adapter_"))
        with tarfile.open(adapter) as tf:
            tf.extractall(tmp, filter="data")
        adapter = tmp / "adapter"
    res: dict[str, list[dict]] = {}
    labels = [lbl for lbl, _ in parse_models(args.models)]
    for label in labels:
        if label == "trained":
            model = PeftModel.from_pretrained(model, str(adapter)).eval()
        lines = []
        for i in range(0, len(items), args.local_batch):
            chunk = items[i: i + args.local_batch]
            t_send = C.utc_now_iso()
            outs = generate_texts(model, enc, [x["jpeg"] for x in chunk], device, C.MAX_TOKENS)
            t_recv = C.utc_now_iso()
            for it, (text, lps, ntok) in zip(chunk, outs):
                line = make_line(label, it, request_id=None, x_upstream="local-hf", t_send=t_send, t_recv=t_recv,
                                 status=200, text=text, token_lps=lps, completion_tokens=ntok, error=None)
                out_f.write(json.dumps(line, ensure_ascii=False) + "\n")
                out_f.flush()
                lines.append(line)
            print(f"[{label}] {len(lines)}/{len(items)}", flush=True)
        res[label] = lines
    return res


# --------------------------------------------------------------------------- report
def parse_models(spec: str) -> list[tuple[str, str]]:
    out = []
    for part in spec.split(","):
        label, _, served = part.partition("=")
        if label not in ("baseline", "trained"):
            raise SystemExit(f"model label must be baseline|trained, got {label!r}")
        out.append((label, served))
    return out


def report(by_model: dict[str, list[dict]], out_json: Path | None) -> dict:
    summary = {}
    for label, lines in by_model.items():
        m = C.compute_metrics(lines)
        m["errors"] = sum(1 for l in lines if l["error"])
        summary[label] = m
    if "baseline" in summary and "trained" in summary:
        summary["delta_acc_all"] = round(summary["trained"]["acc_all"] - summary["baseline"]["acc_all"], 1)
    print("\n| model | n | acc_invoice_no | acc_invoice_date | acc_gross | **acc_all** | errors |\n|---|---|---|---|---|---|---|")
    for label in ("baseline", "trained"):
        if label in summary:
            m = summary[label]
            print(f"| {label} | {m['n']} | {m['acc_invoice_no']} | {m['acc_invoice_date']} | {m['acc_gross']} | **{m['acc_all']}** | {m['errors']} |")
    if "delta_acc_all" in summary:
        print(f"\nacc_all trained − baseline = {summary['delta_acc_all']}")
    if out_json:
        out_json.write_text(json.dumps({"tag": C.TAG, "split": "validation", **summary}, indent=2) + "\n")
        card = C.RESULTS_DIR / "model-card.json"
        if card.is_file() and "baseline" in summary and "trained" in summary:
            mc = json.loads(card.read_text())
            mc["validation"] = {"n": summary["trained"]["n"], "baseline_acc_all": summary["baseline"]["acc_all"],
                                "trained_acc_all": summary["trained"]["acc_all"],
                                "delta_acc_all": summary["delta_acc_all"], "image_size": C.IMAGE_SIZE,
                                "source": "val_predictions.jsonl"}
            card.write_text(json.dumps(mc, indent=2, ensure_ascii=False) + "\n")
    return summary


def recompute(path: Path) -> None:
    """Re-derive answer from raw for every line (M3b) and recompute metrics (M4a)."""
    by_model: dict[str, list[dict]] = {}
    bad = 0
    seen = set()
    for n, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        l = json.loads(raw)
        key = (l["model"], l["id"])
        if key in seen:
            print(f"line {n}: duplicate {key}")
            bad += 1
        seen.add(key)
        if l["error"] is None:
            again = C.parse_answer(l["raw"]["text"], l["raw"]["logprobs"])
            if again != l["answer"] or not l["raw"]["logprobs"]:
                print(f"line {n}: answer not reproducible from raw ({l['id']})")
                bad += 1
        elif l["answer"] is not None:
            print(f"line {n}: error line with non-null answer")
            bad += 1
        by_model.setdefault(l["model"], []).append(l)
    report(by_model, None)
    print(f"\nconsistency problems: {bad}")
    sys.exit(1 if bad else 0)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["http", "local"], default="http")
    ap.add_argument("--models", default=DEFAULT_MODELS, help="label=served_model_name,… (labels: baseline, trained)")
    ap.add_argument("--endpoint", default=os.environ.get("EVAL_ENDPOINT", "http://127.0.0.1:8080"))
    ap.add_argument("--api-key", default=os.environ.get("AI_API_KEY", ""))
    ap.add_argument("--concurrency", type=int, default=4)
    ap.add_argument("--timeout", type=float, default=60.0)
    ap.add_argument("--adapter", default=str(C.WEIGHTS_DIR / "adapter.tar.gz"))
    ap.add_argument("--local-batch", type=int, default=8)
    ap.add_argument("--out", default=str(C.RESULTS_DIR / "val_predictions.jsonl"))
    ap.add_argument("--recompute", default="")
    args = ap.parse_args()
    if args.recompute:
        recompute(Path(args.recompute).expanduser())
        return

    items = load_val()
    out = Path(args.out).expanduser()
    out.parent.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    with open(out, "w", encoding="utf-8") as f:
        if args.mode == "http":
            if not args.api_key:
                raise SystemExit("AI_API_KEY (or --api-key) is required for http mode")
            lock = threading.Lock()
            by_model = {label: run_http(label, served, items, args, f, lock) for label, served in parse_models(args.models)}
        else:
            by_model = run_local(items, args, f)
    print(f"\nwrote {out} in {time.time() - t0:.0f}s")
    report(by_model, C.RESULTS_DIR / "val_metrics.json")


if __name__ == "__main__":
    main()
