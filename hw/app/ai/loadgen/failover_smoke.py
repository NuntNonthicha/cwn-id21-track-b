#!/usr/bin/env python3
"""90-second failover.py check against an in-process mock (no GPU, no NGINX).

The mock answers each streamed request after 1 s.  A fake cluster.sh `kill-gpu 1` makes the mock
answer 502 for the next 10 s, so requests in flight at the stop fail.  README rule: a request that
started before 30 s but had not finished at the stop counts in [30, 40).  Expected:
errors_0_30 == 0 · errors_30_40 > 0 · errors_40_90 == 0 · summary.json["failover"] matches the timeline.
"""
from __future__ import annotations

import base64
import csv
import hashlib
import http.server
import json
import os
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

TEXT = '{"invoice_no":"F-1","gross":"11.00"}'
DOWN = {"until": 0.0}


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_): pass

    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length", "0")))
        time.sleep(1)
        if time.time() < DOWN["until"]:
            self.send_response(502); self.send_header("Content-Length", "0"); self.end_headers(); return
        self.send_response(200); self.send_header("Content-Type", "text/event-stream")
        self.send_header("X-Request-Id", os.urandom(8).hex()); self.send_header("X-Upstream", "127.0.0.1:8001"); self.end_headers()
        for c in ({"choices": [{"delta": {"content": TEXT}}]}, {"choices": [], "usage": {"completion_tokens": 8}}):
            self.wfile.write(("data: " + json.dumps(c) + "\n\n").encode())
        self.wfile.write(b"data: [DONE]\n\n")


def main():
    root = Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory(prefix="invoiceflow-failover-") as tmp:
        base = Path(tmp); hidden = base / "hidden"; hidden.mkdir(); results = base / "serving"; results.mkdir()
        raw = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j6sAAAAASUVORK5CYII=")
        (hidden / "f.jpg").write_bytes(raw)
        with (hidden / "manifest.csv").open("w", newline="") as f:
            csv.writer(f).writerows([["id", "sha256"], ["f.jpg", hashlib.sha256(raw).hexdigest()]])
        flag = base / "killed"
        cluster = base / "cluster.sh"
        cluster.write_text(f'#!/bin/sh\n[ "$1" = kill-gpu ] && touch "{flag}"\nexit 0\n'); cluster.chmod(0o755)
        (results / "summary.json").write_text(json.dumps({"tag": "hw-21b-2ogiw8", "c3": {"capacity": 4, "levels": []}}))
        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=server.serve_forever, daemon=True).start()

        def watch():  # kill-gpu touches the flag -> mock fails for 10 s
            while not flag.exists(): time.sleep(0.05)
            DOWN["until"] = time.time() + 10
        threading.Thread(target=watch, daemon=True).start()
        phase = base / "PHASE"; phase.write_text("failover\n")
        env = dict(os.environ, NONCE="abcdefghijkl", STUDENT_TAG="hw-21b-2ogiw8", AI_API_KEY="smoke-key", HW_PHASE_FILE=str(phase))
        try:
            r = subprocess.run([sys.executable, str(root / "failover.py"), "--endpoint", f"http://127.0.0.1:{server.server_port}",
                                "--hidden-dir", str(hidden), "--results", str(results), "--cluster-script", str(cluster),
                                "--error-log", str(base / "none.log")], env=env, capture_output=True, text=True, timeout=180, check=False)
            if r.returncode: raise SystemExit("failover.py failed:\n" + r.stdout[-2000:] + r.stderr[-2000:])
            fo = json.loads((results / "summary.json").read_text()).get("failover")
            tl = json.loads((results / "failover_timeline.json").read_text())
            print("summary.failover =", fo)
            if not fo: raise SystemExit("summary.json has no failover key")
            if fo["n_users"] != 2: raise SystemExit("n_users should be floor(c3 capacity 4 / 2) = 2")
            if fo["errors_0_30"] != 0 or fo["errors_30_40"] == 0 or fo["errors_40_90"] != 0 or not fo["pass"]:
                raise SystemExit("in-flight requests at the stop must count in [30, 40)")
            if any(fo[k] != tl[k] for k in ("errors_0_30", "errors_30_40", "errors_40_90")):
                raise SystemExit("summary.json and failover_timeline.json disagree")
            print("failover smoke: PASS")
        finally:
            server.shutdown(); server.server_close()


if __name__ == "__main__":
    main()
