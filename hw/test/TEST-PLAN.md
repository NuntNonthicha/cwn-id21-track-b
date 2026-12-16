# Test Plan · โจทย์ 3 · InvoiceFlow (D2)

> **โปรเจกต์:** InvoiceFlow — อ่านใบแจ้งหนี้และตรวจยอด (แทร็ก B)  
> **อ้างอิง:** [REQUIREMENTS.md](../docs/REQUIREMENTS.md) · [USER-STORIES.md](../docs/USER-STORIES.md) · [DESIGN.md](../docs/DESIGN.md) · [TEST-DATA.md](../docs/TEST-DATA.md) · ไฟล์โจทย์ `05_Final_Homework/problems/03_invoiceflow.md` §9 · โจทย์กลาง README ระยะ D (บรรทัด 436–445) · ข้อกำหนดของเว็บเพื่อการตรวจ (บรรทัด 725–808)  
> **ค่าประจำข้อ:** เลขผู้สอบ `21` · ป้ายเครื่อง `hw-21b-2ogiw8`

> **หมายเหตุ:** แผนนี้เขียน **ก่อนมีเว็บ** · ชื่อหน้า `data-testid` แอตทริบิวต์ `data-*` บัญชีทดสอบ และ Test API ใช้ตาม [DESIGN.md](../docs/DESIGN.md) ส่วนที่ 4 · ค่าที่ DESIGN ยังไม่กำหนด (เช่น path ของ API แก้ผล ชื่อโมดูลของ unit test) จะกำหนดตอนสร้างเว็บ แล้วแก้แผนนี้พร้อมบันทึกใน `PLAN-REVIEW.md`

---

## 1. ขอบเขต

| หัวข้อ | ในแผน | นอกแผน (วัดที่อื่น) |
|---|---|---|
| โหมด | `AI_MODE=mock` ทุกข้อ | `AI_MODE=gpu` (ฉาก GPU ในระยะ C) |
| หน้าที่ | FR-01 ถึง FR-16 ครบ | — |
| กติกา | G1–G12 · R1–R4 ครบ 16 ข้อ ที่ค่าขอบ | — |
| NFR | NFR-06 (Failover โหมดจำลอง) · NFR-07 (เปิดระบบ · 30 รายการใน 60 วินาที) · NFR-08 (API key · พอร์ต · ความลับ → TC-SEC-1) · NFR-10 (ป้ายในล็อก · request-id 1 : 1 · ประวัติแก้ผล → TC-G8-4) | NFR-01–05 · NFR-09 วัดในระยะ M/C (`COMPARE.md` · `SERVING.md`) |

ช่องโหว่ที่รู้: วันของรายการ (G9) ตัดเที่ยงคืน Asia/Bangkok ทดสอบ e2e ไม่ได้เพราะคุมนาฬิกาเซิร์ฟเวอร์ไม่ได้ · ทดสอบแค่ว่า `report-date` เปิดมาเป็นวันนี้ตาม Asia/Bangkok

## 2. สภาพแวดล้อมและเงื่อนไขก่อนเริ่ม (Entry Criteria)

| รายการ | ค่า |
|---|---|
| เปิดระบบ | `cd hw/app && cp .env.example .env && docker compose up -d --build` · service `web` `db` `nginx` `mock-ai-0` `mock-ai-1` |
| `.env` | `AI_MODE=mock` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `BUG_MODE=0` (ยกเว้น TC-BUG-1) · `MOCK_DELAY_MS=200` · `STUDENT_TAG=hw-21b-2ogiw8` |
| พร้อมรัน | `GET http://127.0.0.1:3430/api/health` → 200 `{"status":"ok"}` ภายใน 600 วินาที |
| เครื่องมือ | Playwright (`test/e2e/`) · บันทึกวิดีโอทุกข้อแล้วแปลงเป็น GIF 10 fps กว้าง 960 px ≤ 3 MB ≤ 20 วินาที (README บรรทัด 639) |
| ไฟล์ทดสอบ | สร้างด้วยสคริปต์ตาม TEST-DATA §5: JPG/PNG จริง 64 × 64 พิกเซล · PNG ขนาดพอดีไบต์ด้วย chunk `tEXt` · ไม่ commit ไฟล์ใหญ่ |
| บัญชี | `staff1` (U1) · `staff2` (U2) · `reviewer1` · `admin1` รหัส `Hw-test-pass` |

## 3. ขั้นตอนร่วม (อ้างในคอลัมน์ "ขั้นตอน")

| ชื่อ | ทำอะไร (Playwright) |
|---|---|
| `RESET` | `request.post('/api/test/reset')` header `X-Test-Key: hw-test-key` → 200 |
| `PAUSE` · `RESUME` | `request.post('/api/test/dispatcher')` body `{"paused": true}` · `{"paused": false}` header เดียวกัน → 200 |
| `LOGIN(u)` | `/login` → fill `login-username` = u · `login-password` = `Hw-test-pass` → click `login-submit` → รอ URL ไม่ใช่ `/login` |
| `SUBMIT(files[, ด่วน])` | `/submit` → `setInputFiles('[data-testid=submit-files]', files)` → ถ้าด่วน check `submit-urgent` → click `submit-send` → เก็บ response ของ `POST /api/batches` (status · header `Retry-After`) |
| `WAIT_FINAL(t)` | reload `/results` ทุก 1 วินาที จน `result-row` ของไฟล์ที่ส่งทุกแถวมี `data-status` ∈ {`OK` `WARN` `ALERT` `INVALID` `ERROR`} ภายใน t วินาที (ค่าตั้งต้น 60) |
| `ROW(f)` | `[data-testid=result-row][data-item="f"]` |
| `COUNT(u)` | `LOGIN(u)` → `/results` → นับ `result-row` |
| `API(u)` | `page.request` ใน context ที่ `LOGIN(u)` แล้ว (ใช้ cookie session เดียวกัน) |
| `REPLAY(u)` | ส่งคำขอแก้ผลที่จับได้ตอน `reviewer1` กด `override-submit` (URL + body เดิม) ซ้ำด้วย `API(u)` |
| `FILL200` | `PAUSE` → `staff1` ส่งปกติ 4 ชุด × 30 (`n10000_v700_g10700_m0_p001.jpg` … `_p120.jpg`) → `staff2` ส่งปกติ 30 + 30 + 19 (`_q001` … `_q079`) → `staff2` ส่งปกติ 1 (`_q080`) |

เงื่อนไขก่อนเริ่มของทุกข้อ (ถ้าไม่ระบุอื่น): `AI_MODE=mock` · `BUG_MODE=0` · เริ่มด้วย `RESET` · Dispatcher ทำงาน · ไฟล์ JPG 64 × 64 · ส่งเป็นชุดปกติ  
ทุกรายการที่ไม่ได้แก้ผล ต้องมี `data-original-status` = `data-status` · ทุกข้อบันทึก GIF ที่ `evidence/gif/TC-<id>.gif` (นับจากโฟลเดอร์ `hw/`)

