#!/usr/bin/env python3
"""Pre-flight for B09: pinned library versions, GPU count/VRAM, free disk.  Exit 1 on failure.

  python check_env.py              # strict
  python check_env.py --allow-mismatch
"""
import argparse
import importlib.metadata as md
import json
import re
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--allow-mismatch", action="store_true")
ap.add_argument("--min-free-gb", type=float, default=25.0)
ap.add_argument("--min-vram-gb", type=float, default=20.0)
a = ap.parse_args()

fail = []
pins = {}
for line in (Path(__file__).parent / "requirements-train.txt").read_text().splitlines():
    m = re.match(r"^([A-Za-z0-9_\-]+)==([^\s#]+)", line.strip())
    if m:
        pins[m.group(1)] = m.group(2)
rows = []
for pkg, want in pins.items():
    try:
        have = md.version(pkg)
    except md.PackageNotFoundError:
        have = None
    ok = have is not None and have.split("+")[0] == want
    rows.append((pkg, want, have, ok))
    if not ok:
        (fail if not a.allow_mismatch or have is None else []).append(f"{pkg} {have} != {want}")
for pkg, want, have, ok in rows:
    print(f"{'OK ' if ok else 'BAD'} {pkg:16s} pinned {want:10s} installed {have}")
try:
    tv = md.version("transformers")
    if not tv.startswith("5."):
        fail.append(f"transformers {tv} is not v5")
except md.PackageNotFoundError:
    pass

try:
    import torch
    n = torch.cuda.device_count()
    gpus = [(torch.cuda.get_device_name(i), round(torch.cuda.get_device_properties(i).total_memory / 2**30, 1)) for i in range(n)]
    print(f"GPUs: {gpus}")
    if n < 1:
        fail.append("no CUDA GPU")
    elif gpus[0][1] < a.min_vram_gb:
        fail.append(f"GPU0 VRAM {gpus[0][1]} GB < {a.min_vram_gb}")
    if n and not torch.cuda.is_bf16_supported():
        fail.append("GPU has no bf16 support")
except ImportError:
    fail.append("torch not installed")

for p in (C.HW_HOME, Path("~/.cache/huggingface").expanduser()):
    p.mkdir(parents=True, exist_ok=True)
    free = shutil.disk_usage(p).free / 2**30
    print(f"disk {p}: {free:.1f} GB free")
    if free < a.min_free_gb:
        fail.append(f"disk {p} {free:.1f} GB < {a.min_free_gb}")

print(json.dumps({"ok": not fail, "problems": fail}, ensure_ascii=False))
sys.exit(1 if fail else 0)
