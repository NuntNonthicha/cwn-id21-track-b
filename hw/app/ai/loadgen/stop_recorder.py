#!/usr/bin/env python3
"""Gracefully stop recorder with `kill PID` and wait for its final_push=ok line."""
import argparse,subprocess,time
from pathlib import Path

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("pid",type=int); p.add_argument("--log",required=True); p.add_argument("--timeout",type=float,default=90); a=p.parse_args()
    log=Path(a.log).expanduser()
    subprocess.run(["kill",str(a.pid)],check=True,timeout=5)
    deadline=time.monotonic()+a.timeout
    while time.monotonic()<deadline:
        if log.exists():
            lines=log.read_text(errors="replace").splitlines()
            matching=[x for x in lines if "exit on signal" in x]
            if matching:
                print(matching[-1]);
                if "final_push=ok" not in matching[-1]: raise SystemExit("recorder exited but final_push was not ok")
                return
        time.sleep(.5)
    raise SystemExit("timed out waiting for recorder: exit on signal ... final_push=ok")
if __name__=="__main__": main()
