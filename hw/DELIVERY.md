# DELIVERY · รายงานส่งมอบ · โจทย์ 3 · InvoiceFlow (แทร็ก B)

> **สถานะเอกสาร: ฉบับส่งมอบ · 2026-12-20** — ครบระยะ D (D1–D5) · M (เทรน LoRA) · C (vLLM บนเครื่องเช่า 66829833 · 2× RTX 3090) · E (ลบเครื่อง · วิดีโอย้อนตรวจ · บิล)  
> **ค่าประจำข้อ:** เลขผู้สอบ `21` · ป้ายเครื่อง `hw-21b-2ogiw8`  
> **อ้างอิง:** [USER-STORIES.md](docs/USER-STORIES.md) · [REQUIREMENTS.md](docs/REQUIREMENTS.md) · [TEST-PLAN.md](test/TEST-PLAN.md) · [TEST-REPORT.md](test/TEST-REPORT.md) · [BUG-HUNT.md](test/BUG-HUNT.md) · [EXPLORATION.md](test/EXPLORATION.md) · `README.md` โจทย์กลาง (ขั้น E3 · การวัด Serving) · `problems/03_invoiceflow.md` หัวข้อ 7–8

ตัวเลขทุกตัวในเอกสารนี้มาจากไฟล์ที่อ้างในวงเล็บ ไม่มีตัวเลขที่ประมาณเอง

---

## 1. สรุปผู้บริหาร

- **เว็บ:** 57 Test Case ผ่าน **57/57** (55 ข้อในรอบตัดสิน `final1` = `final2` · TC-BUG-1 ในระยะ D5 · TC-ML-1 ในระยะ M/C) · ★ 16/16 · Must ไม่ผ่าน 0 จาก 54 · flaky 0 (TEST-REPORT §3 · §6 · §8)
- **User Story:** Must 20 เรื่อง ผ่าน 20 · Should 2 เรื่อง ผ่าน 2 (ตารางข้อ 2)
- **ล่าบั๊ก `BUG_MODE=1` จับได้ 3 จาก 3** (R1 · R2 · G6) · `BUG_MODE=0` ไม่ผ่าน 0 จาก 26 ข้อ (BUG-HUNT.md)
- **โมเดล:** LoRA rank 16 บน `Qwen/Qwen3-VL-2B-Instruct` · เทรน 1,137.5 s (162 step · 3 epoch) · validation `acc_all` **100.0** เทียบ Baseline **0.0** (ส่วนต่าง +100.0) · Baseline ได้ 0 เพราะห่อ JSON ด้วย code fence ทุกใบ ถ้าตัด fence ออก Baseline ก็ถูก 50/50 → การเทรนแก้ "รูปแบบคำตอบ" เป็นหลัก (COMPARE.md §1.1)
- **ชุดวัดผลลับ 26 ใบ:** โมเดลที่เทรนตอบครบ 26 ไม่มี error · ดูด้วยตาไม่พบใบที่เลขที่ใบ วันที่ หรือยอด Gross ผิด · Baseline `answer` = null ทั้ง 26 ใบ (fence)
- **Serving:** ความจุ c1 **2** · c2 **32** · c3 **256** · c2 ÷ c1 = 16.0 · c3 ÷ c2 = 8.0 · error 0.00% ทุกระดับ · Failover error ช่วง [40, 90) = **0** จาก 835 คำขอ (SERVING.md)
- **ข้อสรุป: ส่งมอบได้** ตามเกณฑ์ในข้อ 5 · สิ่งที่ต้องรู้ก่อนรับมอบอยู่ในข้อ 4.4

---

## 2. ตาราง User Story → Requirement → Test Case → ผล

**วิธีสร้าง (ด้วยสคริปต์ ไม่ได้พิมพ์เอง):** User Story → Requirement ตามตาราง REQUIREMENTS §4 · Requirement → Test Case ทุกข้อที่คอลัมน์ "อ้างอิง" ใน TEST-PLAN §4 มีรหัส Requirement นั้น · ผลของแต่ละ Test Case จาก TEST-REPORT §2 คอลัมน์ `final1` / `final2` (TC-BUG-1 ใช้ผลระยะ D5)

**กติกาตัดสินผลของ 1 เรื่อง:** มี Test Case ไม่ผ่าน ≥ 1 → **ไม่ผ่าน** · ไม่มีข้อไม่ผ่าน แต่มี Test Case ยังไม่รัน หรือมี Requirement ที่ไม่มี Test Case ใดอ้าง → **ยังไม่รัน (รอ M/C)** · ทุก Test Case ผ่าน → **ผ่าน** · ในคอลัมน์ Test Case ข้อที่ไม่มีวงเล็บคือ "ผ่าน" ทั้ง `final1` และ `final2`

### 2.1 เรื่องระดับ Must (20 แถว = Must ใน USER-STORIES 20 เรื่อง)

