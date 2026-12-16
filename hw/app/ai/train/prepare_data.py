#!/usr/bin/env python3
"""M1 · download katanaml-org/invoices-donut-data-v1 (train + validation ONLY) and write
results/train/split.json, results/train/DATA-CARD.md, results/train/prompt.md.

Phase: `setup`.  The `test` split parquet is never downloaded.

ids: `train_0000` … `train_0424`, `val_0000` … `val_0049` (row order of the pinned parquet).
sha256: sha256 of the original image bytes stored in the parquet (JPG).
"""
from __future__ import annotations

import argparse
import collections
import json
import re
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common as C  # noqa: E402


def download(split: str) -> Path:
    from huggingface_hub import hf_hub_download

    return Path(
        hf_hub_download(
            repo_id=C.DATASET_REPO,
            repo_type="dataset",
            filename=C.DATASET_FILES[split],
            revision=C.DATASET_REVISION,
            cache_dir=str(C.DATA_DIR / "hf"),
        )
    )


def load_rows(split: str) -> list[dict]:
    """[{id, sha256, image: bytes, ground_truth: str}] in parquet row order."""
    import pyarrow.parquet as pq

    if split not in C.DATASET_FILES:
        raise ValueError(f"split {split!r} is not allowed (test is forbidden)")
    table = pq.read_table(download(split), columns=["image", "ground_truth"])
    prefix = "train" if split == "train" else "val"
    rows = []
    for i, (img, gt) in enumerate(zip(table.column("image").to_pylist(), table.column("ground_truth").to_pylist())):
        b = img["bytes"]
        rows.append({"id": f"{prefix}_{i:04d}", "sha256": C.sha256_bytes(b), "image": b, "ground_truth": gt})
    return rows


def load_split_checked(split: str) -> list[dict]:
    """Rows of a split, verified against results/train/split.json (same ids and sha256)."""
    rows = load_rows(split)
    sj = json.loads((C.RESULTS_DIR / "split.json").read_text())
    key = "train" if split == "train" else "val"
    want = [(e["id"], e["sha256"]) for e in sj[key]]
    got = [(r["id"], r["sha256"]) for r in rows]
    if want != got:
        raise SystemExit(f"split.json mismatch for {split}; rerun prepare_data.py")
    return rows


def _date_shape(s: str | None) -> str:
    if s is None:
        return "null"
    return re.sub(r"[0-9]", "9", re.sub(r"[A-Za-z]", "a", s))


def summarize(rows: list[dict]) -> dict:
    from PIL import Image
    import io

    fields = [C.gt_fields(r["ground_truth"]) for r in rows]
    truths = [C.truth_answer(f) for f in fields]
    out: dict = {"n": len(rows)}
    present = {}
    for k in C.TEXT_FIELDS:
        present[k] = sum(t[k] is not None for t in truths)
    for src, dst in C.MONEY_FIELDS:
        present[src + " (raw)"] = sum(f[src] not in (None, "") for f in fields)
        present[dst + " (parsed)"] = sum(t[dst] is not None for t in truths)
    out["present"] = present
    gross = [t["gross_c"] for t in truths if t["gross_c"] is not None]
    out["gross_c"] = {
        "min": min(gross) if gross else None,
        "median": int(statistics.median(gross)) if gross else None,
        "max": max(gross) if gross else None,
        ">=1000000 (R2)": sum(g >= 1_000_000 for g in gross),
    }
    d_hist = collections.Counter()
    for t in truths:
        if None in (t["net_c"], t["vat_c"], t["gross_c"]):
            d_hist["n/a"] += 1
        else:
            d = abs(t["net_c"] + t["vat_c"] - t["gross_c"])
            d_hist["D=0" if d == 0 else "D=1" if d == 1 else "D>1"] += 1
    out["D"] = dict(d_hist)
    out["date_shapes"] = dict(collections.Counter(_date_shape(t["invoice_date"]) for t in truths).most_common(5))
    out["unparsed_amount_examples"] = [
        f[src] for f, t in zip(fields, truths) for src, dst in C.MONEY_FIELDS if f[src] not in (None, "") and t[dst] is None
    ][:5]
    sizes = collections.Counter()
    for r in rows:
        with Image.open(io.BytesIO(r["image"])) as im:
            sizes[f"{im.size[0]}x{im.size[1]} {im.format}"] += 1
    out["image_sizes"] = dict(sizes.most_common(5))
    out["target_tokens_chars"] = {
        "mean": round(statistics.mean(len(C.target_text(f)) for f in fields), 1),
        "max": max(len(C.target_text(f)) for f in fields),
    }
    return out


