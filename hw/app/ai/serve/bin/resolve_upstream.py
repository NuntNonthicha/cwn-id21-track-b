#!/usr/bin/env python3
"""Normalize NGINX $upstream_addr values (including retry lists) to GPU groups."""
from __future__ import annotations

import re
import sys


def resolve(value: str) -> str:
    # NGINX separates retry peers with commas and sometimes colons. Match the
    # configured ports so the host:port colon is not confused with a separator.
    ports = re.findall(r":(8001|8002)(?=$|[,:\s])", value)
    groups: list[str] = []
    for port in ports:
        group = "gpu0" if port == "8001" else "gpu1"
        if group not in groups:
            groups.append(group)
    return ",".join(groups) if groups else "unknown"


if __name__ == "__main__":
    print(resolve(" ".join(sys.argv[1:]) if len(sys.argv) > 1 else sys.stdin.read().strip()))
