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
pathlib.Path(sys.argv[2]).write_text(template.replace("__AI_API_KEY__", key))
