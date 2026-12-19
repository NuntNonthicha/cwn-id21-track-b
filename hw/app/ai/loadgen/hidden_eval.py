#!/usr/bin/env python3
"""T0 hidden-set eval through local NGINX, no retries, one request per id/model."""
from __future__ import annotations
import argparse, csv, datetime as dt, gzip, hashlib, json, os, sys, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "train"))
import common as C

def utc(): return C.utc_now_iso()
def result_dir():
    root=Path(os.environ.get("HW_RESULTS", str(Path.home()/"hw"/"results"))).expanduser()
    return root/"quality"
def manifest_rows(path):
    with path.open(newline="",encoding="utf-8-sig") as f:
        rows=list(csv.DictReader(f))
    if not rows or not {"id","sha256"}.issubset(rows[0]): raise ValueError("manifest must contain id,sha256")
    ids=[r["id"].strip() for r in rows]
    if any(not x for x in ids) or len(set(ids))!=len(ids): raise ValueError("manifest ids must be nonempty and unique")
    return {r["id".strip()]:r["sha256"].strip().lower() for r in rows}
def call(args, model, item_id, image):
    jpeg=C.prepare_image_bytes(image)
    body=C.request_body(model,jpeg)
    req=urllib.request.Request(args.endpoint.rstrip("/")+"/v1/chat/completions",data=json.dumps(body).encode(),method="POST",headers={"Content-Type":"application/json","Authorization":"Bearer "+args.api_key})
    sent=utc(); status=0; rid=ups=None; text=None; lps=[]; ntok=0; error=None
    try:
        with urllib.request.urlopen(req,timeout=60) as r:
            status=r.status; rid=r.headers.get("X-Request-Id"); ups=r.headers.get("X-Upstream"); data=json.loads(r.read())
        ch=data["choices"][0]; text=ch["message"]["content"]
        lps=[{"token":x["token"],"logprob":float(x["logprob"])} for x in ((ch.get("logprobs") or {}).get("content") or [])]
        ntok=int((data.get("usage") or {}).get("completion_tokens",len(lps)))
        if status!=200: error=f"http {status}"
    except urllib.error.HTTPError as e:
        status=e.code; rid=e.headers.get("X-Request-Id"); ups=e.headers.get("X-Upstream"); error=f"http {status}"
    except Exception as e: error=f"{type(e).__name__}: {e}"[:300]
    gross_lp=C.gross_logprobs(text,lps) if text is not None else []
    answer=C.parse_answer(text,gross_lp) if status==200 and error is None else None
    if status==200 and error is None and (answer is None or not gross_lp): error="unparseable response or missing gross logprobs"; answer=None
    raw={"text":text,"logprobs":gross_lp,"completion_tokens":ntok}
    return {"tag":C.TAG,"id":item_id,"model":"baseline" if model==args.baseline else "trained","request_id":rid,"x_upstream":ups,"t_send":sent,"t_recv":utc(),"status":status,"raw":raw,"answer":answer,"error":error}
def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--hidden-dir",default="~/hw/hidden_eval"); ap.add_argument("--manifest"); ap.add_argument("--endpoint",default="http://127.0.0.1:8080")
    ap.add_argument("--api-key",default=os.environ.get("AI_API_KEY","")); ap.add_argument("--baseline",default="invoiceflow-vlm"); ap.add_argument("--trained",default="invoiceflow")
    ap.add_argument("--results",default=""); ap.add_argument("--resume",action="store_true",help="explicitly permit rerunning an interrupted evaluation")
    a=ap.parse_args(); hidden=Path(a.hidden_dir).expanduser(); manifest=Path(a.manifest).expanduser() if a.manifest else hidden/"manifest.csv"
    out=Path(a.results).expanduser() if a.results else result_dir(); out.mkdir(parents=True,exist_ok=True)
    if not a.api_key: ap.error("set AI_API_KEY")
    phase=Path(os.environ.get("HW_PHASE_FILE",str(Path.home()/"hw"/"PHASE"))).expanduser()
    if phase.exists() and phase.read_text().strip()!="eval": raise SystemExit(f"PHASE must be eval: {phase}")
    marker=out/"eval_started.utc"
    if marker.exists() and not a.resume: raise SystemExit(f"eval start already locked at {marker}; use --resume only for an interrupted run")
    manifest_map=manifest_rows(manifest); nonce=os.environ.get("NONCE","").strip()
    if not nonce: raise SystemExit("NONCE must be set at T0 to derive ORDER")
    if C.seed_from_nonce(nonce)!=C.EXPECTED_SEED: raise SystemExit("NONCE does not match expected seed")
    ordered=C.order_ids(nonce,list(manifest_map)); items=[]
    for ident in ordered:
        p=C.hidden_input(hidden,ident)
        if not p.is_file(): raise SystemExit(f"missing hidden input {p}")
        if hashlib.sha256(p.read_bytes()).hexdigest()!=manifest_map[ident]: raise SystemExit(f"sha256 mismatch for {ident}")
        items.append((ident,p.read_bytes()))
    for dest in (out/"baseline_predictions.jsonl",out/"predictions.jsonl"):
        if dest.exists() and not a.resume: raise SystemExit(f"refusing to overwrite {dest}")
    if not marker.exists():
        try:
            fd=os.open(marker,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o644)
            with os.fdopen(fd,"w") as f: f.write(utc()+"\n")
        except FileExistsError: raise SystemExit("another eval process acquired the T0 lock")
    for label,model,dest in (("baseline",a.baseline,out/"baseline_predictions.jsonl"),("trained",a.trained,out/"predictions.jsonl")):
        results={}
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures={pool.submit(call,a,model,ident,blob):ident for ident,blob in items}
            for fut in as_completed(futures): results[futures[fut]]=fut.result()
        tmp=dest.with_suffix(dest.suffix+".tmp")
        with tmp.open("w",encoding="utf-8") as f:
            for ident,_ in items: f.write(json.dumps(results[ident],ensure_ascii=False)+"\n")
        tmp.replace(dest)
        if dest.stat().st_size>50*1024*1024:
            with dest.open("rb") as src,gzip.open(str(dest)+".gz","wb",compresslevel=6) as gz: gz.writelines(src)
            dest.unlink()
        print(f"{label}: {len(items)} rows -> {dest}{'.gz' if not dest.exists() else ''}",flush=True)
if __name__=="__main__": main()
