"""Shared constants and helpers for B09 (train / validation eval / serving).

Everything that must be IDENTICAL between training, validation eval, the hidden-set
eval and serving lives here: prompt, image resize rule, money->cents conversion,
answer parsing, conf_pct and the metric formulas (problems/03_invoiceflow.md §2, §4, §6).

Only stdlib + Pillow at import time so serving / eval scripts can reuse it cheaply.
"""
from __future__ import annotations

import base64
import datetime as _dt
import hashlib
import io
import json
import math
import os
import re
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from pathlib import Path

# --------------------------------------------------------------------------- identity
TAG = os.environ.get("STUDENT_TAG", "hw-21b-2ogiw8")
EXPECTED_SEED = int(os.environ.get("EXPECTED_SEED", "1958928984"))  # REQUIREMENTS.md line 5
BASE_MODEL = "Qwen/Qwen3-VL-2B-Instruct"
DATASET_REPO = "katanaml-org/invoices-donut-data-v1"
DATASET_REVISION = os.environ.get("DATASET_REVISION", "d2cde298e79c94fb05bc320999deb4b7889b0464")
# Only these two files are ever downloaded. The `test` split (26 rows) is never fetched.
DATASET_FILES = {
    "train": "data/train-00000-of-00001-a5c51039eab2980a.parquet",
    "validation": "data/validation-00000-of-00001-b8a5c4a6237baf25.parquet",
}
EXPECTED_COUNTS = {"train": 425, "validation": 50}

# --------------------------------------------------------------------------- paths
HW_HOME = Path(os.environ.get("HW_HOME", "~/hw")).expanduser()
RESULTS_DIR = Path(os.environ.get("HW_RESULTS", str(HW_HOME / "results"))).expanduser() / "train"
WEIGHTS_DIR = RESULTS_DIR / "weights"
DATA_DIR = Path(os.environ.get("HW_DATA", str(HW_HOME / "data"))).expanduser()
WORK_DIR = Path(os.environ.get("HW_WORK", str(HW_HOME / "work"))).expanduser()

# --------------------------------------------------------------------------- generation
MAX_TOKENS = 256
TEMPERATURE = 0

# --------------------------------------------------------------------------- image_size
# Longest edge 1280 px, each side rounded to a multiple of 32 (Qwen3-VL patch 16 x merge 2)
# so the HF / vLLM processor never resizes again.  2481x3508 (A4) -> 896x1280 = 1120 visual tokens.
IMAGE_SIZE = int(os.environ.get("IMAGE_SIZE", "1280"))
IMAGE_MULTIPLE = 32
JPEG_QUALITY = 90

# --------------------------------------------------------------------------- serving names (ai/serve/cluster.sh)
# vLLM serves the base model as --served-model-name (default invoiceflow-vlm) and the LoRA via
# --lora-modules invoiceflow=<adapter dir>.  Baseline = base name, trained = LoRA name, same server.
SERVED_BASE_NAME = os.environ.get("SERVED_MODEL_NAME", "invoiceflow-vlm")
SERVED_LORA_NAME = os.environ.get("SERVED_LORA_NAME", "invoiceflow")

SYSTEM_PROMPT = (
    "You read one invoice image. Reply with exactly one JSON object and nothing else, "
    "keys in this order: {\"invoice_no\": \"...\", \"invoice_date\": \"...\", \"seller\": \"...\", "
    "\"client\": \"...\", \"net\": \"...\", \"vat\": \"...\", \"gross\": \"...\"}. "
    "Copy amounts exactly as printed. Use null for any field you cannot read."
)
USER_TEXT = "Extract the invoice header and summary totals as JSON."

TEXT_FIELDS = ("invoice_no", "invoice_date", "seller", "client")
MONEY_FIELDS = (("net", "net_c"), ("vat", "vat_c"), ("gross", "gross_c"))
OUTPUT_KEYS = TEXT_FIELDS + ("net", "vat", "gross")


# --------------------------------------------------------------------------- nonce
def seed_from_nonce(nonce: str) -> int:
    return int(hashlib.sha256(nonce.encode()).hexdigest()[:8], 16)


def get_nonce_and_seed(required: bool = True) -> tuple[str | None, int]:
    """NONCE comes from env (never committed). Verified against tag + expected SEED."""
    nonce = os.environ.get("NONCE", "").strip()
    if not nonce:
        if required:
            raise SystemExit("NONCE env var is required (12 chars a-z0-9 issued on T0)")
        return None, EXPECTED_SEED
    if not re.fullmatch(r"[a-z0-9]{12}", nonce):
        raise SystemExit(f"NONCE must be 12 chars [a-z0-9], got {len(nonce)} chars")
    nonce6 = TAG.rsplit("-", 1)[-1]
    if not nonce.startswith(nonce6):
        raise SystemExit(f"NONCE does not match tag {TAG} (nonce6={nonce6})")
    seed = seed_from_nonce(nonce)
    if EXPECTED_SEED and seed != EXPECTED_SEED:
        raise SystemExit(f"SEED {seed} != expected {EXPECTED_SEED}; wrong NONCE?")
    return nonce, seed


