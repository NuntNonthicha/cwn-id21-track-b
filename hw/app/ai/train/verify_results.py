#!/usr/bin/env python3
"""B09 completion check (stdlib only). Run after run_train.sh + run_eval_val.sh:
    python3 app/ai/train/verify_results.py [--dir ~/hw/results/train] [--pre]
--pre checks only what exists before GPU work (split.json, DATA-CARD.md, prompt.md, train-config.json).
Exit 0 = all checks pass; prints one line per check."""
from __future__ import annotations

import argparse
import csv
import json
import sys
import tarfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402

PRE = ["split.json", "DATA-CARD.md", "prompt.md", "train-config.json", "serving-image.json"]
POST = ["train-log.csv", "val-log.csv", "curves.png", "model-card.json", "weights/adapter.tar.gz",
        "val_predictions.jsonl"]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=str(C.RESULTS_DIR))
    ap.add_argument("--pre", action="store_true", help="only the pre-GPU files")
    a = ap.parse_args()
    d = Path(a.dir).expanduser()
    fails: list[str] = []

    def check(ok: bool, msg: str) -> None:
        print(("PASS " if ok else "FAIL ") + msg)
        if not ok:
            fails.append(msg)

    for f in PRE + ([] if a.pre else POST):
        check((d / f).is_file() and (d / f).stat().st_size > 0, f"exists {f}")
    if (d / "split.json").is_file():
        s = json.loads((d / "split.json").read_text())
        check(len(s.get("train", [])) == 425 and len(s.get("val", [])) == 50, "split.json train 425 / val 50")
        check("test" not in s, "split.json has no test split")
        tr = {e["sha256"] for e in s.get("train", [])}
        va = {e["sha256"] for e in s.get("val", [])}
        check(not (tr & va), "train/val image overlap = 0")
    if (d / "train-config.json").is_file():
        c = json.loads((d / "train-config.json").read_text())
        check(c.get("base_model") == C.BASE_MODEL and c.get("method") == "lora", "base model + lora")
        check(c.get("seed") == C.EXPECTED_SEED, f"seed {c.get('seed')} == NONCE seed {C.EXPECTED_SEED}")
        check(c.get("gpus") in (1, 2), f"gpus recorded ({c.get('gpus')})")
        check(c.get("image_size") == C.IMAGE_SIZE, f"image_size {c.get('image_size')} == common.IMAGE_SIZE")
        check(str(c.get("versions", {}).get("transformers", "")).startswith("5."), "transformers v5")
        check(c.get("time_budget_minutes", 99) <= 40, "time budget <= 40 min")
        if a.pre:
            print(f"INFO seed_source = {c.get('seed_source')!r} (seed_verified_from_nonce={c.get('seed_verified_from_nonce')}; "
                  "required true in the full check)")
        else:
            check(c.get("seed_source") == "sha256(NONCE)[:8]" and c.get("seed_verified_from_nonce") is True,
                  f"seed derived from NONCE (seed_source={c.get('seed_source')!r})")
            check(c.get("status") == "done" and c.get("selected_checkpoint"), "training finished + checkpoint selected")
    if (d / "serving-image.json").is_file():
        si = json.loads((d / "serving-image.json").read_text())
        check(si.get("image_size") == C.IMAGE_SIZE, f"serving-image.json image_size {si.get('image_size')} == {C.IMAGE_SIZE}")
        vec_ok = all(list(C.target_size(*v["in"])) == v["out"] for v in si.get("test_vectors", [])) and si.get("test_vectors")
        check(bool(vec_ok), "serving-image.json test_vectors reproduce common.target_size")
        cluster = Path(__file__).resolve().parent.parent / "serve" / "cluster.sh"
        if cluster.is_file():
            txt = cluster.read_text()
            m = si.get("models", {})
            check(f'--lora-modules "{m.get("trained")}=' in txt and f'SERVED_MODEL_NAME:-{m.get("baseline")}' in txt,
                  f"model names match ai/serve/cluster.sh (baseline={m.get('baseline')}, trained={m.get('trained')})")
    if a.pre:
        return 1 if fails else 0

    for name in ("train-log.csv", "val-log.csv"):
        p = d / name
        if p.is_file():
            rows = list(csv.DictReader(p.open(encoding="utf-8")))
            check(bool(rows) and {"ts_utc", "tag"} <= set(rows[0]) and all(r["tag"] == C.TAG for r in rows),
                  f"{name}: {len(rows)} rows, ts_utc+tag columns")
            if name == "train-log.csv" and rows:
                from datetime import datetime
                t = [datetime.fromisoformat(r["ts_utc"].replace("Z", "+00:00")) for r in rows]
                mins = (t[-1] - t[0]).total_seconds() / 60
                check(mins <= 40, f"train span {mins:.1f} min <= 40")
    p = d / "weights/adapter.tar.gz"
    if p.is_file():
        with tarfile.open(p) as tf:
            names = tf.getnames()
        check(any(n.endswith("adapter_config.json") for n in names) and any("adapter_model" in n for n in names),
              "adapter.tar.gz has adapter_config.json + weights")
    p = d / "val_predictions.jsonl"
    if p.is_file():
        rows = [json.loads(x) for x in p.read_text().splitlines() if x.strip()]
        labels = {}
        for r in rows:
            labels.setdefault(r.get("model_label") or r.get("label") or r.get("model"), set()).add(r.get("id"))
        for lab in ("baseline", "trained"):
            got = labels.get(lab, set())
            check(len(got) == 50 and all(str(i).startswith("val_") for i in got), f"val_predictions {lab}: {len(got)}/50 val ids")
    p = d / "model-card.json"
    if p.is_file():
        mc = json.loads(p.read_text())
        val = mc.get("validation", {})
        sizes = {mc.get("image_size"), mc.get("serving", {}).get("image_size"), val.get("image_size")}
        check(sizes == {C.IMAGE_SIZE}, f"model-card image_size train/serving/validation = {sizes} (one value)")
        check("baseline_acc_all" in val and "trained_acc_all" in val,
              f"model-card.json validation acc_all baseline={val.get('baseline_acc_all')} trained={val.get('trained_acc_all')}")
    print(f"{'OK' if not fails else 'NOT OK'} · {len(fails)} failing check(s) · dir {d}")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
