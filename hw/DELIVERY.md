# DELIVERY · รายงานส่งมอบ · โจทย์ 3 · InvoiceFlow (แทร็ก B)

> **สถานะเอกสาร: ฉบับร่าง (DRAFT) · 2026-12-16** — เขียนหลังจบระยะ D (D1–D5) · ระยะ M (เทรน LoRA) และ C (vLLM บน GPU เช่า) ยังไม่ได้ทำ · ต้องเขียนให้จบหลังระยะ M · C · E โดยแทนทุกช่อง `รอระยะ M/C` ด้วยค่าจริงจากไฟล์ผล  
> **ค่าประจำข้อ:** เลขผู้สอบ `21` · ป้ายเครื่อง `hw-21b-2ogiw8`  
> **อ้างอิง:** [USER-STORIES.md](docs/USER-STORIES.md) · [REQUIREMENTS.md](docs/REQUIREMENTS.md) · [TEST-PLAN.md](test/TEST-PLAN.md) · [TEST-REPORT.md](test/TEST-REPORT.md) · [BUG-HUNT.md](test/BUG-HUNT.md) · [EXPLORATION.md](test/EXPLORATION.md) · `README.md` โจทย์กลาง (ขั้น E3 · การวัด Serving) · `problems/03_invoiceflow.md` หัวข้อ 7–8

ตัวเลขทุกตัวในเอกสารนี้มาจากไฟล์ที่อ้างในวงเล็บ ไม่มีตัวเลขที่ประมาณเอง

---

## 1. สรุปผู้บริหาร

- **เว็บ (โหมดจำลอง `AI_MODE=mock`) ผ่านการทดสอบที่รันได้ครบ:** รอบตัดสินหลังแก้เว็บ (`final1` = `final2`) ผ่าน 55 · ไม่ผ่าน 0 · ยังไม่รัน 1 จาก 57 ข้อ · รวม TC-BUG-1 ที่ผ่านในระยะ D5 เป็น **ผ่าน 56/57 = 98.2%** · Test Case ขั้นต่ำของโจทย์ (★) ผ่าน 16/16 · Must ไม่ผ่าน 0 จาก 54 · flaky 0 (TEST-REPORT §3 · §6)
- **ล่าบั๊ก `BUG_MODE=1` จับได้ 3 จาก 3** (R1 · R2 · G6) · `BUG_MODE=0` ไม่ผ่าน 0 จาก 26 ข้อ (BUG-HUNT.md)
- **สำรวจ D1:** 74 ขั้น · ไม่ตรงกับ REQUIREMENTS 0 · ข้อสังเกต 11 ข้อ ยังเปิดทั้งหมด (EXPLORATION.md)
- **User Story ระดับ Must:** 20 เรื่อง · ตารางข้อ 2 มี 20 แถว · ผ่าน 19 · ไม่ผ่าน 0 · ยังไม่รัน (รอ M/C) 1
- **ส่วนโมเดลและ Serving ยังไม่มีผล:** ไม่มี `results/train/*.json` และ `results/serving/summary.json` (TEST-REPORT §2 แถว TC-ML-1) · เกณฑ์ที่ขึ้นกับระยะ M/C ทั้งหมดยังตัดสินไม่ได้ (ข้อ 5)
- **ข้อสรุป:** ส่วนเว็บผ่าน Exit Criteria ของระยะ D ที่วัดได้แล้ว · **ยังตัดสินไม่ได้ว่าส่งมอบได้ทั้งระบบ** จนกว่าระยะ M/C จะวัดเกณฑ์ที่ค้าง (ข้อ 5)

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
| US-08 | FR-05, FR-08, NFR-04 | TC-READ-1 · TC-G5-3 · TC-G12-1 · TC-RES-1 · TC-ML-1 (ยังไม่รัน) | — | ผ่าน 4/5 TC | **ยังไม่รัน (รอ M/C)** |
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

เหตุที่ US-08 ยังเป็น "ยังไม่รัน (รอ M/C)": Requirement NFR-04 (`acc_all` ≥ 80.0 บนชุดวัดผลลับ) ตรวจด้วย TC-ML-1 ซึ่งรอไฟล์ผลของระยะ M/C · TC-READ-1 ทดสอบการอ่านและแสดง 7 ช่องในโหมดจำลองเท่านั้น (ผ่าน) · ความแม่นของโมเดลจริงวัดได้ในระยะ M/C

