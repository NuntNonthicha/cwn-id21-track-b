#!/usr/bin/env python3
"""Render a committed NGINX template with the machine-local bearer key."""
from __future__ import annotations

import os
import pathlib
import sys

if len(sys.argv) != 3:
    raise SystemExit("usage: render_nginx.py TEMPLATE OUTPUT")
key = os.environ.get("AI_API_KEY", "")
if not key or "\n" in key or "\r" in key:
    raise SystemExit("AI_API_KEY must be set to a non-empty single-line value")
template = pathlib.Path(sys.argv[1]).read_text()
if "__AI_API_KEY__" not in template:
    raise SystemExit("template has no __AI_API_KEY__ marker")
# README: NGINX writes its logs straight into ~/hw/results/serving/ while running (recorder hashes them there).
serving = pathlib.Path(os.environ.get("HW_RESULTS", "~/hw/results")).expanduser().resolve() / "serving"
serving.mkdir(parents=True, exist_ok=True)
out = template.replace("__AI_API_KEY__", key).replace("__SERVING_DIR__", str(serving))
pathlib.Path(sys.argv[2]).write_text(out)
print(f"logs -> {serving}/nginx_access.log · nginx_error.log")
