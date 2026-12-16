# ai/train · B09 · Qwen3-VL-2B + LoRA (InvoiceFlow · แทร็ก B ข้อ 3)

เตรียมข้อมูล → เทรน LoRA (หยุดเองก่อน 40 นาที) → วัด Baseline/Trained บน validation
ไฟล์ผลทั้งหมดเขียน **ขณะรัน** ลง `~/hw/results/train/` บนเครื่องเช่า (เปลี่ยนได้ด้วย `HW_HOME`)

| ไฟล์ | หน้าที่ |
|---|---|
| `common.py` | ค่าที่ต้องเหมือนกันทุกขั้น: prompt · `image_size` · แปลงยอดเป็นเซนต์ (§2) · `parse_answer` · `conf_pct` · สูตร `acc_*` (§6) · NONCE→SEED |
| `prepare_data.py` | M1 · โหลดเฉพาะ parquet `train` (425) + `validation` (50) ที่ revision ตรึงไว้ · **ไม่ดาวน์โหลด `test`** → `split.json` `DATA-CARD.md` `prompt.md` |
| `train_lora.py` | M2 · LoRA 1 GPU · log ทุก optimizer step · eval ท้าย epoch (val_loss + acc_all) · หยุดเองตามงบเวลา · เลือก checkpoint จาก validation → `weights/adapter.tar.gz` |
| `eval_val.py` | M3 · baseline (ไม่มี adapter) + trained บน validation → `val_predictions.jsonl` `val_metrics.json` · `--recompute` ตรวจซ้ำ |
| `serving_image.py` | กติกา `image_size` ชุดเดียวสำหรับ serving: `contract` (→ `serving-image.json` พร้อม test vectors) · `size W H` · `resize IN OUT` · `check FILE` · `selftest` |
| `verify_results.py` | ตรวจเกณฑ์เสร็จทุกข้อ (`--pre` = ไฟล์ก่อนเทรน) รวม seed จาก NONCE · image_size เดียว · ชื่อโมเดลตรงกับ `ai/serve/cluster.sh` |
| `check_env.py` | ตรวจรุ่นไลบรารีตาม `requirements-train.txt` · GPU · พื้นที่ดิสก์ (≥ 25 GB) |
| `run_train.sh` · `run_eval_val.sh` | ลำดับงานพร้อมเขียน `~/hw/PHASE` (`setup` → `train` → `eval`) |

## ค่าที่เลือก (บันทึกใน `train-config.json`)

| ค่า | เลือก | เหตุผล |
|---|---|---|
| GPU | **1 GPU** (`cuda:0`) ไม่ใช้ DDP | 425 ใบ × ~1.35k token ต่อใบ เทรน 3 epoch ได้ใน ~20–30 นาทีบน 24 GB · ไม่มีความเสี่ยงของ NCCL/eval ข้าม rank |
| `image_size` | **1280** = ด้านยาว 1280 ปัดพหุคูณ 32 → A4 2481×3508 → **896×1280** (1120 visual tokens) | ตัวเลขยอดเงินยังอ่านได้ · processor ไม่ย่อซ้ำ (สคริปต์ assert `image_grid_thw`) · ใช้ `common.prepare_image_bytes` ทั้งเทรน/วัด/serving |
| LoRA | r=16 · alpha=32 · dropout 0.05 · q/k/v/o/gate/up/down **เฉพาะ language_model** | vLLM โหลด adapter ได้ (ไม่แตะ vision tower) · `--max-lora-rank 16` |
| batch | micro 2 × grad-accum 4 = **8** | 54 optimizer step ต่อ epoch |
| lr | **2e-4** warmup 5 step + cosine ถึง 10% | ค่ามาตรฐาน LoRA |
| epochs | **3** (ลดเองถ้าเวลาไม่พอ) | |
| seed | `int(sha256(NONCE)[:8], 16)` = 1958928984 | ตรวจกับป้ายเครื่องและ `EXPECTED_SEED` ก่อนเทรน |
| `max_tokens` / temperature | 256 / 0 | ตามโจทย์ §3 |
| ไลบรารี | torch 2.14.0 · transformers **5.25.1** · peft 0.22.0 | ตรงกับ vllm 0.35.0 (`transformers>=5.16.1,<5.26`, `torch==2.14.0`) |