def order_ids(nonce: str, ids: list[str]) -> list[str]:
    return sorted(ids, key=lambda i: hashlib.sha256(f"{nonce}:{i}".encode()).hexdigest())


def hidden_input(folder, ident: str) -> Path:
    """The T0 zip names files <id>.jpg while manifest.csv lists bare ids: accept both."""
    folder = Path(folder).expanduser()
    for name in (ident, ident + ".jpg", ident + ".jpeg", ident + ".png"):
        if (folder / name).is_file():
            return folder / name
    return folder / ident


# --------------------------------------------------------------------------- time
def utc_now_iso() -> str:
    now = _dt.datetime.now(_dt.timezone.utc)
    return now.strftime("%Y-%m-%dT%H:%M:%S.") + f"{now.microsecond // 1000:03d}Z"


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


# --------------------------------------------------------------------------- image
def target_size(w: int, h: int, long_edge: int = IMAGE_SIZE) -> tuple[int, int]:
    s = long_edge / max(w, h)
    nw = max(IMAGE_MULTIPLE, int(round(w * s / IMAGE_MULTIPLE)) * IMAGE_MULTIPLE)
    nh = max(IMAGE_MULTIPLE, int(round(h * s / IMAGE_MULTIPLE)) * IMAGE_MULTIPLE)
    return nw, nh


def prepare_image_bytes(raw: bytes, long_edge: int = IMAGE_SIZE) -> bytes:
    """Original JPG/PNG bytes -> resized RGB JPEG bytes. The ONLY resize used anywhere."""
    from PIL import Image, ImageOps

    img = Image.open(io.BytesIO(raw))
    img = ImageOps.exif_transpose(img).convert("RGB")
    img = img.resize(target_size(*img.size, long_edge=long_edge), Image.Resampling.BICUBIC)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=JPEG_QUALITY)
    return buf.getvalue()


def image_conforms(w: int, h: int, long_edge: int = IMAGE_SIZE) -> bool:
    """True if (w, h) is already an output of target_size (what serving must receive)."""
    return target_size(w, h, long_edge) == (w, h)


# Fixed vectors so a non-Python client (Dispatcher / Node sharp) can prove it implements the same resize.
IMAGE_TEST_VECTORS = ((2481, 3508), (3508, 2481), (1240, 1754), (1700, 2200), (800, 600))


def image_contract(long_edge: int = IMAGE_SIZE) -> dict:
    """serving-image.json: the single image_size rule for train / validation / serving."""
    return {
        "image_size": long_edge,
        "rule": f"scale so the longest edge = {long_edge} px (keep aspect), round each side to the nearest multiple "
                f"of {IMAGE_MULTIPLE} (min {IMAGE_MULTIPLE}); EXIF transpose -> RGB -> BICUBIC -> JPEG quality {JPEG_QUALITY}",
        "formula": f"s = {long_edge}/max(w,h); W = max({IMAGE_MULTIPLE}, round(w*s/{IMAGE_MULTIPLE})*{IMAGE_MULTIPLE}); "
                   f"H = max({IMAGE_MULTIPLE}, round(h*s/{IMAGE_MULTIPLE})*{IMAGE_MULTIPLE})  (round = Python round, half-to-even)",
        "multiple": IMAGE_MULTIPLE,
        "jpeg_quality": JPEG_QUALITY,
        "resample": "BICUBIC",
        "test_vectors": [{"in": [w, h], "out": list(target_size(w, h, long_edge))} for w, h in IMAGE_TEST_VECTORS],
        "python_helper": "app/ai/train/common.py::prepare_image_bytes  (CLI: app/ai/train/serving_image.py resize IN OUT)",
        "where": {
            "train": "train_lora.py -> common.prepare_image_bytes",
            "validation": "eval_val.py -> common.prepare_image_bytes (http + local)",
            "serving": "client resizes BEFORE POST /v1/chat/completions (Dispatcher, loadgen, eval); vLLM processor does not "
                       "resize again because both sides are multiples of 32 and W*H is far below the processor max_pixels",
        },
        "check": "python3 app/ai/train/serving_image.py check <image the client sent>  -> exit 0 if conforming",
        "request": {"temperature": TEMPERATURE, "max_tokens": MAX_TOKENS, "logprobs": True, "top_logprobs": 1},
        "models": {"baseline": SERVED_BASE_NAME, "trained": SERVED_LORA_NAME},
    }