ความสำคัญ: **Must** = ตรงกับเรื่อง Must หรือหมวด V ของผู้สอน · **Should** = เสริม

---

## 4. Test Case

★ = Test Case ขั้นต่ำของไฟล์โจทย์ §9 (16 ข้อ · รหัสและเจตนาตามไฟล์โจทย์)

### 4.1 เปิดระบบ เข้าสู่ระบบ และ build-stamp

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-SYS-1** | Health และ Test API ต้องมีคีย์ | FR-14 · NFR-07 · US-02 | Must | ระบบเพิ่งเปิด | ① `GET /api/health` ② `POST /api/test/reset` ไม่มี header ③ ส่งด้วย `X-Test-Key: wrong` ④ `POST /api/test/dispatcher` `{"paused": true}` ด้วยคีย์ผิด ⑤ `RESET` ด้วยคีย์ถูก ⑥ `COUNT(reviewer1)` | ① 200 body `{"status":"ok"}` ② 403 ③ 403 ④ 403 ⑤ 200 ⑥ `result-row` = 0 | `evidence/gif/TC-SYS-1.gif` |
| **TC-AUTH-1** | ล็อกอินครบ 4 บัญชี และ `build-stamp` ทุกหน้า | FR-01 · FR-13 · G12 · US-01 | Must | — | ① เปิด `/login` ② `LOGIN` ทีละบัญชี `staff1` `staff2` `reviewer1` `admin1` ③ อ่าน `build-stamp` ที่ `/login` · `/submit` (staff1) · `/results` `/report` (reviewer1) · `/telemetry` (admin1) | ② ทุกบัญชี `login-error` ไม่แสดง และ URL ออกจาก `/login` ③ ทั้ง 5 หน้ามี `build-stamp` ที่มีข้อความ `hw-21b-` · `mock` · commit ตรง `/\b[0-9a-f]{7,12}\b/` · เวลา UTC ตรง `/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/` ต่างจากนาฬิกาเครื่องทดสอบ ≤ 300 วินาที | `evidence/gif/TC-AUTH-1.gif` |
| **TC-AUTH-2** | รหัสผิดเข้าไม่ได้ · ไม่มี session ถูกพากลับ | FR-01 · FR-02 · G12 · US-01 | Must | ยังไม่ล็อกอิน | ① `/login` กรอก `staff1` + `Wrong-pass` → `login-submit` ② กรอก `nobody` + `Hw-test-pass` ③ `goto('/results')` · `goto('/submit')` | ① ② `login-error` แสดง · URL ยังเป็น `/login` · ไม่มี cookie session ③ URL สุดท้ายเป็น `/login` หรือ response 403 | `evidence/gif/TC-AUTH-2.gif` |

### 4.2 กติกาเฉพาะโจทย์ R1–R4 · G7 · โหมดจำลอง

**ขั้นตอนร่วม S-R** (ใช้ทุกแถวในตารางนี้): `RESET` → `LOGIN(staff1)` → `SUBMIT([ไฟล์])` → `POST /api/batches` = 201 → `WAIT_FINAL(60)` → ตรวจ `ROW(ไฟล์)`: `data-status` ตามตาราง · `data-original-status` เท่ากัน · `data-attempts` = `1` · คอลัมน์ M และ D ในแถวแสดงตามตาราง (`—` = `null`) · `conf_pct` = 90  
เงื่อนไขก่อน: `staff1` · `AI_MODE=mock` · `BUG_MODE=0`

| รหัส | ★ | กติกา · จุด | ไฟล์ | ผลที่คาดหวัง `data-status` (M · D) | อ้างอิง | ความสำคัญ | GIF |
|---|---|---|---|---|---|---|---|
| **TC-R1-1** | ★ | R1 · ต่ำกว่าเส้น (D 0) | `n10000_v700_g10700_m0.jpg` | `OK` (0 · 0) | R1 · FR-07 · US-09 | Must | `evidence/gif/TC-R1-1.gif` |
| **TC-R1-2** | ★ | R1 · เท่ากับเส้น (D 1) | `n10000_v700_g10701_m0.jpg` | `OK` (0 · 1) | R1 · FR-07 · US-09 | Must | `evidence/gif/TC-R1-2.gif` |
| **TC-R1-3** | ★ | R1 · สูงกว่าเส้น (D 2) | `n10000_v700_g10702_m0.jpg` | `ALERT` (0 · 2) | R1 · FR-07 · US-09 | Must | `evidence/gif/TC-R1-3.gif` |
| **TC-R1-4** | ★ | R1 · สูงกว่าเส้นด้านขาด (D 2) | `n10000_v700_g10698_m0.jpg` | `ALERT` (0 · 2) | R1 · FR-07 · US-09 | Must | `evidence/gif/TC-R1-4.gif` |
| **TC-R2-1** | ★ | R2 · ต่ำกว่าเส้น (`gross_c` 999,999) | `n934579_v65420_g999999_m0.jpg` | `OK` (0 · 0) | R2 · FR-07 · US-10 | Must | `evidence/gif/TC-R2-1.gif` |
| **TC-R2-2** | ★ | R2 · เท่ากับเส้น (1,000,000) | `n934579_v65421_g1000000_m0.jpg` | `WARN` (0 · 0) | R2 · FR-07 · US-10 | Must | `evidence/gif/TC-R2-2.gif` |
| **TC-R2-3** | ★ | R2 · สูงกว่าเส้น (1,000,001) | `n934579_v65422_g1000001_m0.jpg` | `WARN` (0 · 0) | R2 · FR-07 · US-10 | Must | `evidence/gif/TC-R2-3.gif` |
| **TC-R3-1** | ★ | R3 · ต่ำกว่าเส้น (M 0) | `n10000_v700_g10700_m0.jpg` | `OK` (0 · 0) | R3 · FR-07 · US-11 | Must | `evidence/gif/TC-R3-1.gif` |
| **TC-R3-2** | ★ | R3 · เท่ากับเส้น (M 1) | `n10000_v700_g10700_m1.jpg` | `WARN` (1 · 0) | R3 · FR-07 · US-11 | Must | `evidence/gif/TC-R3-2.gif` |
| **TC-R3-3** | ★ | R3 · สูงกว่าเส้น (M 2) | `n10000_v700_g10700_m2.jpg` | `ALERT` (2 · 0) | R3 · FR-07 · US-11 | Must | `evidence/gif/TC-R3-3.gif` |
| **TC-R4-1** | ★ | R4 · ต่ำกว่าเส้น (`gross_c` = `null`) | `n0_v0_g0_m0.jpg` | `INVALID` (0 · —) | R4 · FR-07 · US-12 | Must | `evidence/gif/TC-R4-1.gif` |
| **TC-R4-2** | ★ | R4 · เท่ากับเส้น (`gross_c` 1) | `n1_v0_g1_m0.jpg` | `OK` (0 · 0) | R4 · FR-07 · US-12 | Must | `evidence/gif/TC-R4-2.gif` |
| **TC-R4-3** | ★ | R4 · สูงกว่าเส้น (`gross_c` 2) | `n2_v0_g2_m0.jpg` | `OK` (0 · 0) | R4 · FR-07 · US-12 | Must | `evidence/gif/TC-R4-3.gif` |
| **TC-PRI-1** | ★ | G7 · R2 + R3 (M 2) | `n934579_v65421_g1000000_m2.jpg` | `ALERT` (2 · 0) | G7 · R2 · R3 · FR-07 · US-13 | Must | `evidence/gif/TC-PRI-1.gif` |
| **TC-PRI-2** | ★ | G7 · R4 + R3 (M 2) | `n10000_v700_g0_m2.jpg` | `INVALID` (2 · —) | G7 · R4 · R3 · FR-07 · US-13 | Must | `evidence/gif/TC-PRI-2.gif` |
| **TC-MOCK-1** | ★ | ชื่อไฟล์ไม่ตรงรูปแบบ → ค่าตั้งต้น | `scan.jpg` | `OK` (0 · 0) · ยอด 100.00 / 7.00 / 107.00 | FR-14 · FR-07 · US-02 | Must | `evidence/gif/TC-MOCK-1.gif` |
| **TC-MOCK-2** | | ข้อความต่อท้ายรูปแบบ (`_a`) ยังอ่านค่า | `n10000_v700_g10702_m0_a.jpg` | `ALERT` (0 · 2) — ถ้าได้ `OK` แปลว่าตกไปใช้ค่าตั้งต้นผิด | FR-14 · R1 · US-02 | Should | `evidence/gif/TC-MOCK-2.gif` |

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-READ-1** | ช่องที่อ่านได้ 7 ช่อง · `conf_pct` · header ถูกเก็บ | FR-05 · FR-08 · FR-04 · US-08 | Must | `staff1` | `RESET` → `SUBMIT([n10000_v700_g10700_m1_r1.jpg])` → `WAIT_FINAL` → อ่านข้อความและแอตทริบิวต์ของ `ROW` | เลขที่ว่าง (`null`) · วันที่ ผู้ขาย ผู้ซื้อ = `MOCK` · ยอด `100.00` / `7.00` / `107.00` · `conf_pct` = 90 · M = 1 · D = 0 · `data-status` = `WARN` · `data-unit` = `U1` · `data-urgent` = `false` · `data-seq` = `1` · `data-attempts` = `1` · `data-request-id` ตรง `/^[0-9a-f]{32}$/` · `data-upstream` ตรง `/^\S+:\d+$/` | `evidence/gif/TC-READ-1.gif` |

