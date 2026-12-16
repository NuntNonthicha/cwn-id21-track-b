#!/usr/bin/env python3
"""Refresh dashboard status JSON from live training/eval outputs and nvidia-smi."""
import argparse,csv,gzip,json,os,subprocess,time
from pathlib import Path

def read_csv_last(path):
    try:
        with path.open(newline="",encoding="utf-8") as f:
            rows=csv.DictReader(f); last=None
            for last in rows: pass
            return last or {}
    except (OSError,UnicodeError): return {}
def read_csv_values(path,key):
    try:
        with path.open(newline="",encoding="utf-8") as f: rows=list(csv.DictReader(f))
        return [float(row[key]) for row in rows[-80:] if row.get(key) not in (None,"")]
    except (OSError,UnicodeError,ValueError,KeyError): return []
def read_jsonl(path):
    result=[]
    try:
        opener=gzip.open if str(path).endswith(".gz") else open
        with opener(path,"rt",encoding="utf-8") as f:
            for line in f:
                try: result.append(json.loads(line))
                except ValueError: pass
    except OSError: pass
    return result
def command(args):
    try: return subprocess.run(args,capture_output=True,text=True,timeout=5,check=False).stdout.strip()
    except (OSError,subprocess.TimeoutExpired): return ""
def gather(a):
    train=Path(a.results).expanduser()/"train"; quality=Path(a.results).expanduser()/"quality"
    instance={}
    if a.instance_json:
        try: instance=json.loads(Path(a.instance_json).expanduser().read_text())
        except (OSError,ValueError): pass
    tr=read_csv_last(train/"train-log.csv"); val=read_csv_last(train/"val-log.csv")
    baseline=read_jsonl(quality/"baseline_predictions.jsonl"); trained=read_jsonl(quality/"predictions.jsonl")
    predictions=baseline+trained; upstreams={}; errors=0
    for row in predictions:
        if row.get("error"): errors+=1
        up=row.get("x_upstream")
        if up: upstreams[up]=upstreams.get(up,0)+1
    gpu_rows=[]; smi=command(["/usr/bin/nvidia-smi","--query-gpu=name,utilization.gpu,memory.used,memory.total","--format=csv,noheader,nounits"])
    for line in smi.splitlines():
        parts=[x.strip() for x in line.split(",")]
        if len(parts)>=4:
            try: gpu_rows.append({"name":parts[0],"util":int(parts[1]),"memory_used":int(parts[2]),"memory_total":int(parts[3])})
            except ValueError: pass
    phase_file=Path(a.phase_file).expanduser(); phase=phase_file.read_text().strip() if phase_file.exists() else "unknown"
    commit=command(["git","-C",a.evidence_repo,"rev-parse","--short","HEAD"]) if a.evidence_repo else ""
    return {"phase":phase,"nonce":os.environ.get("NONCE",""),"commit":commit,"instance":{"label":instance.get("label",instance.get("name")),"id":instance.get("id",instance.get("instance_id")),"gpu_count":instance.get("num_gpus",instance.get("gpu_count")),"uptime":instance.get("uptime"),"rate_per_hour":instance.get("dph_total",instance.get("rate_per_hour"))},"gpus":gpu_rows,"nvidia_smi":smi,"train":{"loss":tr.get("train_loss"),"val_loss":val.get("val_loss"),"step":tr.get("step"),"metric":val.get("val_metric"),"percent":0,"train_history":read_csv_values(train/"train-log.csv","train_loss"),"val_history":read_csv_values(train/"val-log.csv","val_loss")},"eval":{"done":len(predictions),"total":int(a.eval_items)*2,"errors":errors,"baseline":len(baseline),"trained":len(trained),"upstreams":upstreams}}
def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("--results",default=os.environ.get("HW_RESULTS",str(Path.home()/"hw"/"results"))); p.add_argument("--out",default="status.json"); p.add_argument("--instance-json",default=""); p.add_argument("--phase-file",default=str(Path.home()/"hw"/"PHASE")); p.add_argument("--evidence-repo",default=str(Path.home()/"evidence")); p.add_argument("--eval-items",type=int,default=26); p.add_argument("--interval",type=float,default=5); p.add_argument("--once",action="store_true"); a=p.parse_args(); out=Path(a.out).expanduser(); out.parent.mkdir(parents=True,exist_ok=True)
    while True:
        data=gather(a); tmp=out.with_suffix(out.suffix+".tmp"); tmp.write_text(json.dumps(data,indent=2)+"\n",encoding="utf-8"); tmp.replace(out)
        if a.once: break
        time.sleep(max(1,a.interval))
if __name__=="__main__": main()
