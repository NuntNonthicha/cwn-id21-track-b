#!/usr/bin/env python3
"""OpenAI-compatible deterministic InvoiceFlow mock upstream."""
from __future__ import annotations

import json
import os
import re
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

FILENAME_RE = re.compile(r"^n(\d+)_v(\d+)_g(\d+)_m([0-4])(?:_.*)?$")
FIELDS = ("invoice_no", "invoice_date", "seller", "client")


def money(cents: int) -> str:
    whole, fraction = divmod(cents, 100)
    return f"$ {whole:,}".replace(",", " ") + f",{fraction:02d}"


def result_for(filename: str) -> dict:
    stem = os.path.splitext(os.path.basename(filename))[0]
    match = FILENAME_RE.fullmatch(stem)
    if match:
        net, vat, gross, missing = map(int, match.groups())
        gross_value = None if gross == 0 else money(gross)
        head = [None if i < missing else "MOCK" for i in range(4)]
        net_value, vat_value = money(net), money(vat)
    else:
        head = ["MOCK"] * 4
        net_value, vat_value, gross_value = money(10000), money(700), money(10700)
    obj = dict(zip(FIELDS, head))
    obj.update(net=net_value, vat=vat_value, gross=gross_value)
    return obj


def completion(body: dict, filename: str) -> tuple[str, list[dict]]:
    content = json.dumps(result_for(filename), separators=(",", ":"), ensure_ascii=False)
    # Divide the gross value across its own token span; the sum is ln(0.905).
    start = content.index('"gross":') + len('"gross":')
    value_start = start
    while content[value_start] == " ":
        value_start += 1
    value_end = value_start + (len(json.dumps(result_for(filename)["gross"])) if result_for(filename)["gross"] is not None else 4)
    tokens = []
    if value_start:
        tokens.append({"token": content[:value_start], "logprob": 0.0})
    value = content[value_start:value_end]
    tokens.append({"token": value, "logprob": -0.0998233})
    if value_end < len(content):
        tokens.append({"token": content[value_end:], "logprob": 0.0})
    return content, tokens


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        print(f"{self.address_string()} - {fmt % args}", flush=True)

    def send_json(self, status: int, payload: dict):
        data = json.dumps(payload, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if urlparse(self.path).path == "/v1/models":
            self.send_json(200, {"object": "list", "data": [{"id": os.getenv("AI_MODEL", "invoiceflow-vlm"), "object": "model"}]})
        else:
            self.send_json(404, {"error": {"message": "Not found", "type": "not_found_error"}})

    def do_POST(self):
        if urlparse(self.path).path != "/v1/chat/completions":
            self.send_json(404, {"error": {"message": "Not found", "type": "not_found_error"}})
            return
        try:
            body = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))))
        except (ValueError, json.JSONDecodeError):
            self.send_json(400, {"error": {"message": "Invalid JSON", "type": "invalid_request_error"}})
            return
        delay = max(0, int(os.getenv("MOCK_DELAY_MS", "200")))
        if delay:
            time.sleep(delay / 1000)
        filename = self.headers.get("X-Item-Filename", "")
        attempt = int(self.headers.get("X-Item-Attempt", self.headers.get("X-Attempt", "1")))
        low_name = filename.lower()
        if "poison" in low_name or ("fail2" in low_name and attempt <= 2):
            self.send_json(500, {"error": {"message": "simulated upstream failure", "type": "server_error"}})
            return

        content, token_logprobs = completion(body, filename)
        model = body.get("model", os.getenv("AI_MODEL", "invoiceflow-vlm"))
        prompt_tokens = 1
        usage = {"prompt_tokens": prompt_tokens, "completion_tokens": len(token_logprobs), "total_tokens": prompt_tokens + len(token_logprobs)}
        if body.get("stream"):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-cache")
            self.send_header("Connection", "keep-alive")
            self.end_headers()
            cid = "chatcmpl-" + uuid.uuid4().hex
            chunks = [content[:max(1, len(content)//2)], content[max(1, len(content)//2):]]
            for i, chunk in enumerate(chunks):
                delta = {"content": chunk}
                choice = {"index": 0, "delta": delta, "finish_reason": None}
                if i == 0 and body.get("logprobs"):
                    choice["logprobs"] = {"content": token_logprobs}
                payload = {"id": cid, "object": "chat.completion.chunk", "created": int(time.time()), "model": model, "choices": [choice]}
                self.wfile.write(("data: " + json.dumps(payload, separators=(",", ":")) + "\n\n").encode())
                self.wfile.flush()
            final = {"id": cid, "object": "chat.completion.chunk", "created": int(time.time()), "model": model, "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}
            if body.get("stream_options", {}).get("include_usage"):
                final["choices"] = []
                final["usage"] = usage
            self.wfile.write(("data: " + json.dumps(final, separators=(",", ":")) + "\n\n" + "data: [DONE]\n\n").encode())
            self.wfile.flush()
            self.close_connection = True
            return

        payload = {"id": "chatcmpl-" + uuid.uuid4().hex, "object": "chat.completion", "created": int(time.time()), "model": model, "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "logprobs": {"content": token_logprobs}, "finish_reason": "stop"}], "usage": usage}
        self.send_json(200, payload)


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(os.getenv("PORT", "8000"))), Handler).serve_forever()