### 4.3 การส่งชุด G1 · G2 · G3 (atomic)

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-G1-1** | ชุด 30 รายการรับ และเสร็จใน 60 วินาที | G1 · FR-03 · NFR-07 · US-02 | Must | `staff1` | `RESET` → `SUBMIT` 30 ไฟล์ `n10000_v700_g10700_m0_g001.jpg` … `_g030.jpg` → `WAIT_FINAL(60)` นับเวลาจากกด `submit-send` | HTTP 201 · `result-row` 30 แถว · ทั้ง 30 แถว `data-status` = `OK` ภายใน 60 วินาที | `evidence/gif/TC-G1-1.gif` |
| **TC-G1-2** | ชุด 31 รายการปฏิเสธทั้งชุด | G1 · FR-03 · US-02 | Must | `staff1` | `RESET` → `SUBMIT` 31 ไฟล์ `_g001` … `_g031` → `COUNT(reviewer1)` | HTTP 422 · `submit-error` แสดง · `result-row` = 0 | `evidence/gif/TC-G1-2.gif` |
| **TC-G1-3** | ชุด 0 รายการปฏิเสธ | G1 · FR-03 · US-02 | Must | `staff1` | `RESET` → `/submit` ไม่เลือกไฟล์ → click `submit-send` → `API(staff1)` `POST /api/batches` multipart ไม่มีไฟล์ → `COUNT(reviewer1)` | `submit-error` แสดง · API ตอบ 422 · `result-row` = 0 | `evidence/gif/TC-G1-3.gif` |
| **TC-G2-1** | ไฟล์ 5,242,879 และ 5,242,880 ไบต์รับ | G2 · FR-03 · US-03 | Must | `staff1` · PNG พอดีไบต์ | `RESET` → ชุด A: `n10000_v700_g10700_m0_s5242879.png` (5,242,879 B) + `n10000_v700_g10700_m0_x.jpg` → ชุด B: `n10000_v700_g10700_m0_s5242880.png` (5,242,880 B) + `n10000_v700_g10700_m0_y.jpg` → `WAIT_FINAL` | ทั้ง 2 ชุด HTTP 201 · `result-row` 4 แถว ทุกแถว `OK` | `evidence/gif/TC-G2-1.gif` |
| **TC-G2-2** | ไฟล์ 5,242,881 ไบต์ (เกิน 1 ไบต์) ปฏิเสธทั้งชุด | G2 · FR-03 · US-03 | Must | `staff1` | `RESET` → `SUBMIT([n10000_v700_g10700_m0_s5242881.png, n10000_v700_g10700_m0_z.jpg])` → `COUNT(reviewer1)` | HTTP 422 · `submit-error` แสดง · `result-row` = 0 (ไฟล์คู่ก็ไม่ถูกบันทึก) | `evidence/gif/TC-G2-2.gif` |
| **TC-G2-3** | ตรวจ magic bytes ไม่ดูแค่นามสกุล | G2 · FR-03 · US-03 | Must | `staff1` | `RESET` → ① `SUBMIT([n10000_v700_g10700_m0_fake.jpg (เนื้อ "not a real jpeg"), n10000_v700_g10700_m0_x.jpg])` ② `SUBMIT([n10000_v700_g10700_m0_doc.pdf (PDF จริง), n10000_v700_g10700_m0_x.jpg])` → `COUNT(reviewer1)` | ① ② HTTP 422 · `submit-error` แสดง · `result-row` = 0 | `evidence/gif/TC-G2-3.gif` |
| **TC-G3-1** | ด่วน 4 และ 5 รายการรับ · `data-urgent` ถูก | G3 · FR-03 · US-04 | Must | `staff1` · Dispatcher หยุด | `RESET` → `PAUSE` → `SUBMIT` ด่วน 4 ไฟล์ `n10000_v700_g10700_m0_u1.jpg` … `_u4.jpg` → `SUBMIT` ด่วน 5 ไฟล์ `_v1` … `_v5` | ทั้ง 2 ชุด HTTP 201 · `result-row` 9 แถว ทุกแถว `data-urgent` = `true` · `data-status` = `QUEUED` · `data-seq` ว่าง | `evidence/gif/TC-G3-1.gif` |
| **TC-G3-2** | ด่วน 6 รายการปฏิเสธทั้งชุด | G3 · FR-03 · US-04 | Must | `staff1` | `RESET` → `SUBMIT` ด่วน 6 ไฟล์ `_u1` … `_u6` → `COUNT(reviewer1)` | HTTP 422 · `submit-error` แสดง · `result-row` = 0 | `evidence/gif/TC-G3-2.gif` |

