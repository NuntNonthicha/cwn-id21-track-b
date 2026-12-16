#!/usr/bin/env python3
"""90-second c3 failover run; stop GPU 1 at t=30 and restore after t=90."""
from __future__ import annotations
import argparse, datetime as dt, gzip, json, os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent)); import loadgen
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"train")); import common as C

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("--n-users",type=int,default=0,help="defaults to max(1,floor(c3 capacity/2)) from summary.json"); p.add_argument("--endpoint",default="http://127.0.0.1:8080"); p.add_argument("--api-key",default=os.environ.get("AI_API_KEY","")); p.add_argument("--model",default="invoiceflow"); p.add_argument("--hidden-dir",default="~/hw/hidden_eval"); p.add_argument("--manifest",default=""); p.add_argument("--nonce",default=os.environ.get("NONCE","")); p.add_argument("--results",default=""); p.add_argument("--cluster-script",default=""); p.add_argument("--adapter",default=os.environ.get("ADAPTER_PATH","")); p.add_argument("--error-log",default=""); a=p.parse_args()
    if a.n_users<0 or not a.api_key or not a.nonce: p.error("n-users >=0, AI_API_KEY, and NONCE are required")
    cluster=Path(a.cluster_script).expanduser() if a.cluster_script else Path(__file__).resolve().parents[1]/"serve"/"cluster.sh"
    out=Path(a.results).expanduser() if a.results else Path(os.environ.get("HW_RESULTS",str(Path.home()/"hw"/"results"))).expanduser()/"serving"; out.mkdir(parents=True,exist_ok=True)
    phase=Path(os.environ.get("HW_PHASE_FILE",str(Path.home()/"hw"/"PHASE"))).expanduser()
    if phase.exists() and phase.read_text().strip()!="failover": p.error(f"PHASE must be failover: {phase}")
    if not a.n_users:
        try: capacity=int(json.loads((out/"summary.json").read_text())["c3"]["capacity"])
        except Exception: p.error("set --n-users or create serving/summary.json with c3.capacity")
        a.n_users=max(1,capacity//2)
    items=loadgen.load_items(a.hidden_dir,a.manifest or None,a.nonce); start_mono=time.monotonic(); t0=loadgen.iso(time.time()); stop_info={}
    args=argparse.Namespace(endpoint=a.endpoint,api_key=a.api_key,model=a.model,timeout=60)
    def stop_gpu():
        target=start_mono+30
        time.sleep(max(0,target-time.monotonic())); scheduled=time.time()
        cmd=[str(cluster),"kill-gpu","1"]
        proc=subprocess.run(cmd,text=True,capture_output=True,timeout=35)
        stop_info.update(scheduled_utc=loadgen.iso(scheduled),stop_utc=loadgen.iso(time.time()),returncode=proc.returncode,output=(proc.stdout+proc.stderr)[-1000:])
        if proc.returncode: raise RuntimeError("GPU 1 stop command failed: "+stop_info["output"])
    rows=[]
    def user_loop(user):
        idx=user
        while time.monotonic()<start_mono+90:
            ident,path=items[idx%len(items)]; idx+=a.n_users
            rows.append(loadgen.one_request(args,ident,path,"failover",a.n_users,1,user,t0,0))
    with ThreadPoolExecutor(max_workers=a.n_users+1) as pool:
        stop_f=pool.submit(stop_gpu); users=[pool.submit(user_loop,u) for u in range(a.n_users)]
        for f in users: f.result()
        stop_f.result()
    # Start upstream 1 only after the 90-second observation window.
    subprocess.run([str(cluster),"start","c3"]+( ["--adapter",a.adapter] if a.adapter else ["--baseline"]),check=True,timeout=35)
    raw_path=out/"loadgen_raw.jsonl"
    with raw_path.open("a",encoding="utf-8") as f:
        for r in rows:
            r.pop("_ttft",None); r.pop("_speed",None); f.write(json.dumps(r,ensure_ascii=False)+"\n")
    base=loadgen.parse_iso(t0); bins={"0_30":[],"30_40":[],"40_90":[]}
    stop=loadgen.parse_iso(stop_info.get("stop_utc"))  # README: started before 30 s but not finished at the stop -> [30, 40)
    for r in rows:
        age=loadgen.parse_iso(r["t_start"])-base
        if age<30 and stop is not None and (not r.get("t_end") or loadgen.parse_iso(r["t_end"])>stop): age=30
        key="0_30" if age<30 else "30_40" if age<40 else "40_90"
        bins[key].append(r)
    counts={"errors_0_30":sum(bool(x["error"]) for x in bins["0_30"]),"errors_30_40":sum(bool(x["error"]) for x in bins["30_40"]),"errors_40_90":sum(bool(x["error"]) for x in bins["40_90"]),"stream_broken_0_30":sum(x["stream_broken"] for x in bins["0_30"]),"stream_broken_30_40":sum(x["stream_broken"] for x in bins["30_40"]),"stream_broken_40_90":sum(x["stream_broken"] for x in bins["40_90"])}
    error_log=Path(a.error_log).expanduser() if a.error_log else Path(os.environ.get("NGINX_ERROR_LOG",str(Path.home()/"hw"/"results"/"serving"/"nginx_error.log"))).expanduser(); matching=[]
    if error_log and error_log.exists():
        for line in error_log.read_text(errors="replace").splitlines():
            if "8002" in line and ("connect() failed" in line or "upstream" in line): matching.append(line)
    timestamp_ok=False
    if matching and stop_info.get("scheduled_utc"):
        try:
            import re
            actual=loadgen.parse_iso(stop_info["scheduled_utc"])
            for line in matching:
                stamp=re.search(r"\d{4}/\d\d/\d\d \d\d:\d\d:\d\d",line)
                if stamp:
                    logged=dt.datetime.strptime(stamp.group(),"%Y/%m/%d %H:%M:%S").replace(tzinfo=dt.timezone.utc).timestamp()
                    if abs(logged-actual)<=1: timestamp_ok=True; break
        except Exception: timestamp_ok=False
    timeline={"tag":C.TAG,"t0_utc":t0,"stop_utc":stop_info.get("stop_utc"),"scheduled_stop_utc":stop_info.get("scheduled_utc"),"restart_utc":loadgen.iso(time.time()),"stopped_upstreams":["127.0.0.1:8002"],"n_users":a.n_users,"requests_0_30":len(bins["0_30"]),"requests_30_40":len(bins["30_40"]),"requests_40_90":len(bins["40_90"]),**counts,"requests":len(rows),"nginx_error_log_matches":matching[-10:],"error_log_time_within_1s":timestamp_ok,"pass":counts["errors_40_90"]==0 and timestamp_ok}
    (out/"failover_timeline.json").write_text(json.dumps(timeline,indent=2)+"\n")
    sp=out/"summary.json"; summary=json.loads(sp.read_text()) if sp.exists() else {"tag":C.TAG}
    summary["failover"]={"n_users":a.n_users,**counts,"pass":counts["errors_40_90"]==0}  # README: pass = no error in [40, 90)
    sp.write_text(json.dumps(summary,indent=2)+"\n",encoding="utf-8")
    if raw_path.exists() and raw_path.stat().st_size>50*1024*1024:
        with raw_path.open("rb") as src,gzip.open(str(raw_path)+".gz","wb",compresslevel=6) as gz: gz.writelines(src)
        raw_path.unlink()
    print(json.dumps(timeline,indent=2))
if __name__=="__main__": main()
