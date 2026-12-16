#!/usr/bin/env python3
"""InvoiceFlow · Live Training Dashboard (README ระบบหลักฐาน ขั้นที่ 4) · พอร์ตจาก loadgen.py ของแทร็ก A (งานของเราเอง)

  agent      บนเครื่องที่เช่า : JSON ของ nvidia-smi + train-log/val-log + ความคืบหน้า eval  (127.0.0.1:8765/state)
  dashboard  บนเครื่องเรา    : หน้า 1280×720 4 ช่อง · ช่อง 1 = ภาพหน้า Instances ของ Vast.ai (Playwright + storage state
                               + เบลออีเมล/ยอดเงิน/key) · --capture จับภาพทุก 20 วินาทีช่วง train/eval แล้ว scp ขึ้นเครื่องที่เช่าทันที

  python3 live_dashboard.py agent                                          # เครื่องที่เช่า
  ssh -N -L 18765:127.0.0.1:8765 -p <port> root@<host> &                   # เครื่องเรา
  python3 live_dashboard.py dashboard --capture --storage-state ~/vast-state.json \
        --ssh-target root@<host> --ssh-port <port> --frames-dir ./timelapse-frames
  python3 live_dashboard.py selftest                                       # ไม่ต้องมี GPU/Vast/ssh
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import http.server
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

DEFAULT_TAG = "hw-21b-2ogiw8"
FRAME_INTERVAL_S = 20
FRAME_MAX_BYTES = 150 * 1024
HOME = Path.home()


def iso(ts: float) -> str:
    return dt.datetime.fromtimestamp(ts, dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def log(msg: str) -> None:
    print(f"[live_dashboard {iso(time.time())}] {msg}", file=sys.stderr, flush=True)


def die(msg: str, code: int = 2) -> None:
    log("ERROR: " + msg)
    sys.exit(code)


class FileCache:
    def __init__(self):
        self.c: dict[str, tuple] = {}

    def get(self, p: Path, parse):
        try:
            st = p.stat()
        except OSError:
            return None
        key = (st.st_size, st.st_mtime_ns)
        hit = self.c.get(str(p))
        if hit and hit[0] == key:
            return hit[1]
        try:
            val = parse(p)
        except Exception as e:  # noqa: BLE001
            val = {"error": str(e)}
        self.c[str(p)] = (key, val)
        return val


def read_csv_rows(p: Path) -> list[dict]:
    with open(p, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def fnum(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return None


def parse_train_log(p: Path) -> dict:
    rows = read_csv_rows(p)
    pts = [[fnum(r.get("step")), fnum(r.get("epoch")), fnum(r.get("train_loss")), fnum(r.get("lr"))] for r in rows]
    pts = [x for x in pts if x[0] is not None and x[2] is not None]
    stride = max(1, len(pts) // 1500)
    last = rows[-1] if rows else None
    return {"n": len(pts), "points": pts[::stride] + ([pts[-1]] if pts and (len(pts) - 1) % stride else []),
            "last": last}


def parse_val_log(p: Path) -> list[dict]:
    return [{"epoch": fnum(r.get("epoch")), "step": fnum(r.get("step")), "val_loss": fnum(r.get("val_loss")),
             "val_metric": (fnum(r.get("val_metric")) or 0) / 100 if r.get("val_metric") not in (None, "") else None, "ts_utc": r.get("ts_utc")} for r in read_csv_rows(p)]


def parse_preds(p: Path) -> dict:
    done = errs = 0
    ups: dict[str, int] = {}
    for line in open(p, encoding="utf-8"):
        if not line.strip():
            continue
        try:
            r = json.loads(line)
        except ValueError:
            continue
        done += 1
        errs += 1 if (r.get("error") or r.get("status") != 200) else 0
        u = r.get("x_upstream") or "none"
        u = u.split(",")[-1].strip()
        ups[u] = ups.get(u, 0) + 1
    return {"done": done, "errors": errs, "upstreams": dict(sorted(ups.items()))}


def count_lines(p: Path) -> int:
    with open(p, "rb") as f:
        return sum(1 for l in f if l.strip())


class DashboardAgent:
    def __init__(self, args):
        self.results = Path(args.results).expanduser()
        self.evidence = Path(args.evidence).expanduser()
        self.phase_file = Path(args.phase_file).expanduser()
        self.manifest = Path(args.manifest).expanduser() if args.manifest else None
        self.tag = args.tag or os.environ.get("TAG") or os.environ.get("STUDENT_TAG") or DEFAULT_TAG
        self.nonce = args.nonce or os.environ.get("NONCE", "")
        self.cache = FileCache()
        self.smi_cache = (0.0, None)
        self.lock = threading.Lock()

    def gpus(self):
        with self.lock:
            if time.time() - self.smi_cache[0] < 1.0:
                return self.smi_cache[1]
            smi = "/usr/bin/nvidia-smi" if Path("/usr/bin/nvidia-smi").exists() else "nvidia-smi"
            try:
                out = subprocess.run([smi, "--query-gpu=index,uuid,name,utilization.gpu,memory.used,memory.total,"
                                           "power.draw,temperature.gpu", "--format=csv,noheader,nounits"],
                                     capture_output=True, text=True, timeout=4).stdout
                g = []
                for line in out.strip().splitlines():
                    c = [x.strip() for x in line.split(",")]
                    g.append({"index": c[0], "uuid": c[1], "name": c[2], "util": fnum(c[3]), "mem_used": fnum(c[4]),
                              "mem_total": fnum(c[5]), "power": fnum(c[6]), "temp": fnum(c[7])})
                val = {"ts": iso(time.time()), "gpus": g}
            except Exception as e:  # noqa: BLE001
                val = {"ts": iso(time.time()), "gpus": [], "error": f"nvidia-smi: {e}"}
            self.smi_cache = (time.time(), val)
            return val

    def frames(self) -> dict:
        d = self.evidence / "evidence" / "live" / "timelapse" / "frames"
        out = {"train": 0, "eval": 0}
        if d.is_dir():
            for p in d.iterdir():
                m = re.fullmatch(r"(train|eval)_(\d{4,})\.jpg", p.name)
                if m:
                    out[m.group(1)] = max(out[m.group(1)], int(m.group(2)))
        return out

    def state(self) -> dict:
        tr = self.results / "train"
        q = self.results / "quality"
        manifest = self.manifest or (HOME / "hw" / "hidden_eval" / "manifest.csv")
        total = self.cache.get(manifest, lambda p: max(0, count_lines(p) - 1)) if manifest.exists() else None
        sha = None
        try:
            sha = subprocess.run(["git", "-C", str(self.evidence), "rev-parse", "--short", "HEAD"],
                                 capture_output=True, text=True, timeout=3).stdout.strip() or None
        except Exception:  # noqa: BLE001
            pass
        vm = self.cache.get(tr / "val_metrics.json", lambda p: json.loads(p.read_text()))
        return {
            "utc": iso(time.time()), "tag": self.tag, "nonce": self.nonce,
            "phase": self.phase_file.read_text().strip() if self.phase_file.exists() else None,
            "evidence_sha": sha, "smi": self.gpus(),
            "train": self.cache.get(tr / "train-log.csv", parse_train_log),
            "val": self.cache.get(tr / "val-log.csv", parse_val_log),
            "val_metrics": {k: vm[k]["acc_all"] / 100 for k in ("baseline", "trained") if isinstance(vm, dict) and isinstance(vm.get(k), dict) and vm[k].get("acc_all") is not None} or None,
                        "eval": {"total": total,
                     "baseline": self.cache.get(q / "baseline_predictions.jsonl", parse_preds),
                     "trained": self.cache.get(q / "predictions.jsonl", parse_preds),
                     "val_predictions": self.cache.get(tr / "val_predictions.jsonl", count_lines)},
            "frames": self.frames(),
        }


def serve_http(port: int, routes: dict, bind: str = "127.0.0.1") -> http.server.ThreadingHTTPServer:
    class H(http.server.BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            path = urllib.parse.urlsplit(self.path).path
            fn = routes.get(path)
            if fn is None:
                self.send_response(404)
                self.end_headers()
                return
            try:
                ctype, body = fn()
            except Exception as e:  # noqa: BLE001
                ctype, body = "application/json", json.dumps({"error": str(e)}).encode()
            if body is None:
                self.send_response(404)
                self.end_headers()
                return
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    srv = http.server.ThreadingHTTPServer((bind, port), H)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def cmd_dashboard_agent(args) -> None:
    ag = DashboardAgent(args)
    serve_http(args.port, {"/state": lambda: ("application/json", json.dumps(ag.state()).encode())})
    log(f"dashboard-agent ฟังที่ 127.0.0.1:{args.port}/state · เปิด tunnel: ssh -N -L 18765:127.0.0.1:{args.port} ...")
    while True:
        time.sleep(3600)


# ---------------------------------------------------------------- Live Training Dashboard · หน้าเว็บ + จับภาพ (บนเครื่องเรา)
DASHBOARD_HTML = r"""<!doctype html><html><head><meta charset="utf-8"><title>InvoiceFlow · Live Training Dashboard</title>
<style>
*{box-sizing:border-box}body{margin:0;width:1280px;height:720px;overflow:hidden;background:#0d1117;color:#e6edf3;
font:13px/1.35 "DejaVu Sans",Arial,sans-serif}
#top{height:40px;display:flex;align-items:center;gap:18px;padding:0 14px;background:#161b22;border-bottom:1px solid #30363d}
#top b{font-size:15px}#top .k{color:#8b949e}#clock{margin-left:auto;font:bold 18px "DejaVu Sans Mono",monospace;color:#79c0ff}
#grid{display:grid;grid-template-columns:640px 640px;grid-template-rows:340px 340px;height:680px}
.p{border:1px solid #30363d;padding:8px 10px;position:relative;overflow:hidden}
.p h3{margin:0 0 6px;font-size:13px;color:#8b949e;font-weight:normal;letter-spacing:.3px}
#vast img{width:618px;height:300px;object-fit:contain;object-position:top left;background:#000}
.gpu{margin:6px 0 12px}.gpu .t{display:flex;justify-content:space-between}.bar{height:16px;background:#21262d;border-radius:3px;
margin:3px 0;overflow:hidden}.bar i{display:block;height:100%;background:#2ea043}.bar.m i{background:#1f6feb}
.mono{font-family:"DejaVu Sans Mono",monospace}.dim{color:#8b949e}.err{color:#f85149}.ok{color:#3fb950}
table{border-collapse:collapse;width:100%}td{padding:2px 4px;border-bottom:1px solid #21262d}
.stale{position:absolute;top:6px;right:10px;color:#f85149;font-weight:bold}
</style></head><body>
<div id="top"><b>InvoiceFlow · Live Training Dashboard</b><span><span class="k">tag</span> <span id="tag" class="mono"></span></span>
<span><span class="k">nonce</span> <span id="nonce" class="mono"></span></span><span><span class="k">phase</span> <b id="phase"></b></span>
<span><span class="k">evidence</span> <span id="sha" class="mono"></span></span><span id="clock"></span></div>
<div id="grid">
<div class="p" id="vast"><h3>1 · Vast.ai Instances <span id="vastts" class="dim"></span></h3><img id="vastimg" style="display:none" alt=""><div id="vastnone" class="dim">waiting for Vast.ai screenshot…</div></div>
<div class="p"><h3>2 · nvidia-smi <span id="smits" class="dim"></span></h3><div id="gpus"></div></div>
<div class="p"><h3>3 · train loss · val loss · val acc_all · validation acc_all</h3><canvas id="ch" width="618" height="262"></canvas>
<div id="trlast" class="mono" style="font-size:12px"></div></div>
<div class="p"><h3>4 · eval progress (hidden eval)</h3><div id="ev"></div></div>
</div>
<script>
let S=null,lastOk=0;
const $=id=>document.getElementById(id);
function pad(n){return String(n).padStart(2,'0')}
function clock(){const d=new Date();$('clock').textContent=d.getUTCFullYear()+'-'+pad(d.getUTCMonth()+1)+'-'+pad(d.getUTCDate())+' '+
pad(d.getUTCHours())+':'+pad(d.getUTCMinutes())+':'+pad(d.getUTCSeconds())+' UTC'}
setInterval(clock,200);clock();
function fmt(x,d){return x==null||isNaN(x)?'–':Number(x).toFixed(d)}
function hm(s){return s?s.slice(11,19):''}
function gpus(s){const g=(s.smi||{}).gpus||[];$('smits').textContent='updated '+hm((s.smi||{}).ts)+' UTC'+((s.smi||{}).error?' · '+s.smi.error:'');
$('gpus').innerHTML=g.map(x=>`<div class="gpu"><div class="t"><b>GPU ${x.index} · ${x.name}</b><span class="dim mono">${(x.uuid||'').slice(0,16)}</span></div>
<div class="t"><span>util <b class="mono">${fmt(x.util,0)}%</b></span><span class="mono">${fmt(x.power,0)} W · ${fmt(x.temp,0)}°C</span></div>
<div class="bar"><i style="width:${Math.min(100,x.util||0)}%"></i></div>
<div class="t"><span>memory <b class="mono">${fmt(x.mem_used,0)} / ${fmt(x.mem_total,0)} MiB</b></span></div>
<div class="bar m"><i style="width:${Math.min(100,100*(x.mem_used||0)/(x.mem_total||1))}%"></i></div></div>`).join('')||'<span class="err">no GPU data</span>'}
function chart(s){const c=$('ch'),x=c.getContext('2d'),W=c.width,H=c.height,L=44,R=40,T=18,B=24;x.clearRect(0,0,W,H);
const tr=(s.train&&s.train.points)||[],va=s.val||[];const steps=tr.map(p=>p[0]).concat(va.map(v=>v.step||0));
const xmax=Math.max(1,...steps);const ls=tr.map(p=>p[2]).concat(va.map(v=>v.val_loss)).filter(v=>v!=null);
const ymax=ls.length?Math.max(...ls)*1.05:1;const X=v=>L+(W-L-R)*v/xmax,Y=v=>H-B-(H-T-B)*v/ymax,Y2=v=>H-B-(H-T-B)*v;
x.strokeStyle='#30363d';x.fillStyle='#8b949e';x.font='11px DejaVu Sans';x.lineWidth=1;
for(let i=0;i<=4;i++){const yy=T+(H-T-B)*i/4;x.beginPath();x.moveTo(L,yy);x.lineTo(W-R,yy);x.stroke();
x.fillText(fmt(ymax*(1-i/4),2),2,yy+4);x.fillText(fmt(1-i/4,2),W-R+4,yy+4)}
x.fillText('step',L+(W-L-R)/2-12,H-6);x.fillText('0',L,H-6);x.fillText(String(Math.round(xmax)),W-R-40,H-B+14);
function line(pts,col,yf,w){if(!pts.length)return;x.strokeStyle=col;x.lineWidth=w||1.5;x.beginPath();
pts.forEach((p,i)=>{i?x.lineTo(X(p[0]),yf(p[1])):x.moveTo(X(p[0]),yf(p[1]))});x.stroke();
if(pts.length<40)pts.forEach(p=>{x.fillStyle=col;x.fillRect(X(p[0])-2,yf(p[1])-2,4,4)})}
line(tr.map(p=>[p[0],p[2]]),'#58a6ff',Y,1.2);
line(va.filter(v=>v.val_loss!=null).map(v=>[v.step,v.val_loss]),'#f0883e',Y,2);
line(va.filter(v=>v.val_metric!=null).map(v=>[v.step,v.val_metric]),'#3fb950',Y2,2);
const f=s.val_metrics||{};const lg=[['train loss','#58a6ff'],['val loss','#f0883e'],['val acc_all (right, ×100%)','#3fb950']];
Object.entries(f).forEach(([k,v],i)=>{if(v==null)return;const col=k=='trained'?'#d2a8ff':'#8b949e';x.setLineDash([5,4]);x.strokeStyle=col;
x.beginPath();x.moveTo(L,Y2(v));x.lineTo(W-R,Y2(v));x.stroke();x.setLineDash([]);lg.push(['acc_all '+k+' '+fmt(100*v,1)+'%',col])});
let lx=L+6;lg.forEach(([t,col])=>{x.fillStyle=col;x.fillRect(lx,4,10,10);x.fillStyle='#e6edf3';x.fillText(t,lx+13,13);lx+=x.measureText(t).width+28});
const l=(s.train||{}).last;const v=va.length?va[va.length-1]:null;
$('trlast').innerHTML=l?`step <b>${l.step}</b> · epoch ${l.epoch} · train_loss <b>${fmt(+l.train_loss,4)}</b> · lr ${l.lr} · ${hm(l.ts_utc)} UTC`
+(v?` · val ep ${v.epoch}: val_loss ${fmt(v.val_loss,4)} acc_all <b>${fmt(100*v.val_metric,1)}%</b>`:''):'<span class="dim">no train-log.csv yet</span>'}
function ev(s){const e=s.eval||{},T=e.total;let h='';
for(const k of ['baseline','trained']){const r=e[k];const d=r?r.done:0;const p=T?100*d/T:0;
h+=`<div style="margin:6px 0 10px"><div class="t" style="display:flex;justify-content:space-between"><b>${k=='baseline'?'baseline_predictions.jsonl':'predictions.jsonl'}</b>
<span class="mono" style="font-size:16px"><b>${d}</b> / ${T??'?'}</span></div><div class="bar"><i style="width:${p}%"></i></div>
<div>errors <b class="${r&&r.errors?'err':'ok'}">${r?r.errors:0}</b></div>`;
if(r&&r.upstreams){h+='<table class="mono">'+Object.entries(r.upstreams).map(([u,n])=>`<tr><td>${u}</td><td style="text-align:right">${n}</td></tr>`).join('')+'</table>'}
h+='</div>'}
h+=`<div class="dim">val_predictions.jsonl: ${e.val_predictions??0} lines · frames train ${(s.frames||{}).train??0} · eval ${(s.frames||{}).eval??0}</div>`;
$('ev').innerHTML=h}
function render(s){$('tag').textContent=s.tag||'';$('nonce').textContent=s.nonce||'';$('phase').textContent=s.phase||'–';
$('sha').textContent=s.evidence_sha||'–';gpus(s);chart(s);ev(s);
document.querySelectorAll('.stale').forEach(n=>n.remove());if(s.stale){const d=document.createElement('div');d.className='stale';
d.textContent='STALE '+(s.error||'');$('top').appendChild(d)}}
async function refresh(){try{const r=await fetch('/api/state',{cache:'no-store'});S=await r.json();render(S)}catch(e){}
try{const v=await fetch('/vast-meta',{cache:'no-store'});const m=await v.json();if(m.ts&&m.ts!==window.__vts){window.__vts=m.ts;
$('vastimg').src='/vast.png?t='+encodeURIComponent(m.ts);$('vastimg').style.display='block';$('vastnone').style.display='none';$('vastts').textContent='captured '+hm(m.ts)+' UTC'}}catch(e){}
return S?{phase:S.phase,frames:S.frames,stale:!!S.stale}:null}
window.__refresh=refresh;refresh();setInterval(refresh,2000);
</script></body></html>"""

VAST_BLUR_JS = r"""(extra) => {
  let st = document.getElementById('hw-blur-style');
  if (!st) { st = document.createElement('style'); st.id = 'hw-blur-style'; document.head.appendChild(st); }
  st.textContent = '.hw-blur{filter:blur(8px)!important}' + (extra ? extra + '{filter:blur(8px)!important}' : '');
  const email = /[\w.+-]+@[\w-]+\.[\w.-]+/, money = /\$\s?\d[\d,]*(\.\d+)?/, key = /\b[a-f0-9]{32,}\b|\b[A-Za-z0-9_\-]{40,}\b/i;
  const perHour = /\/\s*h(r|our)?\b/i, balance = /balance|credit|ยอด/i;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n, c = 0;
  while ((n = w.nextNode())) {
    const t = n.textContent; const el = n.parentElement; if (!el || !t.trim()) continue;
    const ctx = (el.parentElement ? el.parentElement.textContent : '') || '';
    if (email.test(t) || key.test(t) || (money.test(t) && (!perHour.test(t) && !perHour.test(ctx) || balance.test(ctx)))) {
      el.classList.add('hw-blur'); c++; }
  }
  document.querySelectorAll('input,textarea').forEach(i => { if (email.test(i.value) || key.test(i.value)) { i.classList.add('hw-blur'); c++; } });
  return c;
}"""


class LocalDashboard:
    def __init__(self, args):
        self.agent = args.agent.rstrip("/")
        self.vast_png = Path(args.frames_dir).expanduser() / "vast.png"
        self.vast_ts: str | None = None
        self.last: dict | None = None
        self.lock = threading.Lock()

    def state(self):
        try:
            with urllib.request.urlopen(self.agent + "/state", timeout=4) as r:
                s = json.loads(r.read())
            with self.lock:
                self.last = s
            return s
        except Exception as e:  # noqa: BLE001
            with self.lock:
                s = dict(self.last or {})
            s.update(stale=True, error=f"agent: {type(e).__name__}")
            return s

    def routes(self):
        return {
            "/": lambda: ("text/html; charset=utf-8", DASHBOARD_HTML.encode()),
            "/favicon.ico": lambda: ("image/x-icon", b""),
            "/api/state": lambda: ("application/json", json.dumps(self.state()).encode()),
            "/vast-meta": lambda: ("application/json", json.dumps({"ts": self.vast_ts}).encode()),
            "/vast.png": lambda: ("image/png", self.vast_png.read_bytes() if self.vast_png.exists() else None),
        }


def ssh_base(args) -> list[str]:
    b = ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10"]
    if args.ssh_key:
        b += ["-i", str(Path(args.ssh_key).expanduser())]
    return b


def remote_rel(p: str) -> str:
    return p[2:] if p.startswith("~/") else p


def vast_loop(args, dash: LocalDashboard, stop: threading.Event) -> None:
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        ctx = br.new_context(storage_state=str(Path(args.storage_state).expanduser()),
                             viewport={"width": 1280, "height": 720})
        page = ctx.new_page()
        first = True
        while not stop.is_set():
            t = time.time()
            try:
                if first:
                    page.goto("https://cloud.vast.ai/instances/", wait_until="domcontentloaded", timeout=45000)
                    first = False
                else:
                    page.reload(wait_until="domcontentloaded", timeout=45000)
                try:
                    page.get_by_text(args.label or DEFAULT_TAG).first.wait_for(timeout=20000)
                except Exception:  # noqa: BLE001
                    log("WARN ไม่เห็นป้ายเครื่องในหน้า Instances (storage state หมดอายุ?)")
                page.wait_for_timeout(1500)
                n = page.evaluate(VAST_BLUR_JS, args.blur_selector or "")
                page.wait_for_timeout(300)
                tmp = dash.vast_png.with_name("vast.tmp.png")
                page.screenshot(path=str(tmp), type="png")
                tmp.replace(dash.vast_png)
                dash.vast_ts = iso(time.time())
                log(f"Vast.ai screenshot (เบลอ {n} จุด)")
            except Exception as e:  # noqa: BLE001
                log(f"WARN Vast.ai screenshot: {e}")
                first = True
            stop.wait(max(5.0, args.vast_every - (time.time() - t)))
        br.close()


def cmd_dashboard(args) -> None:
    dash = LocalDashboard(args)
    fdir = Path(args.frames_dir).expanduser()
    fdir.mkdir(parents=True, exist_ok=True)
    serve_http(args.port, dash.routes())
    url = f"http://127.0.0.1:{args.port}/"
    log(f"dashboard: {url} (agent {args.agent})")
    if not args.capture:
        while True:
            time.sleep(3600)
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        die("ต้องติดตั้ง Playwright: pip install playwright && python -m playwright install chromium")
    if not args.storage_state:
        die("--capture ต้องใช้ --storage-state (storage state ที่ล็อกอิน Vast.ai · เก็บนอก repository)")
    if not args.ssh_target:
        die("--capture ต้องใช้ --ssh-target root@<host> เพื่อคัดลอกภาพขึ้นเครื่องที่เช่าทันที")
    stop = threading.Event()
    threading.Thread(target=vast_loop, args=(args, dash, stop), daemon=True).start()
    rdir = remote_rel(args.remote_frames)
    sshopt = ssh_base(args)
    ssh_cmd = ["ssh", *sshopt] + (["-p", str(args.ssh_port)] if args.ssh_port else [])
    scp_cmd = ["scp", "-q", *sshopt] + (["-P", str(args.ssh_port)] if args.ssh_port else [])
    subprocess.run(ssh_cmd + [args.ssh_target, f"mkdir -p {rdir}"], check=False, timeout=30)
    procs: list[subprocess.Popen] = []
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        page = br.new_context(viewport={"width": 1280, "height": 720}).new_page()
        page.goto(url, wait_until="load")
        nxt = time.time()
        idx = {"train": 0, "eval": 0}
        for p in fdir.glob("*_*.jpg"):
            m = re.fullmatch(r"(train|eval)_(\d+)\.jpg", p.name)
            if m:
                idx[m.group(1)] = max(idx[m.group(1)], int(m.group(2)))
        log(f"จับภาพทุก {args.interval}s → {fdir} → {args.ssh_target}:{rdir}")
        while True:
            now = time.time()
            if now < nxt:
                time.sleep(min(0.2, nxt - now))
                continue
            if now - nxt > args.interval / 2:
                log(f"WARN พลาดรอบจับภาพ {now - nxt:.1f}s")
                nxt = now
            nxt += args.interval
            try:
                st = page.evaluate("async () => await window.__refresh()") or {}
            except Exception as e:  # noqa: BLE001
                log(f"WARN refresh: {e}")
                page.reload()
                continue
            phase = st.get("phase")
            if phase not in ("train", "eval"):
                continue
            if st.get("stale"):
                log("WARN agent ไม่ตอบ (tunnel?) · ยังจับภาพตามรอบ")
            idx[phase] = max(idx[phase], int((st.get("frames") or {}).get(phase) or 0)) + 1
            name = f"{phase}_{idx[phase]:04d}.jpg"
            tmp = fdir / (name + ".part")
            page.screenshot(path=str(tmp), type="jpeg", quality=70)
            out = fdir / name
            tmp.replace(out)
            size = out.stat().st_size
            if size > FRAME_MAX_BYTES:
                log(f"WARN {name} {size // 1024} KB > 150 KB")
            procs = [p for p in procs if p.poll() is None]
            procs.append(subprocess.Popen(scp_cmd + [str(out), f"{args.ssh_target}:{rdir}/{name}"]))
            log(f"{name} {size // 1024} KB → scp")


def selftest() -> None:
    """agent อ่านไฟล์ผลจำลองได้ · หน้า dashboard แสดง 4 ช่อง · ไม่ต้องมี GPU/Vast/ssh"""
    ok = True

    def check(name, cond):
        nonlocal ok
        ok &= bool(cond)
        print(("  PASS " if cond else "  FAIL ") + name)

    with tempfile.TemporaryDirectory() as t:
        res = Path(t) / "results"
        (res / "train").mkdir(parents=True)
        (res / "quality").mkdir()
        with open(res / "train" / "train-log.csv", "w") as f:
            f.write("tag,ts_utc,step,epoch,train_loss,lr,gpu_mem_mb\n")
            for s in range(1, 121):
                f.write(f"{DEFAULT_TAG},{iso(time.time())},{s},{1 + s // 60},{2 / (1 + s / 30):.4f},0.0002,9000\n")
        (res / "train" / "val-log.csv").write_text(
            "tag,ts_utc,epoch,step,val_loss,val_metric\n"
            f"{DEFAULT_TAG},{iso(time.time())},1,60,0.9,42.0\n{DEFAULT_TAG},{iso(time.time())},2,120,0.7,71.5\n")
        (res / "train" / "val_metrics.json").write_text(json.dumps({"baseline": {"acc_all": 30.0}, "trained": {"acc_all": 72.0}}))
        man = Path(t) / "manifest.csv"
        man.write_text("id,sha256\n" + "".join(f"i{k},x\n" for k in range(26)))
        rows = [{"id": f"i{k}", "status": 200, "error": None, "x_upstream": f"127.0.0.1:800{1 + k % 2}"} for k in range(10)]
        (res / "quality" / "baseline_predictions.jsonl").write_text("".join(json.dumps(r) + "\n" for r in rows))
        phase = Path(t) / "PHASE"
        phase.write_text("eval\n")
        ns = argparse.Namespace(results=str(res), evidence=t, phase_file=str(phase), manifest=str(man), tag=None, nonce="abcdefghijkl")
        st = DashboardAgent(ns).state()
        check("agent: train 120 จุด · val 2 epoch", st["train"]["n"] == 120 and len(st["val"]) == 2)
        check("agent: val_metric % → 0..1", abs(st["val"][1]["val_metric"] - 0.715) < 1e-9)
        check("agent: validation acc_all baseline/trained", st["val_metrics"] == {"baseline": 0.30, "trained": 0.72})
        check("agent: eval 10/26 · 2 upstream", st["eval"]["total"] == 26 and st["eval"]["baseline"]["done"] == 10
              and len(st["eval"]["baseline"]["upstreams"]) == 2)
        agent = serve_http(0, {"/state": lambda: ("application/json", json.dumps(DashboardAgent(ns).state()).encode())})
        dash = LocalDashboard(argparse.Namespace(agent=f"http://127.0.0.1:{agent.server_port}", frames_dir=t))
        web = serve_http(0, dash.routes())
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            print("  SKIP หน้าเว็บ (ไม่มี Playwright)")
        else:
            with sync_playwright() as pw:
                br = pw.chromium.launch()
                page = br.new_page(viewport={"width": 1280, "height": 720})
                page.goto(f"http://127.0.0.1:{web.server_port}/", wait_until="load")
                page.wait_for_function("document.getElementById('phase').textContent==='eval'", timeout=10000)
                text = page.inner_text("body")
                check("หน้าเว็บ: 4 ช่อง + nonce + phase", all(x in text for x in ("1 · Vast.ai Instances", "2 · nvidia-smi",
                      "3 · train loss", "4 · eval progress", "abcdefghijkl")))
                check("หน้าเว็บ: eval 10 / 26", "10 / 26" in text)
                check("หน้าเว็บ: acc_all 71.5%", "71.5%" in text)
                shot = Path(t) / "frame.jpg"
                page.screenshot(path=str(shot), type="jpeg", quality=70)
                check(f"ภาพ JPEG q70 ≤ 150 KB ({shot.stat().st_size // 1024} KB)", shot.stat().st_size <= FRAME_MAX_BYTES)
                br.close()
        agent.shutdown()
        web.shutdown()
    print("selftest:", "PASS" if ok else "FAIL")
    sys.exit(0 if ok else 1)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("agent", help="บนเครื่องที่เช่า")
    p.add_argument("--port", type=int, default=8765)
    p.add_argument("--results", default=os.environ.get("HW_RESULTS", str(HOME / "hw/results")))
    p.add_argument("--evidence", default=str(HOME / "evidence"))
    p.add_argument("--phase-file", default=os.environ.get("HW_PHASE_FILE", str(HOME / "hw/PHASE")))
    p.add_argument("--manifest", default=None, help="ค่าตั้งต้น ~/hw/hidden_eval/manifest.csv")
    p.add_argument("--tag", default=None)
    p.add_argument("--nonce", default=None)
    p = sub.add_parser("dashboard", help="บนเครื่องเรา")
    p.add_argument("--agent", default="http://127.0.0.1:18765", help="agent ผ่าน SSH tunnel")
    p.add_argument("--port", type=int, default=8766)
    p.add_argument("--capture", action="store_true")
    p.add_argument("--interval", type=float, default=FRAME_INTERVAL_S)
    p.add_argument("--frames-dir", default="./timelapse-frames")
    p.add_argument("--storage-state", default=None, help="Playwright storage state ของ Vast.ai (นอก repository)")
    p.add_argument("--vast-every", type=float, default=60.0)
    p.add_argument("--label", default=None, help="ป้ายเครื่องที่ต้องเห็นในหน้า Instances")
    p.add_argument("--blur-selector", default=None, help="CSS selector เพิ่มเติมที่ต้องเบลอ")
    p.add_argument("--ssh-target", default=None, help="root@<host>")
    p.add_argument("--ssh-port", type=int, default=None)
    p.add_argument("--ssh-key", default=None)
    p.add_argument("--remote-frames", default="~/evidence/evidence/live/timelapse/frames")
    sub.add_parser("selftest", help="ไม่ต้องมี GPU/Vast/ssh")
    a = ap.parse_args()
    if a.cmd == "agent":
        cmd_dashboard_agent(a)
    elif a.cmd == "dashboard":
        cmd_dashboard(a)
    else:
        selftest()


if __name__ == "__main__":
    main()