### 2.2 เรื่องระดับ Should

| User Story | ระดับ | Requirement (REQUIREMENTS §4) | Test Case · ผล | Requirement ที่ไม่มี TC | นับ | ผล |
|---|---|---|---|---|---|---|
| US-21 | Should | FR-05, FR-16, NFR-04, NFR-05, NFR-09 | TC-READ-1 · TC-G5-3 · TC-ML-1 (ยังไม่รัน) | — | ผ่าน 2/3 TC | **ยังไม่รัน (รอ M/C)** |
| US-22 | Should | FR-16, NFR-01, NFR-02, NFR-03, NFR-06 | TC-FO-1 · TC-ML-1 (ยังไม่รัน) | — | ผ่าน 1/2 TC | **ยังไม่รัน (รอ M/C)** |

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
| FR-16 | TC-ML-1 (ยังไม่รัน) | ยังไม่รัน (รอ M/C) |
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
| NFR-01 | TC-ML-1 (ยังไม่รัน) | ยังไม่รัน (รอ M/C) |
| NFR-02 | TC-ML-1 (ยังไม่รัน) | ยังไม่รัน (รอ M/C) |
| NFR-03 | TC-ML-1 (ยังไม่รัน) | ยังไม่รัน (รอ M/C) |
| NFR-04 | TC-ML-1 (ยังไม่รัน) | ยังไม่รัน (รอ M/C) |
| NFR-05 | TC-ML-1 (ยังไม่รัน) | ยังไม่รัน (รอ M/C) |
| NFR-06 | TC-FO-1 | ผ่าน |
| NFR-07 | TC-SYS-1 · TC-G1-1 | ผ่าน |
| NFR-08 | TC-SEC-1 | ผ่าน |
| NFR-09 | TC-ML-1 (ยังไม่รัน) | ยังไม่รัน (รอ M/C) |
| NFR-10 | TC-G5-1 · TC-G8-4 · TC-LB-1 | ผ่าน |

---

## 3. ผล Serving และคุณภาพโมเดล

**ยังไม่มีผล** — ระยะ M และ C ต้องเช่าเครื่อง GPU และยังไม่ได้ทำ · ทุกค่าในตารางนี้เป็น `รอระยะ M/C` · protocol ตาม README "การวัด Serving" และ "การวัดคุณภาพบนชุดวัดผลลับ" · เกณฑ์ตาม REQUIREMENTS §3 และ `problems/03_invoiceflow.md` หัวข้อ 7–8

### 3.1 คุณภาพโมเดล (ขั้น M3 · C2)

| ตัวชี้วัด | เกณฑ์ | ที่มาเกณฑ์ | ไฟล์ผล | ค่าที่วัดได้ |
|---|---|---|---|---|
| `acc_all` ของโมเดลที่เทรน บนชุดวัดผลลับ 26 ใบ | ≥ 80.0 | NFR-04 · โจทย์หัวข้อ 7 | `results/quality/predictions.jsonl` (คิดโดย `hw_checker`) | รอระยะ M/C |
| `acc_all` โมเดลที่เทรน − Baseline (โมเดลตั้งต้นไม่ใส่ adapter · prompt · `image_size` · `temperature = 0` · `max_tokens` ชุดเดียวกัน) | ≥ 5.0 | NFR-05 | `results/quality/baseline_predictions.jsonl` · `predictions.jsonl` | รอระยะ M/C |
| ค่าเดียวกันบน validation ของตัวเอง (50 ใบ) | รายงานคู่กับชุดลับ | README ขั้น M3 · M4 | `results/train/COMPARE.md` · `val_predictions.jsonl` | รอระยะ M/C |
| เวลาเทรน · เครื่อง | ช่วง `train` ≤ 60 นาที · GPU รุ่นเดียวกัน 2 ใบ VRAM ใบละ ≥ 24 GB | NFR-09 | `results/train/model-card.json` · `train-log.csv` | รอระยะ M/C |

### 3.2 ความจุ 3 แบบ (ขั้น C3)

