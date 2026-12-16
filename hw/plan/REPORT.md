# REPORT · invoiceflow

**run:** `invoiceflow-20261216-113001` · `/workspace/.agent-team/invoiceflow-20261216-113001` · โจทย์: สร้างระบบ InvoiceFlow (แทร็ก B ข้อ 3 · เลขผู้สอบ 21 · ป้ายเครื่อง hw-21b-2ogiw8) ครบทั้งเว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 และชุด AI: เทรน Qwen3-VL-2B + LoRA (≤ 60 นาที), Serving vLLM 2 replica หลัง NGINX least_conn, eval/loadgen/failover และ Live Training Dashboard ตามเอกสารใน /workspace/cwn-id21-track-b/hw/docs

## ตารางบล็อก (แผน vs จริง)

| บล็อก | สกิล | บัญชีแผน | บัญชีจริง | นาทีแผน | นาทีจริง | tokens (ไม่รวม cache read) | ครั้ง | สถานะ | ไฟล์ผล |
|---|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 1.59 | 9.37 | 35,522 | 1 | ok | ✅ . |
| B02 | 🖼️ image | cyolo1(ทำ) | cyolo1(ทำ) | 0.72 | 0.75 | 5,331 | 1 | ok | ✅ web/public/logo.png |
| **B03** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 3.97 | 0.85 | 22,305 | 1 | ok | ✅ web/db |
| B04 | 🔍 review | yolo2(ทำ), cyolo1(ตรวจ) | yolo1(ทำ), cyolo1(ตรวจ) | 4.00 | 5.47 | 180,824 | 2 | ok | ✅ web/lib |
| B05 | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 3.97 | 3.25 | 38,007 | 1 | ok | ✅ . |
| B06 | 🔍 review | yolo2(ทำ), cyolo1(ตรวจ) | yolo1(ทำ), cyolo1(ตรวจ) | 8.00 | 9.42 | 171,170 | 2 | ok | ✅ web/dispatcher |
| **B07** | 🧠 yolo | yolo2(ทำ) | yolo1(ทำ) | 7.01 | 7.25 | 134,149 | 1 | ok | ✅ web/app/api |
| **B08** | 🧠 yolo | yolo1(ทำ) | yolo2(ทำ) | 7.01 | 10.97 | 114,734 | 1 | ok | ✅ web/app |
| B09 | 🔍 review | yolo1(ทำ), cyolo1(ตรวจ) | yolo2(ทำ), cyolo1(ตรวจ), yolo1(ทำ) | 8.00 | 1.68 | 630,036 | 9 | ok | ✅ ai/train |
| B10 | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 3.97 | 2.25 | 30,362 | 1 | ok | ✅ ai/serve |
| B11 | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 3.97 | 14.05 | 137,082 | 1 | ok | ✅ ai/loadgen |
| **B12** | ⚙️ cyolo | cyolo1(ทำ) | cyolo1(ทำ) | 3.97 | 11.93 | 104,766 | 1 | ok | ✅ . |

- tokens รวมของบล็อก **1,604,288** = ผลรวมจาก ledger ของ run (22 การเรียก) **1,604,288** ✅ ตรงกัน
- การเรียกที่ไม่ใช่บล็อก (ตรวจความพร้อม ฯลฯ): 0 ครั้ง · 0 tokens (ไม่นับในตาราง)
- เวลารวม: แผน 27.5 นาที (แผนฉบับ rerun `PLAN-rerun.md` ที่วางใหม่ก่อนรัน · แผนขั้น B2 อยู่ที่ `PLAN.md`) · จริง 90.3 นาที
- บล็อกเสร็จ 12/12

## ภาพ

![Gantt จริง](gantt-actual.png)

![แผน vs จริง](compare.png)

## ความต่างระหว่างแผนกับของจริง

- B04: แผน yolo2(ทำ), cyolo1(ตรวจ) → จริง yolo1(ทำ), cyolo1(ตรวจ)
- B06: แผน yolo2(ทำ), cyolo1(ตรวจ) → จริง yolo1(ทำ), cyolo1(ตรวจ)
- B07: แผน yolo2(ทำ) → จริง yolo1(ทำ)
- B08: แผน yolo1(ทำ) → จริง yolo2(ทำ)
- B09: แผน yolo1(ทำ), cyolo1(ตรวจ) → จริง yolo2(ทำ), cyolo1(ตรวจ), yolo1(ทำ)
- (export ส่งเป็นฝั่ง yolo/cyolo ไม่ผูกบัญชี เพื่อให้ failover ของ agent-team ทำงาน → agent-team เลือกบัญชีในฝั่งเองตามโหลด/โควตา ดู references/run.md)

## ตัวปรับเวลา k (calib.json)

`/workspace/plans/calib.json`: {"cyolo": 0.4119, "image": 0.1, "review": 0.1828, "yolo": 0.3643}