| User Story | Requirement (REQUIREMENTS §4) | Test Case ที่อ้าง Requirement นั้น (TEST-PLAN) · ผลจาก TEST-REPORT §2 | Requirement ที่ไม่มี TC | นับ | ผล |
|---|---|---|---|---|---|
| US-01 | FR-01, FR-02, FR-13, G12, NFR-08 | TC-AUTH-1 · TC-AUTH-2 · TC-G8-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-SEC-1 | — | ผ่าน 7/7 TC | **ผ่าน** |
| US-02 | FR-03, FR-04, G1, NFR-07 | TC-SYS-1 · TC-READ-1 · TC-G1-1 · TC-G1-2 · TC-G1-3 · TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G3-1 · TC-G3-2 · TC-G4-1 · TC-G4-2 · TC-G4-3 · TC-G6-1 · TC-G6-2 · TC-LB-1 | — | ผ่าน 16/16 TC | **ผ่าน** |
| US-03 | FR-03, G2 | TC-G1-1 · TC-G1-2 · TC-G1-3 · TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G3-1 · TC-G3-2 · TC-G6-1 · TC-G6-2 | — | ผ่าน 10/10 TC | **ผ่าน** |
| US-04 | FR-03, G3 | TC-G1-1 · TC-G1-2 · TC-G1-3 · TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G3-1 · TC-G3-2 · TC-G6-1 · TC-G6-2 · TC-G6-3 | — | ผ่าน 11/11 TC | **ผ่าน** |
| US-05 | FR-04, G4, NFR-07 | TC-SYS-1 · TC-READ-1 · TC-G1-1 · TC-G4-1 · TC-G4-2 · TC-G4-3 · TC-LB-1 | — | ผ่าน 7/7 TC | **ผ่าน** |
| US-06 | FR-03, FR-12, G6 | TC-G1-1 · TC-G1-2 · TC-G1-3 · TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G3-1 · TC-G3-2 · TC-G6-1 · TC-G6-2 · TC-G6-3 · TC-G12-3 · TC-LB-1 · TC-FO-1 | — | ผ่าน 14/14 TC | **ผ่าน** |
| US-07 | FR-04, FR-06, FR-14, G5, NFR-06 | TC-SYS-1 · TC-MOCK-1 · TC-MOCK-2 · TC-READ-1 · TC-G4-1 · TC-G4-2 · TC-G4-3 · TC-G5-1 · TC-G5-2 · TC-G5-3 · TC-LB-1 · TC-FO-1 · TC-SEC-1 | — | ผ่าน 13/13 TC | **ผ่าน** |
| US-08 | FR-05, FR-08, NFR-04 | TC-READ-1 · TC-G5-3 · TC-G12-1 · TC-RES-1 · TC-ML-1 (ผ่าน (M/C)) | — | ผ่าน 5/5 TC | **ผ่าน** |
| US-09 | FR-07, FR-15, R1, G7 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 · TC-MOCK-2 · TC-BUG-1 (ผ่าน (D5)) | — | ผ่าน 18/18 TC | **ผ่าน** |
| US-10 | FR-07, FR-15, R2, G7 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 · TC-BUG-1 (ผ่าน (D5)) | — | ผ่าน 17/17 TC | **ผ่าน** |
| US-11 | FR-07, R3, G7 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 | — | ผ่าน 16/16 TC | **ผ่าน** |
| US-12 | FR-07, R4, G7 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 | — | ผ่าน 16/16 TC | **ผ่าน** |
| US-13 | FR-07, G7 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 | — | ผ่าน 16/16 TC | **ผ่าน** |
| US-14 | FR-02, FR-08, G12, NFR-07 | TC-SYS-1 · TC-AUTH-1 · TC-AUTH-2 · TC-READ-1 · TC-G1-1 · TC-G8-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-RES-1 | — | ผ่าน 10/10 TC | **ผ่าน** |
| US-15 | FR-02, FR-09, G8, G12, NFR-10 | TC-AUTH-1 · TC-AUTH-2 · TC-G5-1 · TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 · TC-G10-2 · TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-LB-1 | — | ผ่าน 12/12 TC | **ผ่าน** |
| US-16 | FR-02, FR-10, G9, G12 | TC-AUTH-1 · TC-AUTH-2 · TC-G8-3 · TC-G9-1 · TC-G9-2 · TC-G10-1 · TC-G10-2 · TC-G10-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 | — | ผ่าน 11/11 TC | **ผ่าน** |
| US-17 | FR-10, G10 | TC-G9-1 · TC-G9-2 · TC-G10-1 · TC-G10-2 · TC-G10-3 | — | ผ่าน 5/5 TC | **ผ่าน** |
| US-18 | FR-11, G11 | TC-G11-1 | — | ผ่าน 1/1 TC | **ผ่าน** |
| US-19 | FR-02, FR-12, G12, NFR-06 | TC-AUTH-1 · TC-AUTH-2 · TC-G6-1 · TC-G6-3 · TC-G8-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-LB-1 · TC-FO-1 | — | ผ่าน 10/10 TC | **ผ่าน** |
| US-20 | FR-04, NFR-08, NFR-10 | TC-READ-1 · TC-G4-1 · TC-G4-2 · TC-G4-3 · TC-G5-1 · TC-G8-4 · TC-LB-1 · TC-SEC-1 | — | ผ่าน 8/8 TC | **ผ่าน** |

