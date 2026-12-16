#!/usr/bin/env python3
"""B09 · the single image_size rule for train / validation / serving (Dispatcher, loadgen, eval).

  python3 serving_image.py contract [--write PATH]   # print / write serving-image.json
  python3 serving_image.py size W H                  # target size for an original W x H (stdlib only)
  python3 serving_image.py resize IN OUT             # IN (jpg/png) -> OUT jpeg exactly as in training (needs Pillow)
  python3 serving_image.py check FILE [FILE ...]     # exit 0 iff every image already has the serving size (needs Pillow)
  python3 serving_image.py selftest                  # target_size vs contract test vectors (stdlib only)

Serving rule: the client resizes with common.prepare_image_bytes (or an implementation that reproduces
serving-image.json test_vectors) BEFORE sending to vLLM; never send the original scan."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("contract", help="print serving-image.json")
    c.add_argument("--write", default="", help="also write to this path")
    s = sub.add_parser("size", help="target size for W H")
    s.add_argument("w", type=int)
    s.add_argument("h", type=int)
    r = sub.add_parser("resize", help="resize IN -> OUT (jpeg)")
    r.add_argument("src")
    r.add_argument("dst")
    k = sub.add_parser("check", help="exit 0 iff images already conform")
    k.add_argument("files", nargs="+")
    sub.add_parser("selftest", help="check target_size against the contract vectors")
    a = ap.parse_args()

    if a.cmd == "contract":
        text = json.dumps(C.image_contract(), indent=2, ensure_ascii=False) + "\n"
        if a.write:
            Path(a.write).expanduser().parent.mkdir(parents=True, exist_ok=True)
            Path(a.write).expanduser().write_text(text, encoding="utf-8")
        sys.stdout.write(text)
        return 0
    if a.cmd == "size":
        print("%dx%d" % C.target_size(a.w, a.h))
        return 0
    if a.cmd == "selftest":
        bad = [v for v in C.image_contract()["test_vectors"] if list(C.target_size(*v["in"])) != v["out"]
               or not C.image_conforms(*v["out"])]
        print("selftest", "FAIL %s" % bad if bad else "PASS (%d vectors, image_size %d)" % (len(C.IMAGE_TEST_VECTORS), C.IMAGE_SIZE))
        return 1 if bad else 0
    if a.cmd == "resize":
        out = C.prepare_image_bytes(Path(a.src).read_bytes())
        Path(a.dst).write_bytes(out)
        img = C.image_from_bytes(out)
        print("%s -> %s %dx%d" % (a.src, a.dst, *img.size))
        return 0
    from PIL import Image  # check

    rc = 0
    for f in a.files:
        with Image.open(f) as im:
            w, h = im.size
        ok = C.image_conforms(w, h)
        print("%s %s %dx%d (image_size %d)" % ("OK  " if ok else "BAD ", f, w, h, C.IMAGE_SIZE))
        rc |= 0 if ok else 1
    return rc


if __name__ == "__main__":
    sys.exit(main())