### 4.4 ลำดับการหยิบ G4 (Dispatcher · Outbox)

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง (เรียงตาม `data-seq`) | GIF |
|---|---|---|---|---|---|---|---|
| **TC-G4-1** | ปกติ 10 + ด่วน 5 + 5 (แบบ V9) | G4 · FR-04 · US-05 | Must | `staff1` | `RESET` → `PAUSE` → ปกติ 10 `n10000_v700_g10700_m0_n01.jpg` … `_n10` → ด่วน 5 `_u01` … `_u05` → ด่วน 5 `_u06` … `_u10` → `RESUME` → `WAIT_FINAL` → เรียงแถวตาม `data-seq` | seq 1–4 = `u01`–`u04` · 5 = `n01` · 6–9 = `u05`–`u08` · 10 = `n02` · 11–12 = `u09`–`u10` · 13–20 = `n03`–`n10` · ไม่มีด่วนติดกันเกิน 4 ขณะมีปกติรอ · ด่วนทั้ง 10 seq < seq ของ `n03` | `evidence/gif/TC-G4-1.gif` |
| **TC-G4-2** | ด่วนติดกัน 3 → ถัดไปด่วนได้ · ติดกัน 4 → ถัดไปต้องปกติ | G4 · FR-04 · US-05 | Must | `staff1` | `RESET` → `PAUSE` → ปกติ 3 `_n01` … `_n03` → ด่วน 5 `_u01` … `_u05` → `RESUME` → `WAIT_FINAL` | seq 1–4 = `u01`–`u04` (seq 4 เป็นด่วนหลังติดกัน 3) · seq 5 = `n01` (หลังติดกัน 4) · seq 6 = `u05` · seq 7–8 = `n02`–`n03` | `evidence/gif/TC-G4-2.gif` |
| **TC-G4-3** | ไม่มีปกติรอ → ด่วนติดกันได้ไม่จำกัด · FIFO · seq เริ่ม 1 | G4 · FR-04 · US-05 | Must | `staff1` | `RESET` → `PAUSE` → ด่วน 5 `_u01` … `_u05` → ด่วน 1 `_u06` → อ่านแถวขณะหยุด → `RESUME` → `WAIT_FINAL` | ขณะหยุด: 6 แถว `data-status` = `QUEUED` · `data-seq` ว่าง · `data-attempts` = `0` · หลังเปิด: seq 1–6 = `u01`–`u06` ตามลำดับรับ · `data-attempts` = `1` ทุกแถว | `evidence/gif/TC-G4-3.gif` |

### 4.5 ลองซ้ำ G5 และข้อผิดพลาด

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-G5-1** | ล้มเหลว 3 ครั้ง → `ERROR` ไม่มีครั้งที่ 4 | G5 · FR-06 · FR-14 · NFR-10 · US-07 | Must | `staff1` · จดเวลาเริ่ม t0 | `RESET` → `SUBMIT([n10000_v700_g10700_m0_poison.jpg])` → `WAIT_FINAL` → รอต่อ 5 วินาที → อ่าน `hw/app/logs/nginx_access.log` บรรทัดที่ `$msec` ≥ t0 | `data-status` = `ERROR` · `data-original-status` = `ERROR` · `data-attempts` = `3` · ช่องที่อ่านได้ทั้ง 7 ว่าง (`answer = null`) · ล็อกมีบรรทัด `POST /v1/chat/completions` สถานะ `500` = **3** พอดี (หลังรอ 5 วินาทียังเป็น 3) · ทุกบรรทัดลงท้าย `hw-21b-2ogiw8` | `evidence/gif/TC-G5-1.gif` |
| **TC-G5-2** | ชุดผสม: ล้มเหลว 2 แล้วสำเร็จ · poison · รายการอื่นครบ (แบบ V10) | G5 · FR-06 · US-07 | Must | `staff1` | `RESET` → `SUBMIT` 5 ไฟล์ `n10000_v700_g10700_m0_ok.jpg` · `n10000_v700_g10700_m0_fail2.jpg` · `n10000_v700_g10700_m0_poison.jpg` · `n10000_v700_g10702_m0_x1.jpg` · `n10000_v700_g10700_m1_x2.jpg` → `WAIT_FINAL` | `ok` → `OK` attempts `1` · `fail2` → `OK` attempts `3` · `poison` → `ERROR` attempts `3` · `x1` → `ALERT` attempts `1` · `x2` → `WARN` attempts `1` · ไม่มีแถวใด attempts > 3 | `evidence/gif/TC-G5-2.gif` |
| **TC-G5-3** | ระดับ unit: timeout 59/60/61 วินาที และ JSON เสีย | G5 · FR-06 · FR-05 · US-07 | Must | ไม่ต้องเปิดเว็บ · นาฬิกาจำลอง + stub HTTP | Playwright test runner เรียกฟังก์ชัน Dispatcher โดยตรง: ① stub ตอบ 200 ที่ 59 · 60 · 61 วินาที ② stub ตอบ 200 แต่ `content` = `{"invoice_no": "1"` ทั้ง 3 ครั้ง ③ stub ตอบ 200 แต่ไม่มี `logprobs` ทั้ง 3 ครั้ง | ① 59 และ 60 → สำเร็จ attempts `1` · 61 → นับล้มเหลว ลองครั้งที่ 2 ② `ERROR` · `answer = null` · attempts `3` ③ นับเป็นความพยายามล้มเหลวเหมือน JSON แปลงไม่ได้ (FR-05 ต้องใช้ `logprobs` คิด `conf_pct`) → `ERROR` · `answer = null` · attempts `3` | `evidence/gif/TC-G5-3.gif` (บันทึกหน้า Playwright HTML report ของข้อนี้) |