def write_data_card(stats: dict, path: Path) -> None:
    tr, va = stats["train"], stats["validation"]
    w, h = C.target_size(2481, 3508)
    lines = [
        "# DATA-CARD · InvoiceFlow (B09 · M1)",
        "",
        f"- Dataset: [`{C.DATASET_REPO}`](https://huggingface.co/datasets/{C.DATASET_REPO}) · MIT · revision `{C.DATASET_REVISION}`",
        f"- ป้ายเครื่อง `{C.TAG}` · สร้างเมื่อ {C.utc_now_iso()}",
        "- ดาวน์โหลดเฉพาะไฟล์ parquet ของ split `train` และ `validation` · **split `test` (26 ใบ) ไม่ถูกดาวน์โหลดเลย** จึงไม่ถูกใช้เทรน เลือก checkpoint หรือปรับ prompt",
        "- `id` = `train_NNNN` / `val_NNNN` ตามลำดับแถวของ parquet · `sha256` = sha256 ของไฟล์ภาพ JPG ต้นฉบับ (ใน `split.json`)",
        f"- ภาพที่ส่งให้โมเดล: `image_size` = {C.IMAGE_SIZE} (ด้านยาว {C.IMAGE_SIZE} ปัดพหุคูณ 32) → {w}×{h} JPEG q{C.JPEG_QUALITY} · ใช้ค่าเดียวทั้งเทรน วัด และ Serving",
        "",
        "## จำนวนรายการ",
        "",
        "| ชุด | จำนวน | ที่โจทย์กำหนด | ภาพซ้ำ (sha256) |",
        "|---|---|---|---|",
        f"| train | {tr['n']} | 425 | {stats['dup_train']} |",
        f"| validation | {va['n']} | 50 | {stats['dup_val']} |",
        f"| **รวม** | **{tr['n'] + va['n']}** | **475** | ภาพที่อยู่ทั้ง 2 ชุด: {stats['overlap']} |",
        "",
        "## จำนวนรายการแยกตามช่อง (ช่องที่มีค่าในเฉลย)",
        "",
        "| ช่อง | train | validation |",
        "|---|---|---|",
    ]
    for k in tr["present"]:
        lines.append(f"| `{k}` | {tr['present'][k]} | {va['present'][k]} |")
    lines += [
        "",
        "ยอดเงินแปลงเป็นเซนต์ตามโจทย์ §2 (ตัด `$` และช่องว่าง → `,` เป็นจุดทศนิยม → ×100 ปัดเป็นจำนวนเต็ม)",
        "",
        "## การกระจายของยอดและกติกา",
        "",
        "| ค่า | train | validation |",
        "|---|---|---|",
    ]
    for k in tr["gross_c"]:
        lines.append(f"| `gross_c` {k} | {tr['gross_c'][k]} | {va['gross_c'][k]} |")
    for k in sorted(set(tr["D"]) | set(va["D"])):
        lines.append(f"| D = \\|net_c + vat_c − gross_c\\| : {k} | {tr['D'].get(k, 0)} | {va['D'].get(k, 0)} |")
    lines += [
        "",
        "## รูปแบบวันที่ (5 แบบที่พบมากที่สุด · 9 = ตัวเลข · a = ตัวอักษร)",
        "",
        f"- train: {tr['date_shapes']}",
        f"- validation: {va['date_shapes']}",
        "",
        "## ภาพต้นฉบับ",
        "",
        f"- train: {tr['image_sizes']}",
        f"- validation: {va['image_sizes']}",
        "",
        "## อื่น ๆ",
        "",
        f"- ความยาวคำตอบเป้าหมาย (ตัวอักษร): train {tr['target_tokens_chars']} · validation {va['target_tokens_chars']}",
        f"- ยอดเงินในเฉลยที่แปลงเป็นเซนต์ไม่ได้ (ตัวอย่าง): train {tr['unparsed_amount_examples']} · validation {va['unparsed_amount_examples']}",
        "- ข้อจำกัด: ใบแจ้งหนี้สังเคราะห์ภาษาอังกฤษ แม่แบบไม่กี่แบบ · ยอดเงินใช้ `,` เป็นจุดทศนิยมและช่องว่างคั่นหลักพัน · ชุดวัดผลลับ 100 ใบรูปแบบเดียวกัน",
        "",
    ]
    path.write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.parse_args()
    C.RESULTS_DIR.mkdir(parents=True, exist_ok=True)
    C.DATA_DIR.mkdir(parents=True, exist_ok=True)

    rows = {s: load_rows(s) for s in ("train", "validation")}
    for s, n in C.EXPECTED_COUNTS.items():
        if len(rows[s]) != n:
            raise SystemExit(f"{s}: expected {n} rows, got {len(rows[s])}")
    sha_tr = [r["sha256"] for r in rows["train"]]
    sha_va = [r["sha256"] for r in rows["validation"]]

    split = {
        "tag": C.TAG,
        "dataset": C.DATASET_REPO,
        "revision": C.DATASET_REVISION,
        "train": [{"id": r["id"], "sha256": r["sha256"]} for r in rows["train"]],
        "val": [{"id": r["id"], "sha256": r["sha256"]} for r in rows["validation"]],
    }
    (C.RESULTS_DIR / "split.json").write_text(json.dumps(split, indent=1) + "\n", encoding="utf-8")

    stats = {s: summarize(rows[s]) for s in rows}
    stats["dup_train"] = len(sha_tr) - len(set(sha_tr))
    stats["dup_val"] = len(sha_va) - len(set(sha_va))
    stats["overlap"] = len(set(sha_tr) & set(sha_va))
    write_data_card(stats, C.RESULTS_DIR / "DATA-CARD.md")
    C.write_prompt_md(C.RESULTS_DIR / "prompt.md")
    print(json.dumps({"train": len(rows["train"]), "val": len(rows["validation"]), "overlap": stats["overlap"],
                      "out": str(C.RESULTS_DIR)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