k = นาทีจริง ÷ นาทีแผน (ก่อนคูณ k) แยกตามสกิล · `plan` ครั้งถัดไปคูณเวลาแต่ละบล็อกด้วย k ของสกิลนั้น

## บล็อกที่คลาดจากแผนมากที่สุด: B09 (เทรน LoRA)

B09 คลาดจากแผนมากที่สุด แผนให้เรียก 2 ครั้ง (ทำ 1 · ตรวจ 1) จริงเรียก **9 ครั้ง** ใช้ **630,036 tokens = 39% ของทั้ง run** ตัวเลข "นาทีจริง 1.68" ในตารางนับเฉพาะรอบที่ผ่าน เวลาจริงรวมทุกรอบประมาณ 55 นาที:

| รอบ | ผล | สาเหตุ |
|---|---|---|
| run แรก (yolo2) | `timeout after 2400s` | เขียนไฟล์ `ai/train` เสร็จตั้งแต่ 11:59 แต่ไม่ตอบกลับจนหมดเวลา **ยังไม่ทราบสาเหตุแน่ชัด** (สมมติฐาน: รันคำสั่งที่ไม่จบเอง) |
| resume 1 (yolo2 ทำ · cyolo1 ตรวจ 3 รอบ) | ไม่ได้ APPROVED ใน `max_rounds=3` | ผู้ตรวจขอ `train-log.csv` · `adapter.tar.gz` · `acc_all` ซึ่งต้องเทรนบน GPU เครื่องนี้ไม่มี GPU |
| resume 2 (yolo1 ทำ · cyolo1 ตรวจ) | ok · APPROVED | แก้เกณฑ์เสร็จให้ตรวจได้บนเครื่องนี้ |

**ข้อผิดของแผนเอง (ผู้สอบ):** เกณฑ์เสร็จของ B09 และ B11 ใน `blocks.json` รอบแรกเขียนผลที่ต้องใช้ GPU (ผลเทรน · ผลวัด hidden_eval · loadgen บน vLLM) ทั้งที่บล็อกรันบนเครื่องที่ไม่มี GPU จึงแก้เกณฑ์เป็น "สคริปต์พร้อมรันบนเครื่อง GPU + ผ่าน `py_compile` · `--help` · pre-training check / dry-run" และย้ายผลจริงไปเฟส M (เทรน) กับ C (วัดผล) `blocks.json` ใน repo นี้เป็นฉบับที่แก้แล้ว

ระหว่าง resume ปิด server จำลอง vLLM 2 ตัวบนพอร์ต 8000 ที่บล็อกก่อนหน้าเปิดค้างไว้ และสั่ง B09 ให้ครอบทุกคำสั่งด้วย `timeout 120`

**บล็อกอื่นที่คลาด:** B01 แผน 1.59 นาที จริง 9.37 นาที (5.9 เท่า) เพราะสร้างโครง Next.js + compose ครบในบล็อกเดียว · B11 แผน 3.97 จริง 14.05 นาที · B12 แผน 3.97 จริง 11.93 นาที เพราะต้อง build และรัน smoke 26 รายการจริง และแก้ NGINX ที่ใช้ `<AI_API_KEY>` แบบตัวอักษรให้แทนค่าตอนเริ่ม container

**ผลเทียบ SiteGate:** การกำหนด `output` เป็นโฟลเดอร์ทำให้ไม่ต้องมี run แก้ต่อ เว็บ build ได้ในรอบเดียว บล็อก review B04 · B06 APPROVED รอบแรก · tokens ทั้งหมด 1,604,288 (SiteGate 3 run รวม 1,777,858)

## บัญชีที่ใช้

`yolo1` = Claude Code บัญชีบริษัท · `yolo2` = Claude Code บัญชีส่วนตัวของผู้สอบ · `cyolo1` = Codex บัญชีส่วนตัว (แผนฟรี) · ยืนยันด้วย `/status` ว่า `yolo1` กับ `yolo2` เป็นคนละบัญชีก่อนเริ่ม run

## ผลตรวจหลัง run

ตรวจเองหลัง run จบ: compose ขึ้นครบ 5 service · `/api/health` 200 (0.036 s) · `/lb/health` 200 · หน้าเว็บแสดง `hw-21b-2ogiw8` · `web/lib/__tests__/run.sh` 63/63 · `nginx.conf` มีแค่ `<AI_API_KEY>` แทนค่าจาก env ตอนเริ่ม container ไม่มีคีย์จริงในไฟล์

จาก `app/TEST.md` ของ B12 (ยังไม่ได้รันซ้ำเอง): Dispatcher integration 39/39 · ส่ง 26 รายการผ่าน NGINX ได้สถานะตรงทั้ง 26 · fail2 = OK ที่ attempt 3 · poison = ERROR ที่ attempt 3 · NGINX บันทึก 30 คำขอ (26 + retry 4)

**ยังค้าง:** README กำหนด `ai/eval/` แยก แต่ B11 วาง `hidden_eval.py` ไว้ใน `ai/loadgen/`