### 4.6 เพดานคิว G6 (429 + Retry-After) และ `/telemetry`

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-G6-1** | P + n = 199 และ 200 รับ · P นับทั้ง U1 และ U2 | G6 · FR-03 · FR-12 · US-06 | Must | `staff1` · `staff2` · `admin1` | `RESET` → `FILL200` (ชุดที่ 7 ของ `staff2` 19 ไฟล์: P 180 + n 19 = **199** · ชุดสุดท้าย 1 ไฟล์: P 199 + n 1 = **200**) → `LOGIN(admin1)` `/telemetry` | ทุกชุด HTTP 201 รวมชุด 199 และ 200 · `telemetry-pending` = `200` · `COUNT(reviewer1)` = 200 | `evidence/gif/TC-G6-1.gif` |
| **TC-G6-2** | P + n = 201 · 208 · 209 → 429 + Retry-After | G6 · FR-03 · US-06 | Must | `RESET` + `FILL200` (Dispatcher หยุดตลอด) | ① `staff1` `SUBMIT` ปกติ 1 `n10000_v700_g10700_m0_r201.jpg` (P + n = 201) ② ปกติ 8 `_s01` … `_s08` (208) ③ ปกติ 9 `_t01` … `_t09` (209) ④ `COUNT(reviewer1)` | ① HTTP 429 · `Retry-After: 60` · `submit-error` แสดง ② 429 · `Retry-After: 60` ③ 429 · `Retry-After: 120` ④ `result-row` ยัง 200 | `evidence/gif/TC-G6-2.gif` |
| **TC-G6-3** | ชุดด่วนไม่ถูกนับและไม่ถูกปฏิเสธที่ P = 200 | G6 · G3 · FR-12 · US-06 | Must | `RESET` + `FILL200` | ① `staff1` `SUBMIT` ด่วน 5 `_u01` … `_u05` ② `LOGIN(admin1)` `/telemetry` ③ `RESUME` → `WAIT_FINAL(120)` → `/telemetry` | ① HTTP 201 · 5 แถว `data-urgent` = `true` ② `telemetry-pending` = `200` (ไม่รวมด่วน) ③ ทั้ง 205 แถวได้สถานะสุดท้าย · `telemetry-pending` = `0` | `evidence/gif/TC-G6-3.gif` |

### 4.7 แก้ผล G8

เงื่อนไขก่อนร่วม: `RESET` → `staff1` ส่ง `n10000_v700_g10700_m1_o1.jpg` … `_o4.jpg` (ทั้งหมด `WARN`) → `WAIT_FINAL` · ขั้นแก้ = `LOGIN(reviewer1)` → `/results` → `ROW(f)` คลิก `override-open` → `override-status` = `OK` → กรอก `override-reason` → `override-submit`

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-G8-1** | เหตุผล 9 ตัวอักษรปฏิเสธ | G8 · FR-09 · US-15 | Must | ร่วม | แก้ `o1` ด้วยเหตุผล `" 123456789 "` (หลังตัดช่องว่าง 9) | `override-error` แสดง · HTTP 422 · `data-status` = `WARN` · `data-original-status` = `WARN` | `evidence/gif/TC-G8-1.gif` |
| **TC-G8-2** | เหตุผล 10 · 11 ตัวอักษร และนับเป็น code point | G8 · FR-09 · US-15 | Must | ร่วม | แก้ `o2` ด้วย `" 1234567890 "` (10) · `o3` ด้วย `" 12345678901 "` (11) · `o4` ด้วย `"ยืนยันแล้ว"` (10 code point แต่ 7 ช่องที่ตาเห็น) | ทั้ง 3 รายการรับ · `data-status` = `OK` · `data-original-status` = `WARN` · `override-error` ไม่แสดง | `evidence/gif/TC-G8-2.gif` |
| **TC-G8-3** | ผู้ไม่ใช่ผู้ตรวจทานแก้ผลไม่ได้ | G8 · G12 · FR-02 · FR-09 · US-15 | Must | ร่วม · จับคำขอแก้ผลจาก `reviewer1` ไว้ 1 ครั้ง (แก้ `o1` ด้วยเหตุผล 9 ตัวที่ถูกปฏิเสธ) | ① `LOGIN(staff1)` `/results` นับ `override-open` ② `REPLAY(staff1)` เปลี่ยนเหตุผลเป็น `"เหตุผลยาวพอแล้วนะ"` ③ `REPLAY(admin1)` แบบเดียวกัน ④ `reviewer1` อ่าน `ROW(o1)` | ① `override-open` = 0 ② 403 ③ 403 ④ `data-status` ยัง `WARN` | `evidence/gif/TC-G8-3.gif` |
| **TC-G8-4** | แก้ซ้ำ 2 ครั้ง สถานะเดิมยังอยู่ · ผลที่ระบบอ่านไม่ถูกเขียนทับ | G8 · FR-09 · NFR-10 · US-15 | Must | `RESET` → `staff1` ส่ง `n10000_v700_g10700_m1_o5.jpg` → `WAIT_FINAL` | ① จดข้อความทั้งแถว ② แก้ `WARN` → `OK` เหตุผล `"แก้ครั้งที่หนึ่ง ตรวจแล้ว"` ③ แก้ `OK` → `ALERT` เหตุผล `"แก้ครั้งที่สอง ตรวจซ้ำ"` ④ อ่านแถวอีกครั้ง | `data-status` = `ALERT` · `data-original-status` = `WARN` · เลขที่ว่าง · วันที่ = `MOCK` · ยอด `107.00` · `conf_pct` 90 · M 1 · D 0 · `data-request-id` เท่าก่อนแก้ · ⑤ `docker compose exec db psql` นับแถวในตาราง `overrides` ของรายการนี้ = **2** (ประวัติไม่ถูกลบ) และ `items.request_id` · `items.x_upstream` เท่ากับ `data-request-id` · `data-upstream` ของแถว (NFR-10) | `evidence/gif/TC-G8-4.gif` |

