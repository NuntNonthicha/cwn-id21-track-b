# prompt.md · InvoiceFlow (B09)

ชุดเดียวที่ใช้ทั้ง Baseline · โมเดลที่เทรน (ตอนเทรนและวัด) · Serving benchmark · Dispatcher
ที่มาในโค้ด: `app/ai/train/common.py` (`SYSTEM_PROMPT`, `USER_TEXT`, `prepare_image_bytes`)

## system

```text
You read one invoice image. Reply with exactly one JSON object and nothing else, keys in this order: {"invoice_no": "...", "invoice_date": "...", "seller": "...", "client": "...", "net": "...", "vat": "...", "gross": "..."}. Copy amounts exactly as printed. Use null for any field you cannot read.
```

## user (ลำดับ: ภาพ → ข้อความ)

1. `image_url`: `data:image/jpeg;base64,<ภาพที่ย่อแล้ว>`
2. `text`:

```text
Extract the invoice header and summary totals as JSON.
```

## ภาพ (`image_size`)

- `image_size` = 1280: ด้านยาวสุด 1280 px คงอัตราส่วน แล้วปัดแต่ละด้านเป็นพหุคูณของ 32 (Qwen3-VL patch 16 × merge 2 จึงไม่ถูกย่อซ้ำใน processor) · ภาพ 2481×3508 → 896×1280 = 1120 visual tokens
- แปลง EXIF orientation → RGB → BICUBIC → JPEG quality 90 · ตอนเทรนใช้ภาพที่ถอดจาก JPEG ชุดนี้ จึงตรงพิกเซลกับที่ส่งให้ vLLM

## พารามิเตอร์การเรียก

`temperature = 0` · `max_tokens = 256` · `logprobs = true` · `top_logprobs = 1`

## รูปแบบคำตอบที่เทรน (assistant)

```json
{"invoice_no": "40378170", "invoice_date": "10/15/2012", "seller": "...", "client": "...", "net": "$ 8 250,00", "vat": "$ 575,67", "gross": "$ 8 825,67"}
```

ค่าแต่ละช่องคือข้อความในเฉลย `gt_parse.header` / `gt_parse.summary` ตรงตัวอักษร · แปลงเป็น `answer` ด้วย `common.parse_answer` (JSON.parse แบบเข้ม · ตัดช่องว่างหัวท้าย · ยอดเงินเป็นเซนต์ตามโจทย์ §2 · `conf_pct` จาก logprob ของค่า `gross`)
