#!/usr/bin/env python3
"""Track B closed-loop streamed capacity test. Every sent request is persisted."""
from __future__ import annotations
import argparse, asyncio, datetime as dt, gzip, json, math, os, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"train"))
import common as C

LEVELS={"c1":[1,2,4,8,16,32,64,128,256,512],"c2":[1,2,4,8,16,32,64,128,256,512],"c3":[1,2,4,8,16,32,64,128,256,512]}
def iso(t): return dt.datetime.fromtimestamp(t,dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00","Z")
def parse_iso(s): return dt.datetime.fromisoformat(s.replace("Z","+00:00")).timestamp() if s else None
def nearest(xs,q): return sorted(xs)[max(0,math.ceil(q*len(xs))-1)] if xs else None
def load_items(folder,manifest,nonce):
    import csv
    p=Path(manifest).expanduser() if manifest else Path(folder).expanduser()/"manifest.csv"
    with p.open(newline="",encoding="utf-8-sig") as f: rows=list(csv.DictReader(f))
    ids=C.order_ids(nonce,[r["id"].strip() for r in rows])
    return [(i,Path(folder).expanduser()/i) for i in ids]
def one_request(args, item_id, path, config,n,run,user,level_start,client_start):
    start=None; rid=ups=None; status=0; first=None; end=None; ntok=0; broken=False; error=None; started=False; done=False
    try:
        jpeg=C.prepare_image_bytes(path.read_bytes()); body=C.request_body(args.model,jpeg,stream=True); body["stream_options"]={"include_usage":True}
        req=urllib.request.Request(args.endpoint.rstrip("/")+"/v1/chat/completions",data=json.dumps(body).encode(),method="POST",headers={"Content-Type":"application/json","Authorization":"Bearer "+args.api_key})
        start=time.time()
        with urllib.request.urlopen(req,timeout=args.timeout) as r:
            status=r.status; rid=r.headers.get("X-Request-Id"); ups=r.headers.get("X-Upstream"); started=True
            for raw in r:
                if not raw.strip(): continue
                line=raw.decode("utf-8",errors="replace").strip()
                if not line.startswith("data:"): continue
                data=line[5:].strip()
                if data=="[DONE]": done=True; end=time.time(); break
                try: chunk=json.loads(data)
                except ValueError: continue
                choices=chunk.get("choices") or []
                if choices:
                    delta=choices[0].get("delta") or {}; content=delta.get("content")
                    if isinstance(content,str) and content and first is None: first=time.time()
                usage=chunk.get("usage")
                if usage and usage.get("completion_tokens") is not None: ntok=int(usage["completion_tokens"])
            if end is None: end=time.time()
            if not done: broken=(status==200); error="stream ended before [DONE]"
            if status!=200: error=f"http {status}"
            elif ntok<2: error=error or "completion_tokens < 2"
    except urllib.error.HTTPError as e:
        status=e.code; rid=e.headers.get("X-Request-Id"); ups=e.headers.get("X-Upstream"); end=time.time(); error=f"http {status}"
    except Exception as e:
        if start is None: start=time.time()
        end=time.time(); error=f"{type(e).__name__}: {e}"[:300]
        broken=bool(started)
    if start is None: start=time.time()
    tfirst=iso(first) if first is not None else None; tend=iso(end) if end is not None else None
    ttft=(first-start)*1000 if first is not None else None
    speed=(ntok-1)/max(end-first,0.001) if first is not None and end is not None and ntok>=2 else None
    return {"tag":C.TAG,"request_id":rid,"x_upstream":ups,"status":status,"error":error,"config":config,"n":n,"run":run,"user":user,"item_id":item_id,"level_start":level_start,"t_start":iso(start),"t_first":tfirst,"t_end":tend,"completion_tokens":ntok,"stream_broken":broken,"_ttft":ttft,"_speed":speed}
def summarize(config,levels,raw,slo,warmup=10.0,duration=60.0):
    successful=[]; alllevels=[]; capacity=0
    for n,run,level_start in levels:
        start=parse_iso(level_start); window=[r for r in raw if r["config"]==config and r["n"]==n and r["run"]==run and start+warmup<=parse_iso(r["t_start"])<start+warmup+duration]
        good=[r for r in window if r["error"] is None and not r["stream_broken"] and r["completion_tokens"]>=2 and r["_ttft"] is not None and r["_speed"] is not None]
        errors=len(window)-len(good); er=errors/len(window)*100 if window else 100.0
        p95=nearest([r["_ttft"] for r in good],.95); p5=nearest([r["_speed"] for r in good],.05)
        passed=bool(window and p95 is not None and p95<=slo["ttft_ms"] and p5 is not None and p5>=slo["speed_tps"] and er<1)
        alllevels.append({"n":n,"run":run,"requests":len(window),"error_rate_pct":er,"throughput_rps":len(good)/duration,"ttft_p95_ms":p95,"speed_p5_tps":p5,"tokens_per_s":sum(r["completion_tokens"] for r in good)/duration,"pass":passed})
        if passed and run==1: capacity=max(capacity,n)
        successful.extend(good)
    return {"capacity":capacity,"levels":alllevels}
def main():
    ap=argparse.ArgumentParser(description=__doc__); ap.add_argument("--config",choices=["c1","c2","c3"],required=True,help="must match the B10 NGINX/vLLM profile currently running"); ap.add_argument("--endpoint",default="http://127.0.0.1:8080"); ap.add_argument("--api-key",default=os.environ.get("AI_API_KEY","")); ap.add_argument("--model",default="invoiceflow"); ap.add_argument("--hidden-dir",default="~/hw/hidden_eval"); ap.add_argument("--manifest",default=""); ap.add_argument("--nonce",default=os.environ.get("NONCE","")); ap.add_argument("--results",default=""); ap.add_argument("--warmup",type=float,default=10); ap.add_argument("--duration",type=float,default=60); ap.add_argument("--timeout",type=float,default=60); ap.add_argument("--levels",default=""); ap.add_argument("--allow-short",action="store_true"); ap.add_argument("--slo-ttft-ms",type=float,default=3000); ap.add_argument("--slo-speed-tps",type=float,default=15.0)
    a=ap.parse_args()
    if not a.api_key: ap.error("set AI_API_KEY")
    if (a.warmup!=10 or a.duration!=60) and not a.allow_short: ap.error("official protocol uses --warmup 10 --duration 60; --allow-short is for smoke checks")
    if not a.nonce: ap.error("NONCE required to derive hidden input ORDER")
    phase=Path(os.environ.get("HW_PHASE_FILE",str(Path.home()/"hw"/"PHASE"))).expanduser()
    if phase.exists() and phase.read_text().strip()!="load": ap.error(f"PHASE must be load: {phase}")
    configs=[a.config]
    levels_override=[int(x) for x in a.levels.split(",") if x] if a.levels else None
    if any(n<1 for n in (levels_override or [])): ap.error("levels must be positive")
    if len(a.nonce)!=12 or any(c not in "abcdefghijklmnopqrstuvwxyz0123456789" for c in a.nonce): ap.error("NONCE must be 12 characters [a-z0-9]")
    items=load_items(a.hidden_dir,a.manifest or None,a.nonce)
    out=Path(a.results).expanduser() if a.results else Path(os.environ.get("HW_RESULTS",str(Path.home()/"hw"/"results"))).expanduser()/"serving"; out.mkdir(parents=True,exist_ok=True)
    raw_path=out/"loadgen_raw.jsonl"; summary_path=out/"summary.json"; all_raw=[]; all_levels=[]
    prior=[]
    if raw_path.exists():
        for line in raw_path.read_text().splitlines():
            try: prior.append(json.loads(line))
            except ValueError: continue
    for config in configs:
        ns=levels_override or LEVELS[config]; failures=0
        for n in ns:
            run=max([int(x.get("run",0)) for x in prior if x.get("config")==config and int(x.get("n",-1))==n]+[0])+1
            level_start=iso(time.time()); stop_at=time.monotonic()+a.warmup+a.duration
            print(f"{config} n={n}: warm-up {a.warmup:g}s + measure {a.duration:g}s",flush=True)
            loop=asyncio.new_event_loop(); asyncio.set_event_loop(loop); executor=ThreadPoolExecutor(max_workers=n); loop.set_default_executor(executor); rows=[]
            async def worker(user):
                index=user
                while time.monotonic()<stop_at:
                    ident,path=items[index%len(items)]; index+=n
                    row=await loop.run_in_executor(None,one_request,a,ident,path,config,n,run,user,level_start,time.time())
                    rows.append(row)
            tasks=[loop.create_task(worker(u)) for u in range(n)]
            try:
                loop.run_until_complete(asyncio.sleep(a.warmup+a.duration))
                loop.run_until_complete(asyncio.gather(*tasks,return_exceptions=True))
            finally:
                for t in tasks: t.cancel()
                loop.run_until_complete(asyncio.gather(*tasks,return_exceptions=True))
                executor.shutdown(wait=True,cancel_futures=True)
                loop.close()
            with raw_path.open("a",encoding="utf-8") as f:
                for r in rows:  # copy without _ttft/_speed: summarize() below still needs them on rows
                    f.write(json.dumps({k:v for k,v in r.items() if not k.startswith("_")},ensure_ascii=False)+"\n")
            all_raw.extend(rows); all_levels.append((config,n,run,level_start))
            stat=summarize(config,[(n,run,level_start)],[r for r in rows],{"ttft_ms":a.slo_ttft_ms,"speed_tps":a.slo_speed_tps},a.warmup,a.duration)["levels"][0]
            failures=failures+1 if not stat["pass"] else 0
            print(f"  requests={stat['requests']} errors={stat['error_rate_pct']:.2f}% p95ttft={stat['ttft_p95_ms']} p5speed={stat['speed_p5_tps']} pass={stat['pass']}",flush=True)
            if failures>=2: print(f"stopping {config}: two consecutive SLO failures",flush=True); break
    # Re-read raw output to include prior config runs for summaries, preserving the first run semantics.
    persisted=[]
    if raw_path.exists():
        for line in raw_path.read_text().splitlines():
            x=json.loads(line); x["_ttft"]=(parse_iso(x["t_first"])-parse_iso(x["t_start"]))*1000 if x.get("t_first") else None
            x["_speed"]=(x["completion_tokens"]-1)/max(parse_iso(x["t_end"])-parse_iso(x["t_first"]),.001) if x.get("t_first") and x.get("t_end") and x["completion_tokens"]>=2 else None; persisted.append(x)
    summary={"tag":C.TAG,"slo":{"ttft_ms":a.slo_ttft_ms,"speed_tps":a.slo_speed_tps,"error_rate_pct_exclusive":1},"c1":{"capacity":0,"levels":[]},"c2":{"capacity":0,"levels":[]},"c3":{"capacity":0,"levels":[]}}
    if summary_path.exists():
        try:
            previous=json.loads(summary_path.read_text())
            if previous.get("tag")==C.TAG and previous.get("slo")==summary["slo"]: summary.update({k:previous[k] for k in ("c1","c2","c3") if k in previous})
        except (OSError,ValueError): pass
    for config in configs:
        unique={(x["config"],int(x["n"]),int(x["run"]),x["level_start"]) for x in persisted if x.get("config")==config}
        level_meta=sorted([(n,r,t) for _,n,r,t in unique],key=lambda x:(x[0],x[1],x[2]))
        summary[config]=summarize(config,level_meta,persisted,{"ttft_ms":a.slo_ttft_ms,"speed_tps":a.slo_speed_tps},a.warmup,a.duration)
    summary_path.write_text(json.dumps(summary,indent=2)+"\n",encoding="utf-8"); print(f"wrote {raw_path} and {summary_path}")
    if raw_path.exists() and raw_path.stat().st_size>50*1024*1024:
        with raw_path.open("rb") as src,gzip.open(str(raw_path)+".gz","wb",compresslevel=6) as gz: gz.writelines(src)
        raw_path.unlink(); print(f"compressed raw log: {raw_path}.gz")
if __name__=="__main__": main()