### 4.8 รายงานรายวัน G9 · G10 · CSV G11

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง (`report-row[data-unit="U1"]`) | GIF |
|---|---|---|---|---|---|---|---|
| **TC-G9-1** | `NA` → 100.0 → 50.0 · ไม่นับ `INVALID` `ERROR` · เปิดเป็นวันนี้ | G9 · G10 · FR-10 · US-16 | Must | `staff1` · `reviewer1` | `RESET` → ① `staff1` ส่ง `n0_v0_g0_m0_s1.jpg` + `n10000_v700_g10700_m0_poison.jpg` → `WAIT_FINAL` → `reviewer1` `/report` ② `staff1` ส่ง `n10000_v700_g10700_m0_s2.jpg` → `/report` ③ `staff1` ส่ง `n10000_v700_g10700_m1_s3.jpg` → `/report` | `report-date` = วันนี้ตาม Asia/Bangkok (`YYYY-MM-DD`) · `report-row` 2 แถว (`U1` `U2`) · ① `data-ok-rate` = `NA` · `data-alert` = `none` · `data-total` = 2 · `data-n-invalid` = 1 · `data-n-error` = 1 ② `100.0` · `none` · total 3 ③ `50.0` · `red` · total 4 · แถว `U2`: `NA` · `none` · total 0 | `evidence/gif/TC-G9-1.gif` |
| **TC-G9-2** | ระดับ unit: ปัดครึ่งขึ้นที่ 79.94 · 79.95 · 79.96 | G9 · FR-10 · US-16 | Must | ไม่ต้องเปิดเว็บ | เรียกฟังก์ชันคิด `ok_rate` ด้วย (OK, WARN, ALERT) = (7994, 2006, 0) · (7995, 2005, 0) · (7996, 2004, 0) · (0, 0, 0) | `"79.9"` · `"80.0"` · `"80.0"` · `"NA"` (79.95 ต้องได้ 80.0 — `7995/10000*100` แบบทศนิยมลอยตัวอาจปัดผิด จึงต้องคิดด้วยจำนวนเต็ม) | `evidence/gif/TC-G9-2.gif` (บันทึกหน้า Playwright HTML report ของข้อนี้) |
| **TC-G10-1** | 79.9 (ต่ำกว่าเกณฑ์ 0.1) → แดง | G10 · G9 · FR-10 · US-17 | Must | `staff1` · `reviewer1` | `RESET` → `staff1` ส่ง OK 107 (`n10000_v700_g10700_m0_k001.jpg` … `_k107`) + WARN 27 (`n10000_v700_g10700_m1_w01.jpg` … `_w27`) ชุดละ ≤ 30 (30 · 30 · 30 · 30 · 14) → `WAIT_FINAL(120)` → `reviewer1` `/report` | 107 ÷ 134 = 79.85 → `data-ok-rate` = `79.9` · `data-alert` = `red` · `data-total` = 134 · `data-n-ok` = 107 · `data-n-warn` = 27 | `evidence/gif/TC-G10-1.gif` |
| **TC-G10-2** | 80.0 → ไม่แดง · แก้ผลแล้วเปลี่ยนเป็น 60.0 แดง | G10 · G9 · G8 · FR-09 · FR-10 · US-17 | Must | `staff1` · `reviewer1` | `RESET` → `staff1` ส่ง `_k001` … `_k004` (OK) + `_w01` (WARN) → `WAIT_FINAL` → ① `/report` ② `reviewer1` แก้ `k001` `OK` → `WARN` เหตุผล `"ตรวจต้นฉบับแล้ว ยอดผิด"` ③ `/report` | ① `80.0` · `none` · total 5 ③ `60.0` · `red` · total 5 · `data-n-ok` = 3 · `data-n-warn` = 2 | `evidence/gif/TC-G10-2.gif` |
| **TC-G10-3** | 80.1 → ไม่แดง | G10 · G9 · FR-10 · US-17 | Must | `staff1` · `reviewer1` | `RESET` → `staff1` ส่ง OK 109 (`_k001` … `_k109`) + WARN 27 (`_w01` … `_w27`) ชุดละ ≤ 30 → `WAIT_FINAL(120)` → `/report` | 109 ÷ 136 = 80.15 → `80.1` · `none` · total 136 | `evidence/gif/TC-G10-3.gif` |
| **TC-G11-1** | CSV คอลัมน์ตามลำดับ และตัวเลขตรง `report-row` | G11 · FR-11 · US-18 | Must | `staff1` · `staff2` · `reviewer1` | `RESET` → `staff1` ส่ง `n10000_v700_g10700_m0_c1.jpg` · `n10000_v700_g10700_m1_c2.jpg` · `n0_v0_g0_m0_c3.jpg` → `staff2` ส่ง `n10000_v700_g10700_m0_c4.jpg` · `n10000_v700_g10700_m0_c5.jpg` · `n10000_v700_g10700_m0_poison_c6.jpg` → `WAIT_FINAL` → `reviewer1` `/report` → click `report-export-csv` (`waitForEvent('download')`) | บรรทัด 1 = `date,unit,total,ok,warn,alert,invalid,error,ok_rate` · มีบรรทัด `<วันนี้>,U1,3,1,1,0,1,0,50.0` และ `<วันนี้>,U2,3,2,0,0,0,1,100.0` · ทุกช่องเท่ากับ `data-total` `data-n-*` `data-ok-rate` ของ `report-row` แผนกเดียวกัน | `evidence/gif/TC-G11-1.gif` |

### 4.9 สิทธิ์ G12

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-G12-1** | ผู้ส่งงานเห็นเฉพาะแผนกตน · ผู้ตรวจทานเห็นทุกแผนก | G12 · FR-02 · FR-08 · US-01 · US-14 | Must | — | `RESET` → `staff1` ส่ง `n10000_v700_g10700_m0_a1.jpg` → `staff2` ส่ง `n10000_v700_g10700_m0_b2.jpg` → `WAIT_FINAL` → `COUNT(staff2)` · `COUNT(staff1)` · `COUNT(reviewer1)` | `staff2`: 1 แถว `b2` `data-unit` = `U2` ไม่มี `a1` · `staff1`: 1 แถว `a1` `U1` · `reviewer1`: 2 แถว (`U1` และ `U2`) · `override-open` 2 ปุ่ม | `evidence/gif/TC-G12-1.gif` |
| **TC-G12-2** | ผู้ส่งงานเปิด `/report` และ `/telemetry` ไม่ได้ | G12 · FR-02 · US-19 | Must | — | `LOGIN(staff1)` → `goto('/report')` · `goto('/telemetry')` → ทำซ้ำด้วย `staff2` | ทุกครั้ง URL สุดท้าย `/login` หรือ response 403 · ไม่มี `report-row` และ `telemetry-pending` | `evidence/gif/TC-G12-2.gif` |
| **TC-G12-3** | ผู้ดูแลระบบดู `/telemetry` อย่างเดียว · ผู้ตรวจทานส่งงานไม่ได้ | G12 · FR-02 · FR-12 · US-19 | Must | — | `RESET` → `LOGIN(admin1)` → ① `/telemetry` ② `goto` `/submit` `/results` `/report` ③ `API(admin1)` `POST /api/batches` 1 ไฟล์ `n10000_v700_g10700_m0_ad.jpg` ④ `API(reviewer1)` `POST /api/batches` ไฟล์เดียวกัน ⑤ `COUNT(reviewer1)` | ① 200 · `telemetry-pending` และ `upstream-row` 2 แถวแสดง ② `/login` หรือ 403 ทุกหน้า ③ 403 ④ 403 ⑤ `result-row` = 0 | `evidence/gif/TC-G12-3.gif` |

### 4.10 Load balance และ Failover โหมดจำลอง

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-LB-1** | 30 รายการกระจาย 2 upstream (แบบ V15) | FR-04 · FR-12 · NFR-10 · US-19 | Must | `staff1` · `admin1` · จดเวลา t0 | `RESET` → `SUBMIT` 30 ไฟล์ `n10000_v700_g10700_m0_lb01.jpg` … `_lb30` → `WAIT_FINAL(60)` → `LOGIN(admin1)` `/telemetry` → อ่าน `nginx_access.log` ตั้งแต่ t0 | `upstream-row` = 2 แถว · `data-count` > 0 ทั้งคู่ · ผลรวม `data-count` = 30 · `data-state` = `up` ทั้งคู่ · ล็อกมี `$upstream_addr` ต่างกัน 2 ค่า · ทุกบรรทัดลงท้าย `hw-21b-2ogiw8` | `evidence/gif/TC-LB-1.gif` |
| **TC-FO-1** | หยุด `mock-ai-1` แล้วส่ง 20 ไม่มี `ERROR` (แบบ V16) | NFR-06 · FR-12 · FR-06 · US-07 · US-19 | Must | `staff1` · `admin1` · test รัน `docker compose` ได้ | `RESET` → `docker compose stop mock-ai-1` → รอ 10 วินาที → `SUBMIT` 20 ไฟล์ `n10000_v700_g10700_m0_fo01.jpg` … `_fo20` → `WAIT_FINAL(60)` → `/telemetry` → teardown `docker compose start mock-ai-1` | 20 แถว `data-status` = `OK` (ไม่มี `ERROR`) · `upstream-row` ที่ `data-state` = `down` = 1 แถว และ `up` = 1 แถว | `evidence/gif/TC-FO-1.gif` |