ยิงด้วย `loadgen` บนเครื่องเช่าไปที่ `http://127.0.0.1:8080` · closed-loop think time 0 วินาที · `stream: true` · `temperature: 0` · `max_tokens` 256 · N = 1, 2, 4, 8, 16, 32, 64, 128, 256, 512 · warm-up 10 วินาที + วัด 60 วินาทีต่อขั้น · หยุดเมื่อไม่ผ่าน SLO 2 ขั้นติดกัน · **SLO ของ 1 ขั้น: p95 `ttft_ms` ≤ 3,000 ms และ p5 `speed_tps` ≥ 15.0 token/วินาที และ error rate < 1%** (NFR-01 · NFR-02 · NFR-03 · README การวัด Serving)

| แบบ | การตั้งค่า | ความจุ (N สูงสุดที่ผ่าน SLO) | p95 `ttft_ms` | p5 `speed_tps` | throughput · `tokens_per_s` | error rate |
|---|---|---|---|---|---|---|
| `c1` | 1 replica บน GPU 0 · `--max-num-seqs 1` | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C |
| `c2` | 1 replica บน GPU 0 · Continuous Batching (`--max-num-seqs` ≥ 2) | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C |
| `c3` | 2 replica ทั้ง 2 GPU หลัง NGINX `least_conn` | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C | รอระยะ M/C |

ไฟล์ผล: `results/serving/loadgen_raw.jsonl` · `summary.json` · `nginx_access.log` · `nginx_error.log` · `nginx.conf` · `nginx_c1.conf` · `nginx_c2.conf` · `SERVING.md`

### 3.3 Failover (ขั้น C4)

| เรื่อง | เกณฑ์ | ค่าที่วัดได้ |
|---|---|---|
| ผู้ใช้ `N_f` = max(1, ⌊ความจุ `c3` × 0.5⌋) · ยิง 90 วินาที · หยุด replica บน GPU 1 (พอร์ต `8002`) ที่วินาทีที่ 30 (±2) | — | รอระยะ M/C |
| error และ `stream_broken` ช่วง [0, 30) · [30, 40) | บันทึกตามจริง | รอระยะ M/C |
| error ช่วง [40, 90) | = 0 (NFR-06) | รอระยะ M/C |
| `nginx_error.log` มีบรรทัดเชื่อมต่อ upstream GPU 1 ไม่ได้ภายใน 10 วินาทีหลังหยุด · หน่วยความจำ GPU 1 ใน `heartbeat.jsonl` ลดลงภายใน 15 วินาที | README Failover | รอระยะ M/C |

ไฟล์ผล: `results/serving/failover_timeline.json` · `evidence/gif/gpu-failover.gif` · ผลโหมดจำลองของ Failover (TC-FO-1 ผ่าน) อยู่ใน TEST-REPORT §2 และไม่ใช้แทนผลบน GPU

---

## 4. สิ่งที่ยังไม่ผ่าน

### 4.1 Test Case ที่ยังไม่รัน (TEST-REPORT §2 · §3)

| Test Case | เหตุ | Requirement ที่ค้าง |
|---|---|---|
| TC-ML-1 | ไม่มี `results/train/*.json` · `results/serving/summary.json` — รอระยะ M/C | FR-16 · NFR-09 (และเกณฑ์ NFR-01 ถึง NFR-05 ที่อยู่ในผลที่คาดของข้อนี้) |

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

- ข้อเสนอแก้แผน P1–P5 (TEST-REPORT §5) ยังไม่ได้แก้ใน TEST-PLAN · P4 ระบุว่า TC-ML-1 ใช้ชื่อ field ของ `summary.json` แบบสมมติ ต้องปรับเมื่อได้ schema จริงในระยะ M/C
- TC-G5-3 ข้อ 60 วินาทีพอดีเป็นผลของนาฬิกาจำลอง ไม่ได้วัดจากเครือข่ายจริง (TEST-REPORT §4 F2)
- การล่าบั๊ก D5 ไม่ได้ "ตาบอด" เต็มที่: ผู้สอบเขียน `BUGS-SECRET.md` เอง และผู้เขียนชุดทดสอบได้อ่านคอมเมนต์ใน `web/lib/__tests__/run.sh` (TEST-REPORT §7 · BUG-HUNT.md หัวข้อความโปร่งใส)