US-08: TC-ML-1 ตรวจ `acc_all` บน validation (100.0) · `acc_all` บนชุดวัดผลลับ (NFR-04) ไม่มีเฉลยให้คำนวณเอง ผู้ตรวจคิดด้วย `hw_checker` · ดูด้วยตาทั้ง 26 ใบแล้วไม่พบใบที่ตอบผิด (ข้อ 3.1 · COMPARE.md §2)

### 2.2 เรื่องระดับ Should

| User Story | ระดับ | Requirement (REQUIREMENTS §4) | Test Case · ผล | Requirement ที่ไม่มี TC | นับ | ผล |
|---|---|---|---|---|---|---|
| US-21 | Should | FR-05, FR-16, NFR-04, NFR-05, NFR-09 | TC-READ-1 · TC-G5-3 · TC-ML-1 (ผ่าน (M/C)) | — | ผ่าน 3/3 TC | **ผ่าน** |
| US-22 | Should | FR-16, NFR-01, NFR-02, NFR-03, NFR-06 | TC-FO-1 · TC-ML-1 (ผ่าน (M/C)) | — | ผ่าน 2/2 TC | **ผ่าน** |

หมายเหตุ: ผลที่คาดของ TC-ML-1 (TEST-PLAN §4.11) มีเกณฑ์ของ NFR-01 ถึง NFR-05 (p95 `ttft_ms` ≤ 3,000 · p5 `speed_tps` ≥ 15.0 · error rate < 1% · `acc_all` บน validation ≥ 80.0 และดีกว่า Baseline ≥ 5.0) · คอลัมน์อ้างอิงของ TC-ML-1 ใส่ NFR-01 ถึง NFR-05 แล้ว (เดิมมีเพียง FR-16 · NFR-09)

### 2.3 Requirement → Test Case → ผล (ตารางประกอบ)

| Requirement | Test Case · ผล | ผล |
|---|---|---|
| FR-01 | TC-AUTH-1 · TC-AUTH-2 | ผ่าน |
| FR-02 | TC-AUTH-2 · TC-G8-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน |
| FR-03 | TC-G1-1 · TC-G1-2 · TC-G1-3 · TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G3-1 · TC-G3-2 · TC-G6-1 · TC-G6-2 | ผ่าน |
| FR-04 | TC-READ-1 · TC-G4-1 · TC-G4-2 · TC-G4-3 · TC-LB-1 | ผ่าน |
| FR-05 | TC-READ-1 · TC-G5-3 | ผ่าน |
| FR-06 | TC-G5-1 · TC-G5-2 · TC-G5-3 · TC-FO-1 | ผ่าน |
| FR-07 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 | ผ่าน |
| FR-08 | TC-READ-1 · TC-G12-1 · TC-RES-1 | ผ่าน |
| FR-09 | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 · TC-G10-2 | ผ่าน |
| FR-10 | TC-G9-1 · TC-G9-2 · TC-G10-1 · TC-G10-2 · TC-G10-3 | ผ่าน |
| FR-11 | TC-G11-1 | ผ่าน |
| FR-12 | TC-G6-1 · TC-G6-3 · TC-G12-3 · TC-LB-1 · TC-FO-1 | ผ่าน |
| FR-13 | TC-AUTH-1 | ผ่าน |
| FR-14 | TC-SYS-1 · TC-MOCK-1 · TC-MOCK-2 · TC-G5-1 · TC-SEC-1 | ผ่าน |
| FR-15 | TC-BUG-1 (ผ่าน (D5)) | ผ่าน |
| FR-16 | TC-ML-1 (ผ่าน (M/C)) | ผ่าน |
| G1 | TC-G1-1 · TC-G1-2 · TC-G1-3 | ผ่าน |
| G2 | TC-G2-1 · TC-G2-2 · TC-G2-3 | ผ่าน |
| G3 | TC-G3-1 · TC-G3-2 · TC-G6-3 | ผ่าน |
| G4 | TC-G4-1 · TC-G4-2 · TC-G4-3 | ผ่าน |
| G5 | TC-G5-1 · TC-G5-2 · TC-G5-3 | ผ่าน |
| G6 | TC-G6-1 · TC-G6-2 · TC-G6-3 | ผ่าน |
| G7 | TC-PRI-1 · TC-PRI-2 | ผ่าน |
| G8 | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 · TC-G10-2 | ผ่าน |
| G9 | TC-G9-1 · TC-G9-2 · TC-G10-1 · TC-G10-2 · TC-G10-3 | ผ่าน |
| G10 | TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G10-3 | ผ่าน |
| G11 | TC-G11-1 | ผ่าน |
| G12 | TC-AUTH-1 · TC-AUTH-2 · TC-G8-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 | ผ่าน |
| R1 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-MOCK-2 | ผ่าน |
| R2 | TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-PRI-1 | ผ่าน |
| R3 | TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-PRI-1 · TC-PRI-2 | ผ่าน |
| R4 | TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-2 | ผ่าน |
| NFR-01 | TC-ML-1 (ผ่าน (M/C)) | ผ่าน |
| NFR-02 | TC-ML-1 (ผ่าน (M/C)) | ผ่าน |
| NFR-03 | TC-ML-1 (ผ่าน (M/C)) | ผ่าน |
| NFR-04 | TC-ML-1 (ผ่าน (M/C)) | ผ่าน |
| NFR-05 | TC-ML-1 (ผ่าน (M/C)) | ผ่าน |
| NFR-06 | TC-FO-1 | ผ่าน |
| NFR-07 | TC-SYS-1 · TC-G1-1 | ผ่าน |
| NFR-08 | TC-SEC-1 | ผ่าน |
| NFR-09 | TC-ML-1 (ผ่าน (M/C)) | ผ่าน |
| NFR-10 | TC-G5-1 · TC-G8-4 · TC-LB-1 | ผ่าน |

