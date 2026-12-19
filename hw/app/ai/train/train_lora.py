#!/usr/bin/env python3
"""M2 · LoRA on Qwen/Qwen3-VL-2B-Instruct, 1 GPU, self-stops before --max-minutes (default 40).

Phase: `train`.  Writes LIVE into ~/hw/results/train/:
  train-config.json  (rewritten at end with selected_checkpoint)
  train-log.csv      tag,ts_utc,step,epoch,train_loss,lr,gpu_mem_mb      (1 row / optimizer step)
  val-log.csv        tag,ts_utc,epoch,step,val_loss,val_metric           (1 row / epoch, val_metric = acc_all %)
  curves.png · model-card.json · weights/adapter.tar.gz
Checkpoints per epoch go to ~/hw/work/ckpt/ (not results).  Selection uses validation only.

Time budget: the deadline is measured from process start.  After the first optimizer steps and
after every eval the plan is re-estimated; training stops early so that the last eval and the
packaging always finish before the deadline.
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import os
import random
import shutil
import sys
import tarfile
import time
from pathlib import Path

T_PROCESS_START = time.time()
sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402

TRAIN_LOG_HEADER = ["tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"]
VAL_LOG_HEADER = ["tag", "ts_utc", "epoch", "step", "val_loss", "val_metric"]
# explicit names (vLLM-friendly). In Qwen3-VL these exist only in model.language_model;
# the vision tower uses attn.qkv / attn.proj / mlp.linear_fc1/2, so it stays frozen (checked at startup).
LORA_TARGET = ["q_proj", "k_proj", "v_proj", "o_proj", "gate_proj", "up_proj", "down_proj"]


def parse_args():
    ap = argparse.ArgumentParser()
    ap.add_argument("--max-minutes", type=float, default=40.0, help="self-stop budget from process start")
    ap.add_argument("--reserve-seconds", type=float, default=150.0, help="kept free for final save/pack/plots")
    ap.add_argument("--epochs", type=int, default=3)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--micro-batch", type=int, default=2)
    ap.add_argument("--grad-accum", type=int, default=4)
    ap.add_argument("--lora-rank", type=int, default=16)
    ap.add_argument("--lora-alpha", type=int, default=32)
    ap.add_argument("--lora-dropout", type=float, default=0.05)
    ap.add_argument("--warmup-steps", type=int, default=5)
    ap.add_argument("--eval-batch", type=int, default=8)
    ap.add_argument("--num-workers", type=int, default=4)
    ap.add_argument("--min-free-gb", type=float, default=25.0)
    ap.add_argument("--attn", default="sdpa")
    # smoke-test knobs (CPU dry runs only; never used for the real run)
    ap.add_argument("--smoke", action="store_true")
    ap.add_argument("--plan-only", action="store_true",
                    help="write the planned train-config.json (no torch, no download) and exit")
    ap.add_argument("--limit-train", type=int, default=0)
    ap.add_argument("--limit-val", type=int, default=0)
    ap.add_argument("--image-size-override", type=int, default=0)
    ap.add_argument("--max-new-tokens", type=int, default=C.MAX_TOKENS)
    a = ap.parse_args()
    if a.plan_only and a.smoke:
        ap.error("--plan-only and --smoke are exclusive")
    if not a.smoke and (a.limit_train or a.limit_val or a.image_size_override or a.max_new_tokens != C.MAX_TOKENS):
        ap.error("--limit-*/--image-size-override/--max-new-tokens are only allowed with --smoke")
    return a


# --------------------------------------------------------------------------- utils
def check_disk(min_free_gb: float) -> dict:
    paths = {"hw_home": C.HW_HOME, "hf_cache": Path(os.environ.get("HF_HOME", "~/.cache/huggingface")).expanduser()}
    out = {}
    for name, p in paths.items():
        p.mkdir(parents=True, exist_ok=True)
        free = shutil.disk_usage(p).free / 2**30
        out[name] = round(free, 1)
        if free < min_free_gb:
            raise SystemExit(f"disk check failed: {p} has {free:.1f} GB free < {min_free_gb} GB")
    print(f"[disk] free GB {out}", flush=True)
    return out


def seed_everything(seed: int) -> None:
    import numpy as np
    import torch
    from transformers import set_seed

    random.seed(seed)
    np.random.seed(seed % 2**32)
    torch.manual_seed(seed)
    torch.cuda.manual_seed_all(seed)
    set_seed(seed)


def build_config(args, seed: int, long_edge: int, wh: tuple[int, int], n_train: int, n_val: int,
                 steps_per_epoch: int, versions: dict, device_name, disk: dict, status: str) -> dict:
    """train-config.json content (shared by the real run and --plan-only)."""
    return {
        "tag": C.TAG,
        "base_model": C.BASE_MODEL,
        "method": "lora",
        "seed": seed,
        "epochs": args.epochs,
        "epochs_planned": args.epochs,
        "batch_size": args.micro_batch * args.grad_accum,
        "micro_batch_size": args.micro_batch,
        "grad_accum_steps": args.grad_accum,
        "learning_rate": args.lr,
        "lr_schedule": f"linear warmup {args.warmup_steps} steps + cosine to 10%",
        "optimizer": "AdamW (wd 0)",
        "image_size": long_edge,
        "image_resize": f"longest edge {long_edge}, each side rounded to multiple of {C.IMAGE_MULTIPLE}, RGB BICUBIC, JPEG q{C.JPEG_QUALITY}; 2481x3508 -> {wh[0]}x{wh[1]}",
        "lora_rank": args.lora_rank,
        "lora_alpha": args.lora_alpha,
        "lora_dropout": args.lora_dropout,
        "lora_target_modules": LORA_TARGET,
        "gpus": 1,
        "gpu_mode": "single GPU (cuda:0), no DDP",
        "precision": "bf16 base + fp32 LoRA, autocast bf16",
        "gradient_checkpointing": True,
        "max_tokens": C.MAX_TOKENS,
        "temperature": C.TEMPERATURE,
        "train_items": n_train,
        "val_items": n_val,
        "steps_per_epoch": steps_per_epoch,
        "time_budget_minutes": args.max_minutes,
        "selection_rule": "highest val acc_all, tie -> lower val_loss (validation split only)",
        "selected_checkpoint": None,
        "dataset": {"repo": C.DATASET_REPO, "revision": C.DATASET_REVISION, "splits_used": ["train", "validation"]},
        "versions": versions,
        "device": device_name,
        "disk_free_gb": disk,
        "smoke": args.smoke,
        "status": status,
    }


def lib_versions() -> dict:
    import importlib.metadata as md

    out = {}
    for p in ("torch", "torchvision", "transformers", "peft", "accelerate", "huggingface_hub", "tokenizers", "pillow"):
        try:
            out[p] = md.version(p)
        except md.PackageNotFoundError:
            out[p] = None
    return out


class CsvLog:
    def __init__(self, path: Path, header: list[str]):
        self.f = open(path, "w", newline="", encoding="utf-8")
        self.w = csv.writer(self.f)
        self.w.writerow(header)
        self.f.flush()

    def row(self, values: list) -> None:
        self.w.writerow(values)
        self.f.flush()
        os.fsync(self.f.fileno())


def fmt_epoch(e: float) -> str:
    return str(int(round(e))) if abs(e - round(e)) < 1e-9 else f"{e:.4f}"


def deterministic_tar(src_dir: Path, out: Path, arcname: str = "adapter") -> None:
    def norm(ti: tarfile.TarInfo) -> tarfile.TarInfo:
        ti.uid = ti.gid = 0
        ti.uname = ti.gname = ""
        ti.mtime = 0
        return ti

    with tarfile.open(out, "w:gz", compresslevel=6) as tf:
        tf.add(src_dir, arcname=arcname, recursive=False, filter=norm)
        for p in sorted(src_dir.rglob("*")):
            tf.add(p, arcname=f"{arcname}/{p.relative_to(src_dir).as_posix()}", recursive=False, filter=norm)


# --------------------------------------------------------------------------- data
class Encoder:
    """Turns (jpeg, target) into model tensors exactly like inference: prompt via chat template
    with add_generation_prompt, answer = target + <|im_end|> tokenised separately."""

    def __init__(self, processor):
        self.p = processor
        self.tok = processor.tokenizer
        self.prompt_text = processor.apply_chat_template(C.chat_messages(None), tokenize=False, add_generation_prompt=True)
        self.im_end = "<|im_end|>"

    def encode_train(self, jpeg: bytes, target: str) -> dict:
        import torch

        img = C.image_from_bytes(jpeg)
        ans_ids = self.tok(target + self.im_end, add_special_tokens=False)["input_ids"]
        full = self.p(text=[self.prompt_text + target + self.im_end], images=[img], return_tensors="pt")
        ids = full["input_ids"][0]
        n = ids.shape[0]
        if ids[n - len(ans_ids):].tolist() != ans_ids:
            raise RuntimeError("prompt/answer tokenisation boundary mismatch")
        labels = ids.clone()
        labels[: n - len(ans_ids)] = -100
        full["labels"] = labels.unsqueeze(0)
        return dict(full)

    def collate_train(self, batch: list[dict]) -> dict:
        import torch

        pad_id = self.tok.pad_token_id if self.tok.pad_token_id is not None else self.tok.eos_token_id
        seq_keys = [k for k, v in batch[0].items() if v.dim() == 2 and v.shape[0] == 1 and v.shape[1] == batch[0]["input_ids"].shape[1]]
        maxlen = max(b["input_ids"].shape[1] for b in batch)
        out = {}
        for k in seq_keys:
            fill = pad_id if k == "input_ids" else (-100 if k == "labels" else 0)
            rows = []
            for b in batch:
                v = b[k][0]
                pad = torch.full((maxlen - v.shape[0],), fill, dtype=v.dtype)
                rows.append(torch.cat([v, pad]))
            out[k] = torch.stack(rows)
        for k in batch[0]:
            if k not in seq_keys:
                out[k] = torch.cat([b[k] for b in batch], dim=0)
        return out

    def encode_gen(self, jpegs: list[bytes]) -> dict:
        imgs = [C.image_from_bytes(j) for j in jpegs]
        old = self.tok.padding_side
        self.tok.padding_side = "left"
        try:
            enc = self.p(text=[self.prompt_text] * len(imgs), images=imgs, return_tensors="pt", padding=True)
        finally:
            self.tok.padding_side = old
        return dict(enc)


class TrainSet:
    def __init__(self, items: list[dict], enc: Encoder):
        self.items, self.enc = items, enc

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        it = self.items[i]
        return self.enc.encode_train(it["jpeg"], it["target"])


def load_items(split: str, limit: int, long_edge: int) -> list[dict]:
    from prepare_data import load_split_checked

    rows = load_split_checked(split)
    if limit:
        rows = rows[:limit]
    items = []
    for r in rows:
        f = C.gt_fields(r["ground_truth"])
        items.append({"id": r["id"], "jpeg": C.prepare_image_bytes(r["image"], long_edge=long_edge),
                      "target": C.target_text(f), "truth": C.truth_answer(f)})
    return items


# --------------------------------------------------------------------------- eval
def to_device(batch: dict, device):
    return {k: (v.to(device) if hasattr(v, "to") else v) for k, v in batch.items()}


def generate_texts(model, enc: Encoder, jpegs: list[bytes], device, max_new_tokens: int) -> list[tuple[str, list[dict], int]]:
    """Greedy decode. Returns [(text, token_logprobs[{token, logprob}], completion_tokens)]."""
    import torch

    batch = to_device(enc.encode_gen(jpegs), device)
    with torch.no_grad():
        out = model.generate(**batch, max_new_tokens=max_new_tokens, do_sample=False, temperature=None, top_p=None, use_cache=True,
                             top_k=None, output_logits=True, return_dict_in_generate=True)
    prompt_len = batch["input_ids"].shape[1]
    seqs = out.sequences[:, prompt_len:]
    logits = torch.stack(out.logits, dim=1).float()  # (b, steps, vocab)
    eos_ids = set(model.generation_config.eos_token_id if isinstance(model.generation_config.eos_token_id, list)
                  else [model.generation_config.eos_token_id])
    pad_id = enc.tok.pad_token_id
    res = []
    for b in range(seqs.shape[0]):
        toks, lps = [], []
        for t in range(seqs.shape[1]):
            tid = int(seqs[b, t])
            if tid in eos_ids or (pad_id is not None and tid == pad_id):
                break
            lp = torch.log_softmax(logits[b, t], dim=-1)[tid].item()
            toks.append(tid)
            lps.append({"token": enc.tok.decode([tid]), "logprob": round(lp, 6)})
        text = enc.tok.decode(toks, skip_special_tokens=True)
        res.append((text, lps, len(toks)))
    return res


def evaluate(model, enc: Encoder, val_items: list[dict], device, args) -> dict:
    import torch

    model.eval()
    t0 = time.time()
    losses = []
    with torch.no_grad():
        for i in range(0, len(val_items), args.micro_batch):
            chunk = val_items[i: i + args.micro_batch]
            batch = enc.collate_train([enc.encode_train(it["jpeg"], it["target"]) for it in chunk])
            with torch.autocast(device_type=device.type, dtype=torch.bfloat16, enabled=device.type == "cuda"):
                loss = model(**to_device(batch, device)).loss
            losses.append((loss.item(), len(chunk)))
    val_loss = sum(l * n for l, n in losses) / sum(n for _, n in losses)
    rows = []
    for i in range(0, len(val_items), args.eval_batch):
        chunk = val_items[i: i + args.eval_batch]
        for it, (text, lps, ntok) in zip(chunk, generate_texts(model, enc, [x["jpeg"] for x in chunk], device, args.max_new_tokens)):
            glp = C.gross_logprobs(text, lps)
            rows.append({"id": it["id"], "text": text, "completion_tokens": ntok,
                         "answer": C.parse_answer(text, glp), "truth": it["truth"]})
    m = C.compute_metrics(rows)
    model.train()
    return {"val_loss": val_loss, "metrics": m, "rows": rows, "seconds": time.time() - t0}


# --------------------------------------------------------------------------- plots / cards
def plot_curves(train_csv: Path, val_csv: Path, out: Path) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    def read(p):
        with open(p, newline="") as f:
            return list(csv.DictReader(f))

    tr, va = read(train_csv), read(val_csv)
    fig, ax = plt.subplots(figsize=(9, 5), dpi=110)
    if tr:
        ep = [float(r["epoch"]) for r in tr]
        loss = [float(r["train_loss"]) for r in tr]
        ax.plot(ep, loss, color="#9db4d6", lw=1, label="train_loss (per step)")
        k = max(1, len(loss) // 25)
        sm = [sum(loss[max(0, i - k + 1): i + 1]) / len(loss[max(0, i - k + 1): i + 1]) for i in range(len(loss))]
        ax.plot(ep, sm, color="#1f4e8c", lw=2, label=f"train_loss (moving avg {k})")
    if va:
        ax.plot([float(r["epoch"]) for r in va], [float(r["val_loss"]) for r in va], "o-", color="#c0392b", lw=2, label="val_loss")
    ax.set_xlabel("epoch")
    ax.set_ylabel("loss")
    ax.grid(alpha=0.3)
    ax2 = ax.twinx()
    if va:
        ax2.plot([float(r["epoch"]) for r in va], [float(r["val_metric"]) for r in va], "s--", color="#27ae60", lw=2, label="val acc_all (%)")
        for r in va:
            ax2.annotate(r["val_metric"], (float(r["epoch"]), float(r["val_metric"])), textcoords="offset points", xytext=(0, 6),
                         ha="center", fontsize=8, color="#27ae60")
    ax2.set_ylabel("val acc_all (%)")
    ax2.set_ylim(0, 105)
    h1, l1 = ax.get_legend_handles_labels()
    h2, l2 = ax2.get_legend_handles_labels()
    ax.legend(h1 + h2, l1 + l2, loc="center right", fontsize=8)
    ax.set_title(f"{C.TAG} · Qwen3-VL-2B + LoRA · train/val curves")
    fig.tight_layout()
    fig.savefig(out)
    plt.close(fig)


def write_json(path: Path, obj: dict) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    tmp.replace(path)


# --------------------------------------------------------------------------- main

def pinned_versions() -> dict:
    """Versions pinned in requirements-train.txt (used by --plan-only before the env exists)."""
    out = {}
    for line in (Path(__file__).with_name("requirements-train.txt")).read_text().splitlines():
        line = line.split("#", 1)[0].strip()
        if "==" in line:
            k, v = line.split("==", 1)
            out[k.strip()] = v.strip()
    return out


def seed_fields(nonce: str | None, seed: int) -> dict:
    """Provenance of the seed. Only a run with NONCE set may claim seed_verified_from_nonce."""
    if nonce:
        return {"seed_source": "sha256(NONCE)[:8]", "seed_verified_from_nonce": True,
                "seed_check": f"sha256(NONCE)[:8] = {seed} == EXPECTED_SEED {C.EXPECTED_SEED}; NONCE prefix == tag {C.TAG}"}
    return {"seed_source": "pending: NONCE not available on this machine",
            "seed_verified_from_nonce": False,
            "seed_check": f"placeholder = EXPECTED_SEED {C.EXPECTED_SEED} (REQUIREMENTS.md); run_train.sh refuses to start "
                          "without NONCE and common.get_nonce_and_seed aborts unless sha256(NONCE)[:8] == EXPECTED_SEED"}


def write_plan(args) -> None:
    """--plan-only: planned config without torch. Seed = NONCE-derived if NONCE is set, else EXPECTED_SEED."""
    nonce, seed = C.get_nonce_and_seed(required=False)
    long_edge = C.IMAGE_SIZE
    n_train, n_val = C.EXPECTED_COUNTS["train"], C.EXPECTED_COUNTS["validation"]
    steps_per_epoch = math.ceil(math.ceil(n_train / args.micro_batch) / args.grad_accum)
    C.RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    cfg = build_config(args, seed, long_edge, C.target_size(2481, 3508, long_edge), n_train, n_val, steps_per_epoch,
                       pinned_versions(), None, {}, status="planned")
    cfg.update(seed_fields(nonce, seed))
    write_json(C.RESULTS_DIR / "train-config.json", cfg)
    write_json(C.RESULTS_DIR / "serving-image.json", C.image_contract(long_edge))
    print(json.dumps({"train-config.json": str(C.RESULTS_DIR / "train-config.json"), "seed": seed,
                      "steps_per_epoch": steps_per_epoch, "image": C.target_size(2481, 3508, long_edge)}))


def main() -> None:
    args = parse_args()
    if args.plan_only:
        return write_plan(args)
    nonce, seed = C.get_nonce_and_seed(required=not args.smoke)
    deadline = T_PROCESS_START + args.max_minutes * 60
    long_edge = args.image_size_override or C.IMAGE_SIZE
    C.RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    C.WEIGHTS_DIR.mkdir(parents=True, exist_ok=True)
    ckpt_root = C.WORK_DIR / "ckpt"
    if ckpt_root.exists():
        shutil.rmtree(ckpt_root)
    ckpt_root.mkdir(parents=True)
    disk = check_disk(args.min_free_gb if not args.smoke else 1.0)

    import torch
    from peft import LoraConfig, get_peft_model
    from transformers import AutoModelForImageTextToText, AutoProcessor

    seed_everything(seed)
    if not torch.cuda.is_available() and os.environ.get("ALLOW_CPU") != "1":
        # never fall back to CPU silently: on the rented box that burns the budget and fails K4
        raise SystemExit("no CUDA GPU visible (torch.cuda.is_available() is False) - fix torch/driver, or ALLOW_CPU=1")
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    if device.type == "cuda":
        torch.backends.cuda.matmul.allow_tf32 = True

    train_items = load_items("train", args.limit_train, long_edge)
    val_items = load_items("validation", args.limit_val, long_edge)
    print(f"[data] train {len(train_items)} · val {len(val_items)} · image {C.target_size(2481, 3508, long_edge)}", flush=True)

    processor = AutoProcessor.from_pretrained(C.BASE_MODEL)
    model = AutoModelForImageTextToText.from_pretrained(
        C.BASE_MODEL, dtype=torch.bfloat16, attn_implementation=args.attn)  # LoRA weights stay fp32 (peft autocast_adapter_dtype)
    model.to(device)
    model.config.use_cache = False
    model.gradient_checkpointing_enable(gradient_checkpointing_kwargs={"use_reentrant": False})
    model.enable_input_require_grads()
    lcfg = LoraConfig(r=args.lora_rank, lora_alpha=args.lora_alpha, lora_dropout=args.lora_dropout, bias="none",
                      target_modules=LORA_TARGET, task_type="CAUSAL_LM")
    model = get_peft_model(model, lcfg)
    lora_mods = [n for n, _ in model.named_modules() if n.endswith(".lora_A")]
    outside = [n for n in lora_mods if ".language_model." not in n]
    if not lora_mods or outside:
        raise SystemExit(f"LoRA placement unexpected: {len(lora_mods)} modules, outside language_model: {outside[:3]}")
    print(f"[lora] {len(lora_mods)} LoRA modules, all inside language_model", flush=True)
    n_train = sum(p.numel() for p in model.parameters() if p.requires_grad)
    n_all = sum(p.numel() for p in model.parameters())
    print(f"[lora] trainable {n_train:,} / {n_all:,} ({100 * n_train / n_all:.2f}%)", flush=True)

    enc = Encoder(processor)
    # sanity: the processor must not resize our image again (same pixels as vLLM)
    probe = processor(text=[enc.prompt_text], images=[C.image_from_bytes(train_items[0]["jpeg"])], return_tensors="pt")
    w, h = C.image_from_bytes(train_items[0]["jpeg"]).size
    grid = probe["image_grid_thw"][0].tolist()
    if grid[1] * 16 != h or grid[2] * 16 != w:
        raise SystemExit(f"processor resized image {w}x{h} -> grid {grid}; fix image_size rule")
    print(f"[image] {w}x{h} grid_thw={grid} visual_tokens={grid[0] * grid[1] * grid[2] // 4} prompt_tokens={probe['input_ids'].shape[1]}", flush=True)

    g = torch.Generator()
    g.manual_seed(seed)
    loader = torch.utils.data.DataLoader(
        TrainSet(train_items, enc), batch_size=args.micro_batch, shuffle=True, generator=g, drop_last=False,
        num_workers=args.num_workers, collate_fn=enc.collate_train, persistent_workers=args.num_workers > 0,
        worker_init_fn=lambda wid: random.seed(seed + wid))
    micro_per_epoch = len(loader)
    steps_per_epoch = math.ceil(micro_per_epoch / args.grad_accum)
    plan = {"total_steps": steps_per_epoch * args.epochs}

    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=args.lr, weight_decay=0.0, betas=(0.9, 0.999))

    def lr_at(step: int) -> float:  # step = optimizer steps already done
        if step < args.warmup_steps:
            return args.lr * (step + 1) / args.warmup_steps
        total = max(plan["total_steps"], step + 1)
        prog = min(1.0, (step - args.warmup_steps) / max(1, total - args.warmup_steps))
        return args.lr * (0.1 + 0.9 * 0.5 * (1 + math.cos(math.pi * prog)))

    config = build_config(args, seed, long_edge, (w, h), len(train_items), len(val_items), steps_per_epoch,
                          lib_versions(), torch.cuda.get_device_name(0) if device.type == "cuda" else "cpu",
                          disk, status="running")
    config.update(seed_fields(nonce, seed))
    cfg_path = C.RESULTS_DIR / "train-config.json"
    write_json(cfg_path, config)
    write_json(C.RESULTS_DIR / "serving-image.json", C.image_contract(long_edge))

    tlog = CsvLog(C.RESULTS_DIR / "train-log.csv", TRAIN_LOG_HEADER)
    vlog = CsvLog(C.RESULTS_DIR / "val-log.csv", VAL_LOG_HEADER)
    curves = C.RESULTS_DIR / "curves.png"

    est = {"step": None, "eval": 180.0 * max(1, len(val_items)) / 50}
    step_times: list[float] = []
    evals: list[dict] = []
    step = 0
    stop_reason = "planned epochs done"
    t_train0 = time.time()

    def replan():
        if est["step"] is None:
            return
        left = deadline - time.time() - args.reserve_seconds
        best = None
        for e in range(1, args.epochs + 1):
            need = (e * steps_per_epoch - step) * est["step"] + (e - len(evals)) * est["eval"]
            if e * steps_per_epoch >= step and need <= left:
                best = e
        if best is None:  # not even the current epoch fits: shorten it
            plan["total_steps"] = step + max(0, int((left - est["eval"]) / est["step"]))
        else:
            plan["total_steps"] = best * steps_per_epoch
        print(f"[plan] step≈{est['step']:.1f}s eval≈{est['eval']:.0f}s left={left:.0f}s -> total_steps={plan['total_steps']}", flush=True)

    def run_eval(epoch_val: float, name: str):
        r = evaluate(model, enc, val_items, device, args)
        est["eval"] = r["seconds"]
        m = r["metrics"]
        vlog.row([C.TAG, C.utc_now_iso(), fmt_epoch(epoch_val), step, f"{r['val_loss']:.6f}", f"{m['acc_all']:.1f}"])
        d = ckpt_root / name
        model.save_pretrained(d)
        with open(C.WORK_DIR / f"val_gen_{name}.jsonl", "w", encoding="utf-8") as f:
            for row in r["rows"]:
                f.write(json.dumps(row, ensure_ascii=False) + "\n")
        evals.append({"name": name, "epoch": epoch_val, "step": step, "val_loss": r["val_loss"], **m, "seconds": round(r["seconds"], 1)})
        print(f"[eval] {name} epoch={fmt_epoch(epoch_val)} val_loss={r['val_loss']:.4f} acc_all={m['acc_all']} "
              f"no={m['acc_invoice_no']} date={m['acc_invoice_date']} gross={m['acc_gross']} ({r['seconds']:.0f}s)", flush=True)
        try:
            plot_curves(C.RESULTS_DIR / "train-log.csv", C.RESULTS_DIR / "val-log.csv", curves)
        except Exception as e:  # plotting must never kill training
            print(f"[warn] curves: {e}", flush=True)

    model.train()
    done = False
    for epoch in range(args.epochs):
        micro_in_step, loss_acc, ts_step = 0, [], time.time()
        if device.type == "cuda":
            torch.cuda.reset_peak_memory_stats()
        for mi, batch in enumerate(loader):
            with torch.autocast(device_type=device.type, dtype=torch.bfloat16, enabled=device.type == "cuda"):
                loss = model(**to_device(batch, device)).loss
            (loss / args.grad_accum).backward()
            loss_acc.append(loss.item())
            micro_in_step += 1
            last_micro = mi == micro_per_epoch - 1
            if micro_in_step < args.grad_accum and not last_micro:
                continue
            lr = lr_at(step)
            for pg in opt.param_groups:
                pg["lr"] = lr
            torch.nn.utils.clip_grad_norm_([p for p in model.parameters() if p.requires_grad], 1.0)
            opt.step()
            opt.zero_grad(set_to_none=True)
            step += 1
            mem = torch.cuda.max_memory_allocated() / 2**20 if device.type == "cuda" else 0
            ep_frac = epoch + (mi + 1) / micro_per_epoch
            tlog.row([C.TAG, C.utc_now_iso(), step, f"{ep_frac:.4f}", f"{sum(loss_acc) / len(loss_acc):.6f}", f"{lr:.3e}", int(mem)])
            dt = time.time() - ts_step
            step_times.append(dt)
            est["step"] = sum(step_times[-10:]) / len(step_times[-10:])
            if step % 10 == 0 or step <= 3:
                print(f"[step {step}] ep={ep_frac:.3f} loss={sum(loss_acc) / len(loss_acc):.4f} lr={lr:.2e} {dt:.1f}s mem={mem:.0f}MB "
                      f"elapsed={(time.time() - T_PROCESS_START) / 60:.1f}min", flush=True)
            micro_in_step, loss_acc, ts_step = 0, [], time.time()
            if device.type == "cuda":
                torch.cuda.reset_peak_memory_stats()
            if step == 3:
                replan()
            # time guard: always leave room for one eval + packaging
            if not last_micro and (step >= plan["total_steps"] or
                                   time.time() + est["step"] + est["eval"] + args.reserve_seconds > deadline):
                stop_reason = "time budget" if step < plan["total_steps"] else "re-planned step budget"
                run_eval(ep_frac, f"step_{step}")
                done = True
                break
        if done:
            break
        run_eval(float(epoch + 1), f"epoch_{epoch + 1}")
        replan()
        if epoch + 1 < args.epochs and (step >= plan["total_steps"] or
                                        time.time() + est["step"] * 2 + est["eval"] + args.reserve_seconds > deadline):
            stop_reason = f"time budget after epoch {epoch + 1}"
            break

    train_seconds = time.time() - t_train0
    # ---- select on validation only
    best = sorted(evals, key=lambda e: (-e["acc_all"], e["val_loss"]))[0]
    sel_dir = ckpt_root / best["name"]
    adapter_dir = C.WORK_DIR / "adapter"
    if adapter_dir.exists():
        shutil.rmtree(adapter_dir)
    shutil.copytree(sel_dir, adapter_dir)
    acfg = json.loads((adapter_dir / "adapter_config.json").read_text())
    acfg["base_model_name_or_path"] = C.BASE_MODEL
    (adapter_dir / "adapter_config.json").write_text(json.dumps(acfg, indent=2) + "\n")
    tar_path = C.WEIGHTS_DIR / "adapter.tar.gz"
    deterministic_tar(adapter_dir, tar_path)

    epochs_done = max(e["epoch"] for e in evals)
    config.update({"epochs": int(math.floor(epochs_done)) if epochs_done == int(epochs_done) else round(epochs_done, 4),
                   "optimizer_steps": step, "status": "done", "selected_checkpoint": best["name"], "selected_epoch": best["epoch"],
                   "selected_val_acc_all": best["acc_all"], "stop_reason": stop_reason, "evals": evals})
    write_json(cfg_path, config)
    files = [{"name": "adapter.tar.gz", "sha256": C.sha256_file(tar_path), "bytes": tar_path.stat().st_size}]
    write_json(C.RESULTS_DIR / "model-card.json", {
        "tag": C.TAG,
        "base_model": C.BASE_MODEL,
        "method": "lora",
        "train_seconds": round(train_seconds, 1),
        "wall_seconds_incl_load": round(time.time() - T_PROCESS_START, 1),
        "best_epoch": best["epoch"],
        "selected_checkpoint": best["name"],
        "val_acc_all_best": best["acc_all"],
        "val_loss_best": round(best["val_loss"], 6),
        "image_size": long_edge,
        "seed": seed,
        "files": files,
        "seed_source": config["seed_source"],
        "serving": {"vllm": "--served-model-name %s --enable-lora --max-lora-rank >= %d --lora-modules %s=<untarred>/adapter"
                            % (C.SERVED_BASE_NAME, args.lora_rank, C.SERVED_LORA_NAME),
                    "models": {"baseline": C.SERVED_BASE_NAME, "trained": C.SERVED_LORA_NAME},
                    "image_size": long_edge,
                    "image_contract": "serving-image.json (client resizes with common.prepare_image_bytes before POST)"},
    })
    plot_curves(C.RESULTS_DIR / "train-log.csv", C.RESULTS_DIR / "val-log.csv", curves)
    total_min = (time.time() - T_PROCESS_START) / 60
    print(json.dumps({"selected": best["name"], "acc_all": best["acc_all"], "steps": step, "stop_reason": stop_reason,
                      "minutes": round(total_min, 2), "adapter": str(tar_path), "sha256": files[0]["sha256"]}), flush=True)
    if total_min > args.max_minutes:
        print(f"[warn] exceeded budget: {total_min:.1f} min", flush=True)


if __name__ == "__main__":
    main()