def image_from_bytes(jpeg: bytes):
    from PIL import Image

    img = Image.open(io.BytesIO(jpeg))
    img.load()
    return img.convert("RGB")


def data_url(jpeg: bytes) -> str:
    return "data:image/jpeg;base64," + base64.b64encode(jpeg).decode()


def chat_messages(jpeg: bytes | None = None) -> list[dict]:
    """OpenAI-style messages (vLLM). With jpeg=None returns HF placeholder form."""
    image_part = {"type": "image_url", "image_url": {"url": data_url(jpeg)}} if jpeg is not None else {"type": "image"}
    return [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": [image_part, {"type": "text", "text": USER_TEXT}]},
    ]


def request_body(model: str, jpeg: bytes, stream: bool = False) -> dict:
    return {
        "model": model,
        "temperature": TEMPERATURE,
        "max_tokens": MAX_TOKENS,
        "stream": stream,
        "logprobs": True,
        "top_logprobs": 1,
        "messages": chat_messages(jpeg),
    }


# --------------------------------------------------------------------------- money
def to_cents(value) -> int | None:
    """§2: drop '$' and every whitespace -> ',' becomes decimal point -> x100, round to int."""
    if value is None or isinstance(value, bool):
        return None
    s = re.sub(r"[\$\s]", "", str(value))
    if not s:
        return None
    s = s.replace(",", ".")
    try:
        d = Decimal(s)
    except InvalidOperation:
        return None
    if not d.is_finite():
        return None
    return int((d * 100).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def clean_text(value) -> str | None:
    if value is None:
        return None
    s = str(value).strip()
    return s or None


# --------------------------------------------------------------------------- ground truth
_GT_KEYS = {
    "invoice_no": ("header", "invoice_no"),
    "invoice_date": ("header", "invoice_date"),
    "seller": ("header", "seller"),
    "client": ("header", "client"),
    "net": ("summary", "total_net_worth"),
    "vat": ("summary", "total_vat"),
    "gross": ("summary", "total_gross_worth"),
}


def _find_key(obj, key: str):
    """First non-empty value of `key` anywhere in nested dicts (skipping `items` lists)."""
    if isinstance(obj, dict):
        v = obj.get(key)
        if v not in (None, ""):
            return v
        for k, sub in obj.items():
            if k == "items":
                continue
            r = _find_key(sub, key)
            if r is not None:
                return r
    return None


def gt_fields(ground_truth: str) -> dict:
    """Dataset `ground_truth` JSON string -> the 7 raw values the model should print.

    Normal rows: gt_parse.header.* / gt_parse.summary.*.  Some rows in the public dataset are
    flat (keys directly under gt_parse) or nested under "None"; those are found by key search.
    """
    gt = json.loads(ground_truth)["gt_parse"]
    out = {}
    for name, (section, key) in _GT_KEYS.items():
        sec = gt.get(section)
        v = sec.get(key) if isinstance(sec, dict) else None
        out[name] = v if v not in (None, "") else _find_key(gt, key)
    return out


def target_text(fields: dict) -> str:
    """Training target = exactly the JSON format the problem asks for (§4)."""
    return json.dumps({k: fields.get(k) for k in OUTPUT_KEYS}, ensure_ascii=False)


def truth_answer(fields: dict) -> dict:
    out = {k: clean_text(fields.get(k)) for k in TEXT_FIELDS}
    for src, dst in MONEY_FIELDS:
        out[dst] = to_cents(fields.get(src))
    out["conf_pct"] = 100
    return out


# --------------------------------------------------------------------------- answer
_GROSS_RE = re.compile(r'"gross"\s*:\s*("([^"]*)"|null)')


def gross_logprobs(text: str, token_logprobs: list[dict]) -> list[dict]:
    """Tokens (top-1) whose character span overlaps the value of `gross` (without quotes)."""
    m = _GROSS_RE.search(text)
    if not m or not token_logprobs:
        return []
    if m.group(2) is not None:
        lo, hi = m.start(2), m.end(2)
    else:
        lo, hi = m.start(1), m.end(1)
    if hi <= lo:  # empty string value: take the closing quote token so conf is defined
        hi = lo + 1
    out, pos = [], 0
    for t in token_logprobs:
        tok = t.get("token") or ""
        start, end = pos, pos + len(tok)
        pos = end
        if end > lo and start < hi:
            out.append({"token": tok, "logprob": float(t["logprob"])})
    return out


def conf_pct_from(lp: list[dict]) -> int:
    if not lp:
        return 0
    s = sum(float(t["logprob"]) for t in lp)
    return max(0, min(100, int(math.floor(math.exp(s) * 100))))


def parse_answer(text: str | None, gross_lp: list[dict]) -> dict | None:
    """raw.text -> answer (strict JSON.parse like the Dispatcher; not an object -> None)."""
    if text is None:
        return None
    try:
        obj = json.loads(text.strip())
    except (ValueError, TypeError):
        return None
    if not isinstance(obj, dict):
        return None
    out = {k: clean_text(obj.get(k)) for k in TEXT_FIELDS}
    for src, dst in MONEY_FIELDS:
        out[dst] = to_cents(obj.get(src))
    out["conf_pct"] = conf_pct_from(gross_lp)
    return out


# --------------------------------------------------------------------------- metrics (§6)
def round1(x: Decimal) -> float:
    return float(x.quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def compute_metrics(rows: list[dict]) -> dict:
    """rows: dicts with `answer` (or None) and `truth`. Null answer = wrong on every field."""
    n = len(rows)
    c_no = c_date = c_gross = c_all = 0
    for r in rows:
        a, t = r.get("answer"), r["truth"]
        if not a:
            continue
        ok_no = a.get("invoice_no") == t.get("invoice_no")
        ok_date = a.get("invoice_date") == t.get("invoice_date")
        ok_gross = a.get("gross_c") == t.get("gross_c")
        c_no += ok_no
        c_date += ok_date
        c_gross += ok_gross
        c_all += ok_no and ok_date and ok_gross
    pct = lambda c: round1(Decimal(c) * 100 / Decimal(n)) if n else 0.0  # noqa: E731
    return {
        "n": n,
        "acc_invoice_no": pct(c_no),
        "acc_invoice_date": pct(c_date),
        "acc_gross": pct(c_gross),
        "acc_all": pct(c_all),
        "correct_all": c_all,
    }


def write_prompt_md(path: Path) -> None:
    w, h = target_size(2481, 3508)
    path.write_text(
        "# prompt.md · InvoiceFlow (B09)\n\n"
        "ชุดเดียวที่ใช้ทั้ง Baseline · โมเดลที่เทรน (ตอนเทรนและวัด) · Serving benchmark · Dispatcher\n"
        f"ที่มาในโค้ด: `app/ai/train/common.py` (`SYSTEM_PROMPT`, `USER_TEXT`, `prepare_image_bytes`)\n\n"
        "## system\n\n```text\n" + SYSTEM_PROMPT + "\n```\n\n"
        "## user (ลำดับ: ภาพ → ข้อความ)\n\n"
        "1. `image_url`: `data:image/jpeg;base64,<ภาพที่ย่อแล้ว>`\n"
        "2. `text`:\n\n```text\n" + USER_TEXT + "\n```\n\n"
        "## ภาพ (`image_size`)\n\n"
        f"- `image_size` = {IMAGE_SIZE}: ด้านยาวสุด {IMAGE_SIZE} px คงอัตราส่วน แล้วปัดแต่ละด้านเป็นพหุคูณของ {IMAGE_MULTIPLE} "
        f"(Qwen3-VL patch 16 × merge 2 จึงไม่ถูกย่อซ้ำใน processor) · ภาพ 2481×3508 → {w}×{h} = {w // 32 * (h // 32)} visual tokens\n"
        f"- แปลง EXIF orientation → RGB → BICUBIC → JPEG quality {JPEG_QUALITY} · ตอนเทรนใช้ภาพที่ถอดจาก JPEG ชุดนี้ จึงตรงพิกเซลกับที่ส่งให้ vLLM\n\n"
        "## พารามิเตอร์การเรียก\n\n"
        f"`temperature = {TEMPERATURE}` · `max_tokens = {MAX_TOKENS}` · `logprobs = true` · `top_logprobs = 1`\n\n"
        "## รูปแบบคำตอบที่เทรน (assistant)\n\n"
        "```json\n" + target_text({"invoice_no": "40378170", "invoice_date": "10/15/2012", "seller": "...", "client": "...",
                                    "net": "$ 8 250,00", "vat": "$ 575,67", "gross": "$ 8 825,67"}) + "\n```\n\n"
        "ค่าแต่ละช่องคือข้อความในเฉลย `gt_parse.header` / `gt_parse.summary` ตรงตัวอักษร · แปลงเป็น `answer` ด้วย `common.parse_answer` "
        "(JSON.parse แบบเข้ม · ตัดช่องว่างหัวท้าย · ยอดเงินเป็นเซนต์ตามโจทย์ §2 · `conf_pct` จาก logprob ของค่า `gross`)\n",
        encoding="utf-8",
    )