---

## 3. ผล Serving และคุณภาพโมเดล

เครื่องเช่า instance **66829833** (2× RTX 3090 · ญี่ปุ่น · $0.3756/ชม. รวม disk) · ช่วงงานใน `heartbeat.jsonl` 19:41:57Z–21:21:00Z (676 บรรทัด) · ค่าเช่ารวม **$0.765** ตามบิล (`results/cost.md`)

### 3.1 คุณภาพโมเดล (ขั้น M3 · C2)

| ตัวชี้วัด | เกณฑ์ | ไฟล์ผล | ค่าที่วัดได้ |
|---|---|---|---|
| `acc_all` ของโมเดลที่เทรน บนชุดวัดผลลับ 26 ใบ | ≥ 80.0 (NFR-04) | `results/quality/predictions.jsonl` | คิดโดย `hw_checker` (ไม่มีเฉลยในมือ) · ตอบ 26/26 ไม่มี error · **ดูด้วยตาเทียบภาพทั้ง 26 ใบ: เลขที่ใบ · วันที่ · Gross ตรงทุกใบ** (COMPARE.md §2) |
| Baseline บนชุดวัดผลลับ | — | `results/quality/baseline_predictions.jsonl` | `answer` = null 26/26 (คำตอบห่อ ```` ```json ```` แปลงไม่ได้) |
| `acc_all` บน validation 50 ใบ | รายงานคู่ (README M3 · M4) | `results/train/val_predictions.jsonl` · `val_metrics.json` | เทรนแล้ว **100.0** · Baseline **0.0** · คำนวณซ้ำได้ค่าเดียวกัน · Wilson 95% ของโมเดลที่เทรน 0.929–1.000 |
| เวลาเทรน · เครื่อง | ช่วง `train` ≤ 60 นาที · GPU รุ่นเดียวกัน 2 ใบ ≥ 24 GB (NFR-09) | `model-card.json` · `train-log.csv` | `train_seconds` 1,137.5 (≈ 19.0 นาที) · ช่วง `train` ใน heartbeat บรรทัดแรก 19:50:12Z (รอบที่ล้ม) · รอบที่ใช้ 19:54:19Z · เปลี่ยนเป็น `eval` 20:16:12Z → ไม่เกิน 26 นาที · 2× RTX 3090 24,576 MB · uuid คงที่ทั้ง 676 บรรทัด · `image_size` 1280 ทั้งเทรน วัด Serving และเว็บ |

### 3.2 ความจุ 3 แบบ (ขั้น C3 · `results/serving/summary.json`)

SLO: p95 TTFT ≤ 3,000 ms · p5 speed ≥ 15.0 token/s · error < 1% · warm-up 10 s + วัด 60 s ต่อระดับ

| แบบ | การตั้งค่า | ความจุ | ที่ความจุ: p95 TTFT · p5 speed · rps · token/s | ระดับแรกที่ไม่ผ่าน | error |
|---|---|---|---|---|---|
| `c1` | vLLM 1 process บน GPU 0 · `--max-num-seqs 1` | **2** | 961 ms · 132.9 · 1.02 · 128 | N = 4 (TTFT 3,017 ms) | 0.00% ทุกระดับ |
| `c2` | vLLM 1 process บน GPU 0 · `--max-num-seqs 16` | **32** | 1,591 ms · 74.2 · 9.77 · 1,227 | N = 64 (TTFT 4,885 ms) | 0.00% ทุกระดับ |
| `c3` | vLLM 1 process ต่อ GPU × 2 · `--max-num-seqs 256` · NGINX `least_conn` · `max_fails=1 fail_timeout=30s` | **256** | 2,579 ms · 31.8 · 27.77 · 3,491 | N = 512 (TTFT 3,801 ms) | 0.00% ทุกระดับ |

คอขวด: c1 = คิวรอ slot เดียว (rps คงที่ 1.02) · c2 = slot 16 (rps ตัน ~9.8 ตั้งแต่ N = 32) · c3 = การคำนวณของ GPU (p5 speed ลด 125.9 → 31.8 · rps ตันที่ 27.77) — รายละเอียดและตัวเลขประกอบใน SERVING.md §3

### 3.3 Failover (ขั้น C4 · `results/serving/failover_timeline.json`)

| เรื่อง | เกณฑ์ | ค่าที่วัดได้ |
|---|---|---|
| ผู้ใช้ `N_f` = ⌊256 × 0.5⌋ · 90 วินาที · หยุด GPU 1 (`8002`) ที่วินาทีที่ 30 | ±2 s | 128 ผู้ใช้ · เริ่ม 21:15:56.185Z · สั่งหยุด 21:16:26.200Z (30.0 s) |
| error · `stream_broken` ช่วง [0, 30) · [30, 40) | บันทึกตามจริง | error 1 · 0 · `stream_broken` 0 · 0 (error 1 รายการ = คำขอเริ่มที่ 29.9 s ได้ 200 แต่ token < 2 · น่าจะเกี่ยวกับการ kill ตามเวลา แต่ยังไม่ได้พิสูจน์ · SERVING.md §4) |
| error ช่วง [40, 90) | = 0 (NFR-06) | **0** จาก 835 คำขอ |
| `nginx_error.log` เชื่อม `8002` ไม่ได้ภายใน 10 s · หน่วยความจำ GPU 1 ลดภายใน 15 s | README Failover | `connect() failed` 21:16:26 (0 s) · GPU 1 20,916 MB (21:16:24.111Z) → 1 MB (21:16:29.223Z · 3.0 s) |

ไฟล์ประกอบ: `evidence/gif/gpu-e2e.gif` · `gpu-load.gif` · `gpu-failover.gif` · `results/deploy/E2E.md` (10 รายการแรกของ ORDER ผ่านเว็บ: OK 8 · WARN 2 · attempts 1 ทุกรายการ · ไปทั้ง 8001 และ 8002)

## 4. สิ่งที่ยังไม่ผ่าน

### 4.1 Test Case ที่ยังไม่รัน (TEST-REPORT §2 · §3)

ไม่มี · TC-ML-1 รันในระยะ M/C แล้ว (TEST-REPORT §8)

ไม่มี Test Case ที่ไม่ผ่านในรอบตัดสิน (TEST-REPORT §3 · ไม่ผ่าน 0) · 3 ข้อที่ไม่ผ่านในรอบแรก (TC-AUTH-1 · TC-G5-3 · TC-FO-1 — เว็บผิด) แก้ใน `2e677cc` และผ่านทั้ง `final1` · `final2` (TEST-REPORT §4)

### 4.2 ข้อสังเกตจาก D1 ที่ยังเปิด (EXPLORATION.md · ไม่ตรงกับ REQUIREMENTS 0 ข้อ)

| รหัส | สิ่งที่พบ (ย่อ) | ความรุนแรง |
|---|---|---|
| O-1 | PNG ที่มีแค่ signature แต่เนื้อไฟล์เสียผ่าน G2 · ผลในโหมด GPU ยังไม่ได้ทดสอบ | ต่ำ |
| O-2 | ชื่อไฟล์ว่างถูกบันทึกเป็น `upload` แบบเงียบ ๆ | ต่ำ |
| O-3 | ชื่อไฟล์จำลองผิดรูปแบบเล็กน้อยได้ค่าตั้งต้น `OK` โดยไม่มีอะไรบอก | ต่ำ |
| O-4 | `gross` เกิน 2^53−1 เซนต์ → `null` → `INVALID` | ต่ำ |
| O-5 | ตัวนับด่วนต่อเนื่องของ G4 นับข้ามช่วงที่ไม่มีปกติรอ · ข้อกำหนดกำกวม ต้องให้ผู้กำหนดกติกาชี้ขาด | กลาง |
| O-6 | `/telemetry` ขึ้น `down` ทั้งสอง upstream หลังรายการ `poison` ใบเดียว | ต่ำ |
| O-7 | ข้อความ 429 บนหน้าเว็บพูดเวลารอซ้ำ | ต่ำ |
| O-8 | ถูกปฏิเสธสิทธิ์แล้วพาไป `/login` โดยไม่บอกเหตุผล | ต่ำ |
| O-9 | เพดานความยาวเหตุผลไม่มีใน REQUIREMENTS และไม่บอกบนกล่องแก้ผล | ต่ำ |
| O-10 | แก้เป็นสถานะเดิมได้และสร้างประวัติที่ไม่มีการเปลี่ยนแปลง | ต่ำ |
| O-11 | `/report?date=<ผิดรูปแบบ>` แสดงวันนี้เงียบ ๆ ขณะที่ API ตอบ 400 | ต่ำ |

### 4.3 อื่น ๆ

- ข้อเสนอแก้แผน P1–P5 (TEST-REPORT §5) ยังไม่ได้แก้ใน TEST-PLAN · P4 (ชื่อ field ของ TC-ML-1) แก้ในสคริปต์แล้ว (TEST-REPORT §8)
- TC-G5-3 ข้อ 60 วินาทีพอดีเป็นผลของนาฬิกาจำลอง ไม่ได้วัดจากเครือข่ายจริง (TEST-REPORT §4 F2)
- การล่าบั๊ก D5 ไม่ได้ "ตาบอด" เต็มที่: ผู้สอบเขียน `BUGS-SECRET.md` เอง และผู้เขียนชุดทดสอบได้อ่านคอมเมนต์ใน `web/lib/__tests__/run.sh` (TEST-REPORT §7 · BUG-HUNT.md หัวข้อความโปร่งใส)

---

### 4.4 สิ่งที่เกิดระหว่างระยะ M/C และต้องเปิดเผย

| # | เรื่อง | ผลกระทบ · การจัดการ | หลักฐาน |
|---|---|---|---|
| 1 | เช่าเครื่องด้วย image `pytorch/pytorch:2.7.1-cuda12.8` แทน 2.14.0 ที่ตั้งใจ (ลืมตั้ง `VAST_IMAGE`) | ไม่ลบเครื่อง · สคริปต์ติดตั้งแทน torch ด้วย 2.14.0 ตาม pin ก่อนเทรน · `train-config.json` `versions` บันทึกรุ่นที่ใช้จริง | `evidence/live/vast_instance_start.json` |
| 2 | รอบเทรนแรก (19:50:12Z) ล้มทันที: kernel ของ liger ใช้ triton ซึ่งต้องมี C compiler แต่ image ไม่มี `gcc` | ติดตั้ง `gcc libc6-dev` · ทดสอบ kernel triton ผ่าน · เริ่มเทรนใหม่ 19:54:19Z (PHASE `setup` 19:54:14Z → `train`) · ไม่แก้โค้ด · ช่วง `train` จึงมี 2 ช่วงใน heartbeat | heartbeat 19:50:12Z–19:54:19Z |
| 3 | `hidden_eval.py` · `loadgen.py` · `failover.py` เปิด `hidden/<id>` ไม่มีนามสกุล แต่ชุด T0 เป็น `<id>.jpg` | รอบแรกหยุดก่อนส่งคำขอ (ไม่มี `eval_started.utc` · access log 102 บรรทัด = val 100 + curl 2) · รันจริงผ่าน symlink `~/hw/hidden_ids/<id>` · แก้โค้ดภายหลังใน `5a916aa` (ตรวจ: พบ 26/26 sha ตรง · โค้ดเดิมพบ 0/26) | `results/quality/eval_started.utc` |
| 4 | C1 รอบแรก ERROR ทั้ง 10 รายการ: เว็บส่งภาพสแกนเต็มขนาด vLLM ตอบ 400 "Input length (8679) exceeds … 8192" | แก้เว็บให้ย่อภาพแบบเดียวกับ `common.target_size` (`f579c7e` · unit test 36/36 · พิสูจน์ด้วยการเปลี่ยนเป็น `Math.round` แล้วเทสต์ 160×2560 ไม่ผ่าน) · **C1 ส่ง 10 รายการผ่านเว็บรวม 3 รอบ**: รอบ ERROR · รอบที่เว็บมีการแก้แล้วแต่ build stamp ยังเป็น `0f07fd8` · รอบสุดท้ายที่ build ใหม่ stamp `f579c7e` (ใช้รอบนี้ใน `E2E.md` และ `gpu-e2e.gif`) | `results/deploy/E2E.md` · `nginx_access.log` |
| 5 | Failover รอบแรก (21:12:55Z) ล้มก่อนหยุด GPU: `cluster.sh` ไม่มีบิต executable (git เก็บเป็น 100644 · `failover_smoke.py` ใช้ cluster.sh ปลอมของตัวเองจึงไม่เจอ) | ไม่มีแถวใดถูกเขียนลง `loadgen_raw.jsonl` / `summary.json` แต่คำขอ ~90 s ของรอบนั้นอยู่ใน `nginx_access.log` (21:12:55–21:14:30Z มี 2,364 บรรทัดที่ไม่มีแถวคู่ รวมคำขอจากเว็บราว 250 · แยกครบทั้ง 3,003 บรรทัดใน SERVING.md §4) · `chmod +x` แล้วรันใหม่ 21:15:56Z · แก้ใน repo `a26da0a` | SERVING.md §4 |
| 6 | `gpu-load.gif` อัดหลังจบบันได c3 (21:10:58Z) ยังอยู่ในช่วง `load` และระบบแบบที่ 3 ยังเปิด | ภาพแสดงหน้า `/telemetry` ขณะเว็บส่งงาน ไม่ใช่ขณะ loadgen ยิง | `evidence/gif/gpu-load.gif` |
| 7 | `error_log_time_within_1s` ใน `failover_timeline.json` จับบรรทัดระดับ `info` ได้ด้วย | ใช้บรรทัด `connect() failed` 21:16:26 เป็นหลักฐานแทน | SERVING.md §4 |
| 8 | หน้า `/telemetry` เฟรมแรกของ `gpu-failover.gif` แสดงแถว `mock-ai-0:8000` · `mock-ai-1:8000` ก่อนมีคำตอบแรก แล้วจึงเป็น `127.0.0.1:8001/8002` | ข้อบกพร่องด้านแสดงผลของเว็บในโหมด GPU (แถว seed จาก `TELEMETRY_UPSTREAMS` ค่าตั้งต้น) · ยังไม่แก้ | `gpu-failover.webm` วินาทีที่ 0 |
| 9 | วิดีโอย้อนตรวจใช้เลข instance `66829833` เป็นตัวหาแถวบน Billing แทนป้าย `hw-21b-2ogiw8` | หน้า Billing ตอนอัด (21:42Z) แสดงคอลัมน์ ID ไม่แสดงป้าย (ค้นข้อความทั้งหน้าไม่พบ `hw-21`) · ป้ายคู่กับเลขนี้ใน `vast_instance_end.json` | `evidence/live/vast_backcheck.mp4` |
| 10 | M4b: ไม่ระบุ `id` ที่ตอบผิด | ดูครบ 26 ใบแล้วไม่เห็นใบผิด จึงไม่เดา `id` (ยอมไม่ได้คะแนน M4b) | COMPARE.md §2 |
| 11 | ไม่ได้รวมภาพ timelapse เป็น `train.mp4` · `eval.mp4` บนเครื่องเช่าก่อนเข้าช่วง `teardown` (ขั้นที่ 4 ข้อ 5 · พลาดในขั้นตอน) | ภาพ `train_0001`–`train_0078` และ `eval_0001`–`eval_0024` (102 ภาพ) อยู่บน `evidence-live` และ sha256 อยู่ใน heartbeat ครบ · `train.mp4` · `eval.mp4` บน `evidence-live` สร้างภายหลังบนเครื่องเรา (หลังลบเครื่อง) จากภาพ 102 ภาพชุดเดียวกันในโซ่ ไม่มีภาพเพิ่ม และ push แยกเป็น commit `7cca975` (2026-12-19 23:57Z) หลัง commit ปิดงาน · วิดีโอ 2 ไฟล์นี้จึงไม่อยู่ใน heartbeat | `evidence/live/timelapse/frames/` · `evidence/live/timelapse/train.mp4` · `eval.mp4` |
| 12 | Failover: `stop_utc` − `t0_utc` = 32.757 s เกินช่วง 30 ± 2 s | `stop_utc` บันทึกตอน `cluster.sh kill-gpu 1` คืนค่า (ส่ง `TERM` แล้วรอก่อน `KILL`) ไม่ใช่ตอนสั่งหยุด · เวลาสั่งหยุดคือ `scheduled_stop_utc` 21:16:26.200Z (30.015 s) · 8002 หยุดรับงานที่เวลานี้: `connect() failed` 21:16:26 · heartbeat GPU 1 หน่วยความจำ 20,916 → 1 MB ที่ 21:16:29 · ถ้านับด้วยเวลาสั่งหยุด error 1 รายการจะย้ายจาก [0, 30) ไป [30, 40) (`loadgen_raw.jsonl` request_id `388ce5b5…` ไป 8002 · `t_start` วินาที 29.901 · `t_end` วินาที 30.514 จึงยังไม่จบตอนสั่งหยุด) · ช่วง [40, 90) ยังเป็น 0 · `failover_timeline.json` แก้ไม่ได้เพราะ sha256 อยู่ใน heartbeat | SERVING.md §4 |
| 13 | ลำดับรายการของ loadgen ไม่ตรงสูตร `ORDER[(u + j) % 26]` | `app/ai/loadgen/loadgen.py` บรรทัด 99 เลื่อน `index += n` แทน +1 จึงส่ง `ORDER[(u + j·n) % 26]` · คำขอแรกของผู้ใช้ทุกคนตรงสูตร (1,421/1,421) · คำขอถัดไปไม่ตรง 13,927 จาก 15,665 แถว · ทุกคำขอยังเป็นรายการจากชุดวัดผลลับ · ค่าใน `summary.json` คำนวณซ้ำจากไฟล์ดิบได้ตรงเพราะไม่ขึ้นกับลำดับรายการ · ไม่แก้โค้ดย้อนหลังเพื่อให้โค้ดใน repo ตรงกับโค้ดที่สร้างไฟล์ดิบ | SERVING.md §5 |

## 5. ข้อสรุปการส่งมอบตาม Exit Criteria

### 5.1 Exit Criteria ของระยะ D (TEST-PLAN §6 · ผลจาก TEST-REPORT §6)

| # | เงื่อนไข | ผล |
|---|---|---|
| E1 | Must ที่ไม่ผ่าน = 0 จาก 54 | ผ่าน · 0 |
| E2 | อัตราผ่าน ≥ 95% (≥ 55/57) | ผ่าน · 57/57 = 100% |
| E3 | ★ ผ่าน 16/16 | ผ่าน · 16/16 |
| E4 | GIF 57/57 · ≤ 3 MB · ≤ 20 วินาที · 960 px · รวม ≤ 90 MB | ผ่าน · ใหญ่สุด 2,968,445 ไบต์ · ยาวสุด 19.5 วินาที · รวม 64,246,794 ไบต์ (+ GIF ฉาก GPU 7,050,156) |
| E5 | 2 รอบติดกันผลตรงกัน · flaky 0 | ผ่าน · flaky 0 |
| E6 | FR 16/16 · BR 16/16 มีข้อที่ผ่าน | ผ่าน · FR 16/16 · BR 16/16 |

### 5.2 เกณฑ์ของระยะ M/C

| # | เกณฑ์ | ค่าที่ต้องได้ | ค่าที่วัดได้ | ผล |
|---|---|---|---|---|
| 1 | E6 · FR-16 (TC-ML-1) | ผ่าน | ผ่าน 2 รอบ | ผ่าน |
| 2 | NFR-01 · เวลาเริ่มตอบ | p95 ≤ 3,000 ms ในระดับที่นับเป็นความจุ | สูงสุด 2,579 ms (c3 N = 256) | ผ่าน |
| 3 | NFR-02 · ความเร็ว | p5 ≥ 15.0 token/s | ต่ำสุด 31.8 (c3 N = 256) | ผ่าน |
| 4 | NFR-03 · ความเสถียร | error < 1% ต่อระดับ | 0.00% ทุกระดับ | ผ่าน |
| 5 | NFR-04 · คุณภาพบนชุดวัดผลลับ | `acc_all` ≥ 80.0 | ดูด้วยตา 26/26 ใบถูก 3 ช่อง (ค่าทางการคิดโดย `hw_checker`) | ผ่าน (ตามการดูด้วยตา) |
| 6 | NFR-05 · ดีกว่า Baseline | ≥ 5.0 | validation +100.0 · ชุดลับ Baseline null 26/26 | ผ่าน |
| 7 | NFR-06 · Failover | error [40, 90) = 0 | 0 จาก 835 | ผ่าน |
| 8 | NFR-09 · เวลาเทรนและทรัพยากร | `train` ≤ 60 นาที · 2 GPU ≥ 24 GB · `image_size` เดียว | 1,137.5 s · 2× 24,576 MB · 1280 | ผ่าน |
| 9 | `summary.json` ตรงกับที่ `hw_checker` คำนวณ | ต่าง ≤ 1% | ไม่ได้รัน `hw_checker` (ผู้ตรวจเป็นผู้รัน) · `summary.json` คำนวณจาก `loadgen_raw.jsonl` ไฟล์เดียวกันที่ส่ง | ตรวจโดยผู้ตรวจ |

### 5.3 ข้อสรุป

- **ส่งมอบได้:** เกณฑ์ระยะ D 6/6 และเกณฑ์ระยะ M/C 8 ข้อที่วัดเองได้ผ่านทั้งหมด · ข้อ 9 เป็นการตรวจของผู้ตรวจ
- ข้อจำกัดที่ผู้รับมอบควรรู้: ตัวเลข +100.0 วัดการทำตามรูปแบบ JSON มากกว่าความแม่นในการอ่าน (COMPARE.md §1.1) · validation และชุดลับเป็นใบสังเคราะห์รูปแบบเดียว ยังไม่รู้ผลกับสแกนจริง · รายการเปิดเผยข้อ 4.4
