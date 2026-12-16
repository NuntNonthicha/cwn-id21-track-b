# PLAN · invoiceflow

**โจทย์:** สร้างระบบ InvoiceFlow (แทร็ก B ข้อ 3 · เลขผู้สอบ 21 · ป้ายเครื่อง hw-21b-2ogiw8) ครบทั้งเว็บ Next.js + PostgreSQL Outbox + Dispatcher + โหมดจำลอง NGINX/mock-ai พอร์ต 3430 และชุด AI: เทรน Qwen3-VL-2B + LoRA (≤ 60 นาที), Serving vLLM 2 replica หลัง NGINX least_conn, eval/loadgen/failover และ Live Training Dashboard ตามเอกสารใน /workspace/cwn-id21-track-b/hw/docs

วางแผนเมื่อ 16/12/2026 11:30 · MAX_AGENTS 6 · บัญชี cyolo1, yolo1, yolo2 · ตัวปรับเวลา k {"cyolo": 0.2116, "image": 0.0956, "review": 0.2207, "yolo": 0.2803, "*": 0.216}

> แผนนี้ยังไม่ได้รันจริง — KC-QUEST เลือกบัญชีจากโควตา แล้วจำลองเวลาตาม dependency

## 1) โควตาของแต่ละบัญชี

| บัญชี | แพลน | ใช้ไป 5 ชม. | ใช้ไปสัปดาห์ | headroom | รีเซ็ต/หมดอายุ (ชม.) | U | slot | ที่มา |
|---|---|---|---|---|---|---|---|---|
| cyolo1 | free | 0% | 11% | **89%** | 702.6 | 0.033 | 3 | team.py quota |
| yolo1 | default | 10% | 16% | **84%** | 168.0 | 0.125 | 3 | team.py quota |
| yolo2 | default | 0% | 17% | **83%** | 168.0 | 0.125 | 3 | team.py quota |


## 2) DAG + สกิล + บัญชี

![DAG](dag-rerun.png)

**สายวิกฤต:** B01 → B03 → B07 → B08 → B12 · ยาว 9.6M tok

## 3) ตารางแจกงาน (เหตุผล KC-QUEST ทุกบล็อก)