---

## 5. ข้อสรุปการส่งมอบตาม Exit Criteria

### 5.1 Exit Criteria ของระยะ D (TEST-PLAN §6 · ผลจาก TEST-REPORT §6)

| # | เงื่อนไข | ผล |
|---|---|---|
| E1 | Must ที่ไม่ผ่าน = 0 จาก 54 | ผ่าน · 0 |
| E2 | อัตราผ่าน ≥ 95% (≥ 55/57) | ผ่าน · 56/57 = 98.2% |
| E3 | ★ ผ่าน 16/16 | ผ่าน · 16/16 |
| E4 | GIF 57/57 · ≤ 3 MB · ≤ 20 วินาที · 960 px · รวม ≤ 90 MB | ผ่าน · ใหญ่สุด 2,968,445 ไบต์ · ยาวสุด 19.5 วินาที · รวม 61,901,973 ไบต์ |
| E5 | 2 รอบติดกันผลตรงกัน · flaky 0 | ผ่าน · flaky 0 |
| E6 | FR 16/16 · BR 16/16 มีข้อที่ผ่าน | **รอ M/C** · FR 15/16 (FR-16 รอ TC-ML-1) · BR 16/16 |

### 5.2 เกณฑ์ที่ยังค้าง (ทั้งหมดรอระยะ M/C)

| # | เกณฑ์ | ค่าที่ต้องได้ | ที่มา |
|---|---|---|---|
| 1 | E6 · FR-16 มี Test Case ที่ผ่าน (TC-ML-1) | TC-ML-1 ผ่าน | TEST-REPORT §6 |
| 2 | NFR-01 · เวลาเริ่มตอบ | p95 `ttft_ms` ≤ 3,000 ms ในขั้นโหลดที่ผ่าน | REQUIREMENTS §3 |
| 3 | NFR-02 · ความเร็วหลังเริ่มตอบ | p5 `speed_tps` ≥ 15.0 token/วินาที | REQUIREMENTS §3 |
| 4 | NFR-03 · ความเสถียร | error rate < 1% ต่อขั้น | REQUIREMENTS §3 |
| 5 | NFR-04 · คุณภาพโมเดล | `acc_all` บนชุดวัดผลลับ 26 ใบ ≥ 80.0 | REQUIREMENTS §3 |
| 6 | NFR-05 · ดีกว่า Baseline | `acc_all` โมเดลที่เทรน − Baseline ≥ 5.0 | REQUIREMENTS §3 |
| 7 | NFR-06 · Failover บน GPU | error ช่วง [40, 90) = 0 | REQUIREMENTS §3 |
| 8 | NFR-09 · ทรัพยากรและเวลาเทรน | ช่วง `train` ≤ 60 นาที · GPU 2 ใบ ≥ 24 GB · `image_size` ค่าเดียวทั้งเทรน วัด และ Serving | REQUIREMENTS §3 |
| 9 | `results/serving/summary.json` ตรงกับค่าที่ `hw_checker` คำนวณ | ต่างไม่เกิน 1% · ความจุและจำนวน error เท่ากันพอดี | README การวัด Serving · เกณฑ์ E3b |

### 5.3 ข้อสรุป

- **เว็บโหมดจำลอง:** ผ่าน Exit Criteria ของระยะ D ที่วัดได้แล้ว 5 จาก 6 ข้อ (E1 ถึง E5) · ไม่มี Test Case ที่ไม่ผ่าน · ข้อที่ยังไม่ครบ (E6) ขึ้นกับระยะ M/C เท่านั้น
- **ทั้งระบบ: ยังตัดสินไม่ได้ว่าส่งมอบได้** — เกณฑ์ 9 ข้อในข้อ 5.2 ยังไม่มีค่าวัด · ไม่ใช่ "ไม่ผ่าน" และไม่ใช่ "ผ่าน"
- ก่อนสรุปฉบับจริงต้อง: (1) ทำระยะ M · C แล้วเติมข้อ 3 และข้อ 5.2 จาก `results/` (2) รัน TC-ML-1 แล้วอัปเดต TEST-REPORT (3) ตัดสินส่งมอบได้/ไม่ได้ตามค่าจริง โดยใช้ตาราง 5.2 เป็นเกณฑ์