## หยุดเองก่อน 40 นาที

นับจากเริ่ม process: หลัง 3 step แรกและหลัง eval ทุกครั้ง สคริปต์ประเมิน `เวลา/step` และ `เวลา eval` แล้วตั้งจำนวน step ใหม่
ก่อนทุก step ตรวจว่า `now + step + eval + reserve(150 s) ≤ deadline` ไม่พอ → eval รอบสุดท้าย (บันทึกเป็น `step_N`) → pack → จบ
ช่วง `train` ของ recorder จึงไม่เกิน ~41 นาที (โหลดโมเดลล่วงหน้าในช่วง `setup`)

## วิธีรันบนเครื่องเช่า

```bash
export NONCE=<12 ตัวจากวัน T0>          # ห้าม commit
bash app/ai/train/run_train.sh            # setup + train  (TRAIN_GPU=0 · MAX_MINUTES=40)
# หลัง B10 เปิด vLLM 2 replica + NGINX แล้ว
export AI_API_KEY=...   # ค่าเริ่มต้น VAL_MODELS="baseline=invoiceflow-vlm,trained=invoiceflow" (ชื่อจาก ai/serve/cluster.sh)
bash app/ai/train/run_eval_val.sh         # eval: http ผ่าน 127.0.0.1:8080 · concurrency 4 · ไม่ retry
# ถ้ายังไม่มี serving: MODE=local bash app/ai/train/run_eval_val.sh  (request_id = null)
```

## ไฟล์ผล (`~/hw/results/train/`)

`split.json` · `DATA-CARD.md` · `prompt.md` · `train-config.json` · `train-log.csv` (`tag,ts_utc,step,epoch,train_loss,lr,gpu_mem_mb`) ·
`val-log.csv` (`tag,ts_utc,epoch,step,val_loss,val_metric` · val_metric = acc_all %) · `curves.png` · `model-card.json` ·
`weights/adapter.tar.gz` (โฟลเดอร์ `adapter/` · tar แบบ deterministic) · `val_predictions.jsonl` · `val_metrics.json`

## ข้อสังเกตของ Dataset

`ground_truth` บางแถวไม่มี `header`/`summary` (คีย์อยู่ตรง `gt_parse` หรือใต้ `"None"`) → `common.gt_fields` หาในส่วนที่ถูกก่อนแล้วค้นทั้งต้นไม้
ผลคือ validation มีเฉลยครบ 50/50 ทุกช่อง · train ยังขาดบางช่อง 1–5 แถว (คงไว้ ใช้ train ครบ 425 ใบตามโจทย์)

## ไฟล์ที่สร้างได้แล้วบนเครื่องนี้ (`results/train/`, รอบแก้ไข 2)

> 2026-12-16: นำชุดซ้อมนี้ออกจาก git แล้ว (เคยอยู่ที่ `app/ai/train/results/train/`) เพื่อไม่ให้ปนกับผลจริง · บนเครื่องเช่า `prepare_data.py` และ `train_lora.py` สร้างใหม่ทั้งหมดที่ `~/hw/results/train/` (ค่าเริ่มต้นของ `common.RESULTS_DIR`) · ซ้อมเองได้ด้วยคำสั่งด้านล่าง ผลจะอยู่นอก git (`.gitignore`)

สร้างด้วยการรันจริงโดยไม่ต้องใช้ GPU (`HW_RESULTS=ai/train/results`): `prepare_data.py` ดาวน์โหลดเฉพาะ parquet ของ train/validation และ `train_lora.py --plan-only` ไม่ใช้ torch

