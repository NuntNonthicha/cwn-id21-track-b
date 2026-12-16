#!/usr/bin/env python3
"""Run a brief hidden-eval + streaming loadgen smoke against an in-process mock server."""
from __future__ import annotations
import base64,csv,hashlib,http.server,json,os,subprocess,sys,tempfile,threading
from pathlib import Path

TEXT='{"invoice_no":"SMOKE-1","invoice_date":"2026-01-01","seller":"Seller","client":"Client","net":"10.00","vat":"1.00","gross":"11.00"}'
class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self,*_): pass
    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length","0"))); self.send_response(200); self.send_header("Content-Type","text/event-stream" if getattr(self,"stream",False) else "application/json")
        self.send_header("X-Request-Id",hashlib.md5(os.urandom(16)).hexdigest()); self.send_header("X-Upstream","127.0.0.1:8001")
        # Re-read already consumed request is unnecessary; the request body is inspected before responding below.
        self.end_headers()
        # Use a single token spanning the JSON for deterministic gross-field confidence extraction.
        payload={"choices":[{"message":{"content":TEXT},"logprobs":{"content":[{"token":TEXT,"logprob":-0.01}]}}],"usage":{"completion_tokens":8}}
        if self.headers.get("X-Stream"):
            pass
        if getattr(self,"stream",False):
            chunks=[{"choices":[{"delta":{"content":TEXT}}]},{"choices":[],"usage":{"completion_tokens":8}}]
            for c in chunks: self.wfile.write(("data: "+json.dumps(c)+"\n\n").encode()); self.wfile.flush()
            self.wfile.write(b"data: [DONE]\n\n"); self.wfile.flush()
        else: self.wfile.write(json.dumps(payload).encode())
def handler_factory(cls):
    class H(cls):
        def do_POST(self):
            body=self.rfile.read(int(self.headers.get("Content-Length","0")))
            try: self.stream=bool(json.loads(body).get("stream"))
            except Exception: self.stream=False
            # Handler's standard method consumes the body; replace length for the response implementation.
            self.headers.replace_header("Content-Length","0")
            return cls.do_POST(self)
    return H
def main():
    root=Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory(prefix="invoiceflow-b11-") as tmp:
        base=Path(tmp); hidden=base/"hidden_eval"; hidden.mkdir(); results=base/"results"; phase=base/"PHASE"; phase.write_text("eval\n")
        # Valid 1x1 PNG, resized by the same serving helper used on the GPU host.
        raw=base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/j6sAAAAASUVORK5CYII=")
        (hidden/"smoke-id.jpg").write_bytes(raw)
        with (hidden/"manifest.csv").open("w",newline="") as f:
            w=csv.writer(f); w.writerow(["id","sha256"]); w.writerow(["smoke-id.jpg",hashlib.sha256(raw).hexdigest()])
        # Pillow is a GPU-host dependency. This smoke-only stand-in lets the local no-GPU check
        # exercise request/response and persistence logic without changing production code.
        fake=base/"fakepy"/"PIL"; fake.mkdir(parents=True)
        (fake/"__init__.py").write_text("from . import Image, ImageOps\n")
        (fake/"Image.py").write_text("import io\nclass Resampling: BICUBIC=3\nclass Im:\n size=(896,1280)\n def load(self): pass\n def convert(self,*a): return self\n def resize(self,*a,**k): return self\n def save(self,buf,**k): buf.write(b'smoke-resized-jpeg')\ndef open(x): return Im()\n")
        (fake/"ImageOps.py").write_text("def exif_transpose(im): return im\n")
        server=http.server.ThreadingHTTPServer(("127.0.0.1",0),handler_factory(Handler)); thread=threading.Thread(target=server.serve_forever,daemon=True); thread.start()
        endpoint=f"http://127.0.0.1:{server.server_port}"; nonce="abcdefghijkl"; seed=int(hashlib.sha256(nonce.encode()).hexdigest()[:8],16)
        env=os.environ.copy(); env.update({"NONCE":nonce,"EXPECTED_SEED":str(seed),"STUDENT_TAG":"hw-21b-2ogiw8","AI_API_KEY":"smoke-key","HW_RESULTS":str(results),"HW_PHASE_FILE":str(phase),"PYTHONPATH":str(base/"fakepy")+os.pathsep+env.get("PYTHONPATH","")})
        try:
            r=subprocess.run([sys.executable,str(root/"hidden_eval.py"),"--hidden-dir",str(hidden),"--endpoint",endpoint,"--results",str(results/"quality")],env=env,capture_output=True,text=True,timeout=120)
            if r.returncode: raise SystemExit("hidden eval smoke failed:\n"+r.stdout+r.stderr)
            baseline=(results/"quality"/"baseline_predictions.jsonl").read_text().splitlines()
            trained=(results/"quality"/"predictions.jsonl").read_text().splitlines()
            if len(baseline)!=1 or len(trained)!=1 or json.loads(trained[0])["answer"] is None: raise SystemExit("hidden eval smoke did not write valid baseline/trained rows")
            phase.write_text("load\n")
            r=subprocess.run([sys.executable,str(root/"loadgen.py"),"--config","c1","--hidden-dir",str(hidden),"--endpoint",endpoint,"--results",str(results/"serving"),"--warmup","1","--duration","2","--levels","1","--allow-short"],env=env,capture_output=True,text=True,timeout=120)
            if r.returncode: raise SystemExit("loadgen smoke failed:\n"+r.stdout+r.stderr)
            raw_lines=(results/"serving"/"loadgen_raw.jsonl").read_text().splitlines()
            if not raw_lines or not (results/"serving"/"summary.json").is_file(): raise SystemExit("loadgen smoke produced no persisted requests/summary")
            if not any(json.loads(line)["status"]==200 and json.loads(line)["t_first"] for line in raw_lines): raise SystemExit("loadgen smoke did not receive a streamed text response")
            lv=json.loads((results/"serving"/"summary.json").read_text())["c1"]["levels"][0]
            if not lv["requests"] or lv["error_rate_pct"]!=0 or lv["ttft_p95_ms"] is None: raise SystemExit(f"loadgen summary did not count the measured requests: {lv}")
            print(r.stdout.strip()); print("hidden_eval and loadgen smoke: PASS")
        finally: server.shutdown(); server.server_close(); thread.join(timeout=2)
if __name__=="__main__": main()