### 4.11 หน้าผลขนาดใหญ่ · BUG_MODE · ไปป์ไลน์เทรน

| รหัส | ชื่อ | อ้างอิง | ความสำคัญ | เงื่อนไขก่อน | ขั้นตอน | ผลที่คาดหวัง | GIF |
|---|---|---|---|---|---|---|---|
| **TC-RES-1** | `/results` 300 แถวในหน้าเดียว ใหม่อยู่บน | FR-08 · US-14 | Should | `staff1` · `reviewer1` | `RESET` → `staff1` ส่ง 10 ชุด × 30 (`n10000_v700_g10700_m0_p001.jpg` … `_p300`, ชุด k = `p(30k−29)` … `p(30k)`) → `WAIT_FINAL(120)` → `reviewer1` `/results` | `result-row` = 300 · ไม่มีปุ่มหรือลิงก์เปลี่ยนหน้า · แถวแรกเป็นไฟล์ของชุดที่ 10 (`p271`–`p300`) · แถวสุดท้ายเป็นไฟล์ของชุดที่ 1 (`p001`–`p030`) | `evidence/gif/TC-RES-1.gif` |
| **TC-BUG-1** | `BUG_MODE=1` ทำให้ไม่ผ่าน ≥ 3 กติกา · `BUG_MODE=0` ผ่านครบ | FR-15 · US-09 · US-10 | Must | ยังไม่เปิดดู `BUGS-SECRET.md` (ระยะ D5) | ① ตั้ง `BUG_MODE=1` ใน `.env` → `docker compose up -d web` → รอ health 200 ② รันคำสั่ง `BUG-GREP` (ใต้ตาราง) เก็บผลที่ `test/evidence/bughunt/` ③ ตั้ง `BUG_MODE=0` → รันชุดเดียวกัน | ② ข้อที่ไม่ผ่านครอบคลุม ≥ **3** กติกาต่างกันในกลุ่ม R1–R4 · G3–G6 ③ ไม่ผ่าน = **0** ข้อ | `evidence/gif/TC-BUG-1.gif` (บันทึกหน้า HTML report ของรอบ ② และ ③) |
| **TC-ML-1** | ไฟล์ผลของไปป์ไลน์เทรนสอดคล้องกติกา | FR-16 · NFR-01 · NFR-02 · NFR-03 · NFR-04 · NFR-05 · NFR-09 · US-21 · US-22 | Should | ระยะ M/C จบแล้ว · ไม่ต้องเปิดเว็บ | Playwright test runner อ่านไฟล์: `results/train/split.json` · `results/train/model-card.json` · `results/train/train-config.json` · `results/serving/summary.json` | `split.json`: `train` 425 รายการ · `val` 50 รายการ · ไม่มี `sha256` ซ้ำระหว่างสองชุด · `model-card.json` `train_seconds` ≤ 3600 · `train-config.json` มี `image_size` · `summary.json` มี key `c1` `c2` `c3` `failover` · `model-card.json`: `acc_all` ของโมเดลที่เทรนบน validation ≥ **80.0** และ − ของ Baseline ≥ **5.0** (ค่าบนชุดลับคิดโดย `hw_checker`) · ทุกขั้นใน `c1` `c2` `c3` ที่ `pass: true` มี p95 `ttft_ms` ≤ **3,000** · p5 `speed_tps` ≥ **15.0** · error rate < **1%** · `failover` error ช่วง [40, 90) = **0** | `evidence/gif/TC-ML-1.gif` (บันทึกหน้า HTML report ของข้อนี้) |
| **TC-SEC-1** | NGINX ตรวจ API key · เปิดออกเฉพาะ 8080 · ไม่มีความลับใน repo | NFR-08 · FR-14 | Must | ระบบเปิดอยู่ · รันจากโฟลเดอร์ `hw/app` | ① `request.post('http://127.0.0.1:8080/v1/chat/completions')` ไม่มี header `Authorization` ② ส่งด้วย `Authorization: Bearer wrong` ③ `docker compose ps --format json` อ่านพอร์ตที่ publish ④ `git ls-files` ของ repo และค้นทุกไฟล์ที่ track ด้วยรูปแบบ `sk-` · `ghp_` · `github_pat_` · `hf_` · `AKIA` ⑤ อ่าน `.gitignore` และ `hw/results/quality/` | ① ② HTTP **401** ③ service ที่ publish พอร์ตมีแค่ `nginx` (`8080`) และ `web` (`127.0.0.1:3430` สำหรับทดสอบในเครื่อง) · `db` `mock-ai-0` `mock-ai-1` ไม่ publish ④ ไม่มีไฟล์ `.env` ถูก track · พบรูปแบบคีย์ **0** ครั้ง ⑤ `.gitignore` มี `.env` และโฟลเดอร์ input ของ `hidden_eval` · `hw/results/quality/` มีเฉพาะ `manifest.csv` | `evidence/gif/TC-SEC-1.gif` |

คำสั่ง `BUG-GREP` ของ TC-BUG-1 (เขียนนอกตารางเพื่อไม่ต้อง escape `|` ของ Markdown): `npx playwright test --grep "TC-(R[1-4]|PRI|G[3-6])-"` · ก่อนสรุปผลให้นับว่ารัน Test Case กี่ข้อและรหัสอะไรในทั้งสองโหมด ต้องได้รายการเดียวกัน

---

## 5. ตาราง Traceability

### 5.1 FR → Test Case

