#!/usr/bin/env python3
"""Capture 1280px-wide dashboard JPEG frames every 20 seconds."""
import argparse,time
from pathlib import Path

def main():
    p=argparse.ArgumentParser(description=__doc__); p.add_argument("--url",required=True); p.add_argument("--out",required=True); p.add_argument("--phase",choices=["train","eval"],required=True); p.add_argument("--count",type=int,default=0,help="0 captures until interrupted"); a=p.parse_args()
    from playwright.sync_api import sync_playwright
    out=Path(a.out).expanduser(); out.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(headless=True); page=browser.new_page(viewport={"width":1280,"height":720},device_scale_factor=1)
        page.goto(a.url,wait_until="networkidle",timeout=30000); i=1; next_frame=time.monotonic()
        try:
            while not a.count or i<=a.count:
                page.wait_for_timeout(500)
                page.screenshot(path=str(out/f"{a.phase}_{i:04d}.jpg"),type="jpeg",quality=70,full_page=False)
                i+=1; next_frame+=20
                if a.count and i>a.count: break
                time.sleep(max(0,next_frame-time.monotonic()))
        except KeyboardInterrupt: pass
        finally: browser.close()
if __name__=="__main__": main()