| บล็อก | สกิล | ชื่อ | ขนาด · c | รอ | rank | บัญชี (บทบาท) | เริ่ม–จบ (นาที) | เหตุผล KC-QUEST |
|---|---|---|---|---|---|---|---|---|
| **B01** | ⚙️ cyolo | โครงโปรเจกต์ Docker Compose, .env.example และ Next.js scaffold | S · 0.6 | – | 9.6 | cyolo1 (ทำ) | 0.0–1.6 | ทำ: cyolo1 26.6 (U=0.033 F=0.002 S=0.984 S=0.7 L=0.0) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| B02 | 🖼️ image | โลโก้ InvoiceFlow (PNG) | S · 0.6 | – | 5.1 | cyolo1 (ทำ) | 0.0–0.7 | ทำ: cyolo1 18.1 (U=0.033 F=0.002 S=0.969 S=0.372 L=0.333) · 0.60M ≈ 5ชม. 1.56% / สัปดาห์ 0.2% |
| **B03** | ⚙️ cyolo | PostgreSQL Schema, Migration และ Seed บัญชีทดสอบ | M · 1.5 | B01 | 9 | cyolo1 (ทำ) | 1.6–5.6 | ทำ: cyolo1 25.2 (U=0.033 F=0.006 S=0.93 S=0.657 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B05 | ⚙️ cyolo | Mock AI (mock-ai-0/1 แบบ OpenAI-compatible + logprobs) และ NGINX โหมดจำลอง | M · 1.5 | B01 | 6 | cyolo1 (ทำ) | 1.6–5.6 | ทำ: cyolo1 18.0 (U=0.033 F=0.006 S=0.891 S=0.438 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B10 | ⚙️ cyolo | GPU Serving: vLLM 2 replica (8001 / 8002) + LoRA + NGINX c1/c2/c3 | M · 1.5 | B01 | 4.5 | cyolo1 (ทำ) | 1.6–5.6 | ทำ: cyolo1 12.5 (U=0.033 F=0.006 S=0.852 S=0.328 L=0.667) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| B04 | 🔍 review | กติกา R1–R4 ของInvoiceFlow, G1–G12, BUG_MODE=1, สิทธิ์ และ Unit Tests | M · 1.5 | B01 | 9 | yolo2 (ทำ), cyolo1 (ตรวจ) | 5.6–9.6 | ทำ: yolo2 33.6 (U=0.125 F=0.006 S=0.961 S=0.938 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% · อันดับ 2 yolo1 32.1 <br> ตรวจ: cyolo1 23.8 (U=0.033 F=0.002 S=0.84 S=0.657 L=0.0) · 0.45M ≈ 5ชม. 1.17% / สัปดาห์ 0.15% |
| B09 | 🔍 review | เตรียมข้อมูลและเทรน Qwen3-VL-2B + LoRA (หยุดเองที่ 40 นาที) + วัด Validation | L · 3 | B01 | 6 | yolo1 (ทำ), cyolo1 (ตรวจ) | 5.6–13.6 | ทำ: yolo1 26.9 (U=0.125 F=0.012 S=0.822 S=0.625 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo2 24.5 <br> ตรวจ: cyolo1 16.9 (U=0.033 F=0.003 S=0.817 S=0.438 L=0.333) · 0.90M ≈ 5ชม. 2.34% / สัปดาห์ 0.29% |
| **B07** | 🧠 yolo | Next.js API Routes (Auth · Submit · Results · Override · Report/CSV · Telemetry · Test API · Health) | L · 3 | B03, B04 | 7.5 | yolo2 (ทำ) | 9.6–16.6 | ทำ: yolo2 30.2 (U=0.125 F=0.012 S=0.883 S=0.781 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo1 24.8 |
| B06 | 🔍 review | Outbox Dispatcher (G3 · G4 4:1 · G5 ลองซ้ำ 3 ครั้ง · G6 429 · Telemetry) | L · 3 | B03, B04, B05 | 4.5 | yolo2 (ทำ), cyolo1 (ตรวจ) | 9.6–17.6 | ทำ: yolo2 21.0 (U=0.125 F=0.012 S=0.805 S=0.469 L=0.333) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo1 20.1 <br> ตรวจ: cyolo1 14.9 (U=0.033 F=0.003 S=0.793 S=0.328 L=0.333) · 0.90M ≈ 5ชม. 2.34% / สัปดาห์ 0.29% |
| B11 | ⚙️ cyolo | สคริปต์วัดชุดลับ (eval) · Loadgen streaming · Failover · Live Training Dashboard | M · 1.5 | B09, B10 | 3 | cyolo1 (ทำ) | 13.6–17.5 | ทำ: cyolo1 12.7 (U=0.033 F=0.006 S=0.754 S=0.218 L=0.333) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |
| **B08** | 🧠 yolo | หน้าเว็บทุกเส้นทาง พร้อม data-testid และ build-stamp | L · 3 | B02, B07 | 4.5 | yolo1 (ทำ) | 16.6–23.6 | ทำ: yolo1 23.4 (U=0.125 F=0.012 S=0.744 S=0.469 L=0.0) · 3.00M ≈ 5ชม. 7.8% / สัปดาห์ 0.98% · อันดับ 2 yolo2 19.8 |
| **B12** | ⚙️ cyolo | รวมระบบ รัน Docker Compose โหมดจำลอง และ Smoke Test | M · 1.5 | B06, B08, B11 | 1.5 | cyolo1 (ทำ) | 23.6–27.5 | ทำ: cyolo1 13.8 (U=0.033 F=0.006 S=0.715 S=0.109 L=0.0) · 1.50M ≈ 5ชม. 3.9% / สัปดาห์ 0.49% |

## 4) Gantt แผน

![Gantt](gantt-plan-rerun.png)

## 5) รอบแจกงาน

| นาทีที่ | บล็อกที่เริ่ม |
|---|---|
| 0 | B01→cyolo1, B02→cyolo1 |
| 1.6 | B03→cyolo1, B05→cyolo1, B10→cyolo1 |
| 5.6 | B04→yolo2+cyolo1, B09→yolo1+cyolo1 |
| 9.6 | B07→yolo2, B06→yolo2+cyolo1 |
| 13.6 | B11→cyolo1 |
| 16.6 | B08→yolo1 |
| 23.6 | B12→cyolo1 |

## 6) สรุป

- บล็อก 12 · แจกได้ 12 · agent พร้อมกันสูงสุด 5/6
- เวลาประมาณ 27.5 นาที (แท่ง Gantt) · ไฟล์ผลของทีม: `/workspace/plans/invoiceflow/app/`

ต่อไป: `dagplan.py export invoiceflow` → `dagplan.py run invoiceflow` → `dagplan.py report invoiceflow`