| FR | เรื่อง | Test Case |
|---|---|---|
| FR-01 | การยืนยันตัวตน | TC-AUTH-1 · TC-AUTH-2 |
| FR-02 | สิทธิ์ (RBAC) | TC-AUTH-2 · TC-G8-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 |
| FR-03 | การส่งชุดภาพ (atomic) | TC-G1-1 · TC-G1-2 · TC-G1-3 · TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G3-1 · TC-G3-2 · TC-G6-1 · TC-G6-2 |
| FR-04 | Outbox และ Dispatcher | TC-READ-1 · TC-G4-1 · TC-G4-2 · TC-G4-3 · TC-LB-1 |
| FR-05 | เรียกโมเดลและแปลงคำตอบ | TC-READ-1 · TC-G5-3 |
| FR-06 | ลองซ้ำและข้อผิดพลาด | TC-G5-1 · TC-G5-2 · TC-G5-3 · TC-FO-1 |
| FR-07 | คำนวณสถานะ | TC-R1-1 … TC-R4-3 · TC-PRI-1 · TC-PRI-2 · TC-MOCK-1 |
| FR-08 | หน้าผล `/results` | TC-READ-1 · TC-G12-1 · TC-RES-1 |
| FR-09 | แก้ผล | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 · TC-G10-2 |
| FR-10 | รายงานรายวัน | TC-G9-1 · TC-G9-2 · TC-G10-1 · TC-G10-2 · TC-G10-3 |
| FR-11 | ส่งออก CSV | TC-G11-1 |
| FR-12 | หน้า `/telemetry` | TC-G6-1 · TC-G6-3 · TC-G12-3 · TC-LB-1 · TC-FO-1 |
| FR-13 | `build-stamp` | TC-AUTH-1 |
| FR-14 | โหมดจำลองและ Test API | TC-SYS-1 · TC-MOCK-1 · TC-MOCK-2 · TC-G5-1 · TC-SEC-1 |
| FR-15 | `BUG_MODE=1` | TC-BUG-1 |
| FR-16 | ไปป์ไลน์เทรน วัดผล และ Serving | TC-ML-1 |

### 5.2 BR → Test Case (ค่าขอบที่ทดสอบ)

| BR | ค่าขอบที่ทดสอบ | Test Case |
|---|---|---|
| G1 | 30 รับ · 31 ปฏิเสธ · 0 ปฏิเสธ | TC-G1-1 · TC-G1-2 · TC-G1-3 |
| G2 | 5,242,879 รับ · 5,242,880 รับ · 5,242,881 ปฏิเสธ · magic bytes | TC-G2-1 · TC-G2-2 · TC-G2-3 |
| G3 | 4 รับ · 5 รับ · 6 ปฏิเสธ · `data-urgent` | TC-G3-1 · TC-G3-2 · TC-G6-3 |
| G4 | ติดกัน 3 → ด่วนได้ · ติดกัน 4 → ปกติ · ไม่มีปกติรอ → ไม่จำกัด | TC-G4-1 · TC-G4-2 · TC-G4-3 |
| G5 | ล้มเหลว 2 แล้วสำเร็จ · ล้มเหลว 3 → `ERROR` · ไม่มีครั้งที่ 4 · timeout 59/60/61 | TC-G5-1 · TC-G5-2 · TC-G5-3 |
| G6 | P + n 199 · 200 รับ · 201 → 429 `Retry-After: 60` · 208 → 60 · 209 → 120 · ด่วนไม่นับ | TC-G6-1 · TC-G6-2 · TC-G6-3 |
| G7 | R2 + R3 → `ALERT` · R4 + R3 → `INVALID` | TC-PRI-1 · TC-PRI-2 |
| G8 | 9 ปฏิเสธ · 10 · 11 รับ · code point · สิทธิ์ · สถานะเดิม | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 · TC-G10-2 |
| G9 | `NA` · 79.94 / 79.95 / 79.96 · ไม่นับ `INVALID` `ERROR` · หลังแก้ผล | TC-G9-1 · TC-G9-2 · TC-G10-2 |
| G10 | 79.9 แดง · 80.0 ไม่แดง · 80.1 ไม่แดง · `NA` ไม่แดง | TC-G10-1 · TC-G10-2 · TC-G10-3 · TC-G9-1 |
| G11 | ลำดับหัวคอลัมน์ · ตัวเลขตรง `report-row` | TC-G11-1 |
| G12 | 4 บัญชี × หน้า/API ที่ห้าม | TC-AUTH-1 · TC-G8-3 · TC-G12-1 · TC-G12-2 · TC-G12-3 |
| R1 | D 0 · 1 · 2 · 2 ด้านขาด | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-MOCK-2 |
| R2 | 999,999 · 1,000,000 · 1,000,001 | TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-PRI-1 |
| R3 | M 0 · 1 · 2 | TC-R3-1 · TC-R3-2 · TC-R3-3 · TC-PRI-1 · TC-PRI-2 |
| R4 | `null` · 1 · 2 | TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-2 |

**ตรวจครบ:** FR covered 16/16 · BR covered 16/16 · Test Case ขั้นต่ำของไฟล์โจทย์ 16/16 · Test Case ทั้งหมด 57 ข้อ (Must 54 · Should 3)

### 5.3 หมวด V ของผู้สอน → Test Case

| V | Test Case | V | Test Case |
|---|---|---|---|
| V1 | TC-SYS-1 · TC-AUTH-1 · TC-AUTH-2 · TC-R1-1 | V10 | TC-G5-2 · TC-G5-1 |
| V2 | TC-R1-1 · TC-R1-2 · TC-R1-3 (+ TC-R1-4) | V11 | TC-G6-1 · TC-G6-2 · TC-G6-3 |
| V3 | TC-R2-1 · TC-R2-2 · TC-R2-3 | V12 | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 |
| V4 | TC-R3-1 · TC-R3-2 · TC-R3-3 | V13 | TC-G9-1 · TC-G10-1 · TC-G10-2 · TC-G10-3 · TC-G11-1 |
| V5 | TC-R4-1 · TC-R4-2 · TC-R4-3 | V14 | TC-G12-1 · TC-G12-2 · TC-G12-3 |
| V6 | TC-PRI-1 · TC-PRI-2 | V15 | TC-LB-1 |
| V7 | TC-G1-1 · TC-G1-2 · TC-G2-1 · TC-G2-2 | V16 | TC-FO-1 |
| V8 | TC-G3-1 · TC-G3-2 | V17 | TC-BUG-1 |
| V9 | TC-G4-1 | | |

---

## 6. Exit Criteria

ปิดระยะ D4 ได้เมื่อครบทุกข้อ (วัดจากผลรันจริงใน `TEST-REPORT.md` ที่ `BUG_MODE=0`)

| # | เงื่อนไข | ค่าที่ต้องได้ |
|---|---|---|
| E1 | Test Case ความสำคัญ Must ที่ไม่ผ่าน | **0** ข้อ จาก 54 |
| E2 | อัตราผ่านทั้งหมด | ≥ **95%** (≥ 55 จาก 57 ข้อ) · ข้อที่ไม่ผ่านทุกข้อจัดเป็น เว็บผิด / แผนผิด / สคริปต์ผิด |
| E3 | Test Case ขั้นต่ำของไฟล์โจทย์ (★) | ผ่าน **16/16** |
| E4 | GIF | **57/57** ข้อมีไฟล์ `evidence/gif/TC-<id>.gif` · แต่ละไฟล์ ≤ **3 MB** · ยาว ≤ **20 วินาที** · กว้าง 960 px · รวม ≤ **90 MB** |
| E5 | ความนิ่งของชุดทดสอบ | รันเต็มชุด **2** รอบติดกัน ผลรายข้อตรงกัน · flaky = **0** |
| E6 | Traceability | FR **16/16** · BR **16/16** มี Test Case ที่ผ่าน ≥ 1 ข้อ |