- `split.json`: train 425 / val 50 · ภาพซ้ำระหว่างสองชุด 0 · ไม่มีชุด test
- `DATA-CARD.md` และ `prompt.md`
- `train-config.json` มี `status: "planned"` · seed 1958928984 · `gpus: 1` · image_size 1280 (ได้ภาพ 896×1280) · รุ่นไลบรารีตาม requirements-train.txt (transformers 5.25.1)
- **ยังไม่มี** (ต้องมี GPU): train-log.csv, val-log.csv, curves.png, model-card.json, weights/adapter.tar.gz, val_predictions.jsonl, val_metrics.json

บนเครื่องเช่า `run_train.sh` จะเขียน `train-config.json` ใหม่ (`status: "running"` ระหว่างเทรน แล้วเป็น `"done"` พร้อม `selected_checkpoint`) ส่วน `run_eval_val.sh` จะใส่ acc_all ของ baseline และ trained ลงใน `model-card.json` ที่คีย์ `validation` แล้วรัน `verify_results.py` ตรวจเกณฑ์เสร็จทั้งหมดในตอนท้าย:

```bash
python3 app/ai/train/verify_results.py --pre --dir app/ai/train/results/train   # ไฟล์ก่อนเทรน (ผ่าน 13/13)
python3 app/ai/train/verify_results.py                                          # ไฟล์ครบชุดใน ~/hw/results/train
```

## รอบแก้ไข 3 (ตามผลตรวจ r2)

- **Seed จาก NONCE**: `train-config.json` มี `seed_source` และ `seed_verified_from_nonce` แล้ว บนเครื่องนี้ไม่มี NONCE จึงเป็น `pending` / `false` (seed 1958928984 เป็นค่าแทนจาก REQUIREMENTS.md)
  ตอนรันจริง `run_train.sh` ไม่ยอมเริ่มถ้าไม่มี `NONCE` และ `get_nonce_and_seed` หยุดทันทีถ้า `sha256(NONCE)[:8]` ไม่เท่ากับ EXPECTED_SEED หรือ prefix ไม่ตรงป้ายเครื่อง เมื่อผ่านจะบันทึก `seed_source = "sha256(NONCE)[:8]"` และ `seed_verified_from_nonce = true`
  `verify_results.py` (แบบเต็ม) จะ FAIL จนกว่าจะเป็นเช่นนั้น
- **image_size ฝั่ง serving**: `serving-image.json` (สร้างโดย `train_lora.py` และ `serving_image.py contract`) คือข้อกำหนดเดียว: กติกา, สูตร, test vectors (2481×3508 → 896×1280) และชื่อโมเดล
  ฝั่ง client (Dispatcher / loadgen / eval) ต้องย่อรูปก่อน POST ด้วย `common.prepare_image_bytes` หรือโค้ดที่ได้ผลตรง test vectors ส่วน `serving_image.py check <ไฟล์>` ใช้ตรวจภาพที่ส่งจริง
  `eval_val.py` หยุดทันทีถ้าภาพไม่ตรง `image_size` · `model-card.json` เก็บ `image_size` ทั้งตอนเทรน, ใน `serving` และใน `validation` และ `verify_results.py` ตรวจว่าเป็นค่าเดียวกัน
- **ชื่อโมเดล**: แก้ให้ตรงกับ `ai/serve/cluster.sh` คือ baseline = `invoiceflow-vlm` (`--served-model-name`) และ trained = `invoiceflow` (`--lora-modules invoiceflow=…`) ค่าเดิม `Qwen/Qwen3-VL-2B-Instruct` / `invoiceflow-vlm` จะได้ 404 หรือวัด baseline ซ้ำสองรอบ
- **ยังรอเครื่องเช่า (มี GPU)**: train-log.csv · val-log.csv · curves.png · model-card.json · weights/adapter.tar.gz · val_predictions.jsonl · ค่า acc_all ของ baseline และ trained
  ตอนนี้ `verify_results.py --dir app/ai/train/results/train` FAIL 8 ข้อ ตรงกับรายการที่ยังขาดนี้พอดี (ไฟล์หลังเทรน 6 ข้อ · seed จาก NONCE · status done)
