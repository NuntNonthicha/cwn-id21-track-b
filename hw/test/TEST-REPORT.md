# Test Report · โจทย์ 3 · InvoiceFlow (D4)

> **โปรเจกต์:** InvoiceFlow — อ่านใบแจ้งหนี้และตรวจยอด (แทร็ก B)  
> **อ้างอิง:** [TEST-PLAN.md](TEST-PLAN.md) (ฉบับหลังตรวจไขว้ D3 · 57 ข้อ) · โค้ดทดสอบ [`test/e2e/`](e2e/README.md) · GIF ที่ `evidence/gif/`  
> **ค่าประจำข้อ:** เลขผู้สอบ `21` · ป้ายเครื่อง `hw-21b-2ogiw8`

---

## 1. การรัน

| รายการ | ค่า |
|---|---|
| วันที่รัน | 2026-12-16 · **รอบแรก** (ก่อนแก้เว็บ) รอบ 1 06:40:19–06:46:45 UTC · รอบ 2 06:46:45–06:53:16 UTC · **รอบหลังแก้เว็บ** `final1` · `final2` รันติดกัน 2 รอบกับ `git clone` ใหม่ของ repo ที่ commit `2e677cc` (`docker compose up -d --build` จาก clone · `/api/health` = 200 ใน 134 วินาที) |
| สภาพแวดล้อม | Docker compose project `app` (service `web` `db` `nginx` `mock-ai-0` `mock-ai-1`) ในคอนเทนเนอร์ทดสอบ · web `http://127.0.0.1:3430` · NGINX `http://127.0.0.1:8080` |
| ค่า `.env` | `AI_MODE=mock` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `BUG_MODE=0` · `MOCK_DELAY_MS=200` · `STUDENT_TAG=hw-21b-2ogiw8` |
| เครื่องมือ | Node v22.23.5 · `@playwright/test` 1.66.0 · Chromium headless shell · ffmpeg 6.1.1 · Docker Compose v5.8.0 · `workers: 1` เรียงทีละข้อ · ทุกข้อเริ่มด้วย `RESET` |
| TC-SEC-1 ④ ⑤ | รอบแรกตรวจกับ clone ที่ `f92f9d9` · รอบหลังแก้ตรวจกับ clone ที่ `2e677cc` |

ผลดิบของ Playwright (JSON reporter ทุกข้อ ทุกขั้น) ของรอบใช้ตัดสิน: [`evidence/playwright/final1.json`](evidence/playwright/final1.json) · [`final2.json`](evidence/playwright/final2.json) (expected 55 · unexpected 0 · skipped 2 · flaky 0 ทั้งสองรอบ)

คำสั่งที่ใช้ (จากโฟลเดอร์ `hw/test/e2e`):

```bash
APP_DIR=<hw/app> REPO_DIR=<repo track-b> HW_DIR=<hw> E2E_OUT=run1 npx playwright test
APP_DIR=<hw/app> REPO_DIR=<repo track-b> HW_DIR=<hw> E2E_OUT=run2 npx playwright test
APP_DIR=<clone>/hw/app REPO_DIR=<clone> E2E_OUT=final1 npx playwright test   # หลังแก้เว็บ
APP_DIR=<clone>/hw/app REPO_DIR=<clone> E2E_OUT=final2 npx playwright test
node gif.mjs final2 ../../evidence/gif
```

GIF ทำจากวิดีโอของรอบ `final2` (หลังแก้เว็บ) · เพดานต่อไฟล์ตั้งไว้ 3,000,000 ไบต์ (อ่าน 3 MB แบบฐาน 10 ซึ่งเข้มกว่า) · ข้อระดับ unit (TC-G5-3 · TC-G9-2) และข้อที่อ่านไฟล์อย่างเดียว (TC-BUG-1 · TC-ML-1 · GIF ของ TC-ML-1 มาจากรอบ `runm2` ของระยะ M/C) บันทึกหน้า Playwright HTML report ของข้อนั้น

## 2. ผลรายข้อ

| รหัส | ★ | ความสำคัญ | หลังแก้ `final1` | หลังแก้ `final2` | เวลา (วินาที · รอบแรก) | GIF | หมายเหตุ |
|---|---|---|---|---|---:|---|---|
| TC-SYS-1 |  | Must | ผ่าน | ผ่าน | 1.5 | `evidence/gif/TC-SYS-1.gif` |  |
| TC-AUTH-1 |  | Must | ผ่าน | ผ่าน | 5.2 | `evidence/gif/TC-AUTH-1.gif` | ผ่าน · รอบแรกไม่ผ่าน (เว็บผิด) แก้ใน `2e677cc` ดู §4 |
| TC-AUTH-2 |  | Must | ผ่าน | ผ่าน | 1.6 | `evidence/gif/TC-AUTH-2.gif` |  |
| TC-R1-1 | ★ | Must | ผ่าน | ผ่าน | 4.8 | `evidence/gif/TC-R1-1.gif` |  |
| TC-R1-2 | ★ | Must | ผ่าน | ผ่าน | 4.2 | `evidence/gif/TC-R1-2.gif` |  |
| TC-R1-3 | ★ | Must | ผ่าน | ผ่าน | 5.3 | `evidence/gif/TC-R1-3.gif` |  |
| TC-R1-4 | ★ | Must | ผ่าน | ผ่าน | 4.6 | `evidence/gif/TC-R1-4.gif` |  |
| TC-R2-1 | ★ | Must | ผ่าน | ผ่าน | 4.4 | `evidence/gif/TC-R2-1.gif` |  |
| TC-R2-2 | ★ | Must | ผ่าน | ผ่าน | 4.3 | `evidence/gif/TC-R2-2.gif` |  |
| TC-R2-3 | ★ | Must | ผ่าน | ผ่าน | 4.7 | `evidence/gif/TC-R2-3.gif` |  |
| TC-R3-1 | ★ | Must | ผ่าน | ผ่าน | 3.7 | `evidence/gif/TC-R3-1.gif` |  |
| TC-R3-2 | ★ | Must | ผ่าน | ผ่าน | 3.7 | `evidence/gif/TC-R3-2.gif` |  |
| TC-R3-3 | ★ | Must | ผ่าน | ผ่าน | 3.2 | `evidence/gif/TC-R3-3.gif` |  |
| TC-R4-1 | ★ | Must | ผ่าน | ผ่าน | 3.5 | `evidence/gif/TC-R4-1.gif` |  |
| TC-R4-2 | ★ | Must | ผ่าน | ผ่าน | 3.4 | `evidence/gif/TC-R4-2.gif` |  |
| TC-R4-3 | ★ | Must | ผ่าน | ผ่าน | 3.4 | `evidence/gif/TC-R4-3.gif` |  |
| TC-PRI-1 | ★ | Must | ผ่าน | ผ่าน | 3.6 | `evidence/gif/TC-PRI-1.gif` |  |
| TC-PRI-2 | ★ | Must | ผ่าน | ผ่าน | 3.5 | `evidence/gif/TC-PRI-2.gif` |  |
| TC-MOCK-1 | ★ | Must | ผ่าน | ผ่าน | 3.3 | `evidence/gif/TC-MOCK-1.gif` |  |
| TC-MOCK-2 |  | Should | ผ่าน | ผ่าน | 3.4 | `evidence/gif/TC-MOCK-2.gif` |  |
| TC-READ-1 |  | Must | ผ่าน | ผ่าน | 3.8 | `evidence/gif/TC-READ-1.gif` |  |
| TC-G1-1 |  | Must | ผ่าน | ผ่าน | 5.3 | `evidence/gif/TC-G1-1.gif` | 30 รายการได้สถานะสุดท้ายใน 2.9 วินาที (รอบ 1) |
| TC-G1-2 |  | Must | ผ่าน | ผ่าน | 3.4 | `evidence/gif/TC-G1-2.gif` |  |
| TC-G1-3 |  | Must | ผ่าน | ผ่าน | 2.6 | `evidence/gif/TC-G1-3.gif` |  |
| TC-G2-1 |  | Must | ผ่าน | ผ่าน | 4.6 | `evidence/gif/TC-G2-1.gif` |  |
| TC-G2-2 |  | Must | ผ่าน | ผ่าน | 2.3 | `evidence/gif/TC-G2-2.gif` |  |
| TC-G2-3 |  | Must | ผ่าน | ผ่าน | 2.3 | `evidence/gif/TC-G2-3.gif` |  |
| TC-G3-1 |  | Must | ผ่าน | ผ่าน | 2.4 | `evidence/gif/TC-G3-1.gif` |  |
| TC-G3-2 |  | Must | ผ่าน | ผ่าน | 2.7 | `evidence/gif/TC-G3-2.gif` |  |
| TC-G4-1 |  | Must | ผ่าน | ผ่าน | 5.3 | `evidence/gif/TC-G4-1.gif` |  |
| TC-G4-2 |  | Must | ผ่าน | ผ่าน | 3.2 | `evidence/gif/TC-G4-2.gif` |  |
| TC-G4-3 |  | Must | ผ่าน | ผ่าน | 5.1 | `evidence/gif/TC-G4-3.gif` |  |
| TC-G5-1 |  | Must | ผ่าน | ผ่าน | 9.7 | `evidence/gif/TC-G5-1.gif` | ล็อก NGINX: `POST /v1/chat/completions` 500 = 3 บรรทัด |
| TC-G5-2 |  | Must | ผ่าน | ผ่าน | 4.0 | `evidence/gif/TC-G5-2.gif` |  |
| TC-G5-3 |  | Must | ผ่าน | ผ่าน | 3.5 | `evidence/gif/TC-G5-3.gif` | ผ่าน · รอบแรกไม่ผ่าน (เว็บผิด) แก้ใน `2e677cc` ดู §4 |
| TC-G6-1 |  | Must | ผ่าน | ผ่าน | 12.1 | `evidence/gif/TC-G6-1.gif` |  |
| TC-G6-2 |  | Must | ผ่าน | ผ่าน | 12.4 | `evidence/gif/TC-G6-2.gif` |  |
| TC-G6-3 |  | Must | ผ่าน | ผ่าน | 25.9 | `evidence/gif/TC-G6-3.gif` |  |
| TC-G8-1 |  | Must | ผ่าน | ผ่าน | 4.5 | `evidence/gif/TC-G8-1.gif` |  |
| TC-G8-2 |  | Must | ผ่าน | ผ่าน | 4.8 | `evidence/gif/TC-G8-2.gif` |  |
| TC-G8-3 |  | Must | ผ่าน | ผ่าน | 5.1 | `evidence/gif/TC-G8-3.gif` |  |
| TC-G8-4 |  | Must | ผ่าน | ผ่าน | 4.6 | `evidence/gif/TC-G8-4.gif` | ⑤ psql: `overrides` = 2 แถว · `request_id` `x_upstream` ตรงแถว |
| TC-G9-1 |  | Must | ผ่าน | ผ่าน | 9.5 | `evidence/gif/TC-G9-1.gif` |  |
| TC-G9-2 |  | Must | ผ่าน | ผ่าน | 0.6 | `evidence/gif/TC-G9-2.gif` | unit · `okRateText` → `79.9` `80.0` `80.0` `NA` · บันทึกหน้า HTML report |
| TC-G10-1 |  | Must | ผ่าน | ผ่าน | 12.6 | `evidence/gif/TC-G10-1.gif` |  |
| TC-G10-2 |  | Must | ผ่าน | ผ่าน | 3.8 | `evidence/gif/TC-G10-2.gif` |  |
| TC-G10-3 |  | Must | ผ่าน | ผ่าน | 15.6 | `evidence/gif/TC-G10-3.gif` |  |
| TC-G11-1 |  | Must | ผ่าน | ผ่าน | 6.7 | `evidence/gif/TC-G11-1.gif` | CSV `…,U1,3,1,1,0,1,0,50.0` · `…,U2,3,2,0,0,0,1,100.0` |
| TC-G12-1 |  | Must | ผ่าน | ผ่าน | 7.6 | `evidence/gif/TC-G12-1.gif` |  |
| TC-G12-2 |  | Must | ผ่าน | ผ่าน | 3.3 | `evidence/gif/TC-G12-2.gif` |  |
| TC-G12-3 |  | Must | ผ่าน | ผ่าน | 3.0 | `evidence/gif/TC-G12-3.gif` |  |
| TC-LB-1 |  | Must | ผ่าน | ผ่าน | 6.9 | `evidence/gif/TC-LB-1.gif` | 15 + 15 · `$upstream_addr` 2 ค่า |
| TC-FO-1 |  | Must | ผ่าน | ผ่าน | 45.0 | `evidence/gif/TC-FO-1.gif` | ผ่าน · รอบแรกไม่ผ่าน (เว็บผิด) แก้ใน `2e677cc` ดู §4 |
| TC-RES-1 |  | Should | ผ่าน | ผ่าน | 53.0 | `evidence/gif/TC-RES-1.gif` | ใช้ขั้นตอนที่แก้แล้ว (รอแต่ละชุดเสร็จก่อนส่งชุดถัดไป) · ดู P1 |
| TC-BUG-1 |  | Must | ผ่าน (D5) | ผ่าน (D5) | 270.0 | `evidence/gif/TC-BUG-1.gif` | รันในระยะ D5 · `BUG_MODE=1` ไม่ผ่าน 5 ข้อ ครอบ 3 กติกา (R1 · R2 · G6) · `BUG_MODE=0` ไม่ผ่าน 0 · ดู `BUG-HUNT.md` · GIF = ตารางผลรอบ ② ③ |
| TC-ML-1 |  | Should | ผ่าน (M/C) | ผ่าน (M/C) | 1.4 | `evidence/gif/TC-ML-1.gif` | รันในระยะ M/C กับไฟล์ผลจริงจากเครื่องเช่า 66829833 (รอบ `runm` · `runm2`) · ปรับชื่อ field ตาม schema จริง (P4) · ดู §8 · GIF = หน้า HTML report |
| TC-SEC-1 |  | Must | ผ่าน | ผ่าน | 4.1 | `evidence/gif/TC-SEC-1.gif` | 401 · 401 · publish เฉพาะ nginx 8080 และ web 127.0.0.1:3430 · 140 ไฟล์ที่ track พบคีย์ 0 (ใช้รูปแบบที่แก้ ดู P2) |

## 3. สรุปจำนวน

| | รอบแรก (ก่อนแก้เว็บ) | หลังแก้เว็บ (`final1` = `final2`) |
|---|---:|---:|
| Test Case ทั้งหมด | 57 | 57 |
| ผ่าน | 52 | **55** (+ TC-BUG-1 ผ่านในระยะ D5 + TC-ML-1 ผ่านในระยะ M/C = **57**) |
| ไม่ผ่าน | 3 (TC-AUTH-1 · TC-G5-3 · TC-FO-1 — เว็บผิด) | **0** |
| ยังไม่รัน | 2 | **0** (TC-BUG-1 รันในระยะ D5 · TC-ML-1 รันในระยะ M/C) |
| ★ ผ่าน | 16/16 | **16/16** |
| Must ไม่ผ่าน | 3 จาก 54 | **0** จาก 54 |
| flaky (2 รอบติดกันผลต่างกัน) | 0 | **0** |

## 4. ข้อที่ไม่ผ่านในรอบแรก การจัดประเภท และการแก้

### F1 · TC-AUTH-1 — เว็บผิด

- **คาดหวัง** (FR-13 · DESIGN §4 ส่วนที่ 4): `build-stamp` มี commit สั้นตรง `/\b[0-9a-f]{7,12}\b/`
- **ได้จริง** ทั้ง 5 หน้า (`/login` `/submit` `/results` `/report` `/telemetry`) ทั้ง 2 รอบ: `hw-21b-2ogiw8 · mock · unknown · 2026-12-16T06:…Z` — ป้าย · โหมด · เวลา UTC ถูก (ต่างนาฬิกาเครื่องทดสอบ < 300 วินาที) แต่ commit เป็น `unknown`
- **แก้แล้ว (`2e677cc`):** `layout.tsx` อ่าน commit จาก `GIT_COMMIT` ถ้าตั้งไว้ ไม่งั้นอ่าน `.git` ของ repo ที่ compose mount อ่านอย่างเดียวที่ `/repo-git` · clone ใหม่แสดง `hw-21b-2ogiw8 · mock · 2e677cc · <UTC>` โดยไม่ต้องตั้งค่าเพิ่ม
- **สาเหตุที่ชี้ได้:** `app/layout.tsx` ใช้ `process.env.GIT_COMMIT ?? 'unknown'` และไม่มีไฟล์ใดใน `docker-compose.yml` · `web/Dockerfile` · `next.config.ts` ส่งค่า `GIT_COMMIT` (ค้นแล้วไม่พบ) จึงเป็น `unknown` เสมอเมื่อเปิดตามขั้นตอนมาตรฐาน

### F2 · TC-G5-3 — เว็บผิด (ค่าขอบระดับมิลลิวินาที)

- **คาดหวัง** (G5 · FR-06 "เกิน 60 วินาที = ล้มเหลว"): ตอบ 200 ที่ 59 และ 60 วินาที → สำเร็จ attempts `1` · 61 → ล้มเหลว ลองครั้งที่ 2
- **ได้จริง** (นาฬิกาจำลอง + stub `fetchImpl` เรียก `callAi` → `interpretCompletion` → `statusAfterFailure` จริง): `59s=OK/1` · **`60s=OK/2`** · `61s=OK/2` · ② JSON เสีย ×3 = `ERROR/3` `answer = null` · ③ ไม่มี `logprobs` ×3 = `ERROR/3` `answer = null` — ผ่านทุกจุดยกเว้น 60 วินาที
- **แก้แล้ว (`2e677cc`):** ตั้ง timer ที่ `timeoutMs + 1` จึงนับล้มเหลวเฉพาะเมื่อเกิน 60 วินาที · หลังแก้ `59s=OK/1` · `60s=OK/1` · `61s=OK/2` · **พิสูจน์ว่าเทสต์จับได้:** รัน TC-G5-3 กับโค้ดก่อนแก้ ได้ `60s=OK/2` ไม่ผ่าน · ระหว่างแก้พบว่านาฬิกาจำลองของเทสต์จับเฉพาะ timer ที่ `=== 60_000` (สคริปต์ผิด) จึงแก้เป็น `>= 60_000`
- **สาเหตุที่ชี้ได้:** `dispatcher/ai-client.ts` บรรทัด 104 `setTimeout(() => ctrl.abort(), cfg.timeoutMs)` ยกเลิกเมื่อครบ **60,000 ms พอดี** (≥ 60 วินาที) ไม่ใช่เมื่อ "เกิน" 60 วินาที
- **ข้อควรรู้:** นาฬิกาจำลองให้เหตุการณ์ที่ถึงเวลาพร้อมกันทำงานตามลำดับที่ตั้งไว้ (ตัวจับเวลา abort ตั้งก่อนเรียก fetch จึงทำงานก่อน — ตรงกับ event loop ของ Node ที่ทำเฟส timers ก่อนเฟส poll) ผลนี้จึงเป็นผลของแบบจำลอง ไม่ได้วัดจากเครือข่ายจริง · ผลกระทบจริงเล็กมาก (ต่าง 1 ms) แต่ไม่ตรงคำว่า "เกิน" ใน REQUIREMENTS

### F3 · TC-FO-1 — เว็บผิด

- **คาดหวัง** (NFR-06 · DESIGN §3.4 "1 แถวต่อ upstream ที่ตั้งค่าไว้ (2 แถว)"): 20 แถว `OK` · `upstream-row` ที่ `down` = 1 และ `up` = 1
- **ได้จริง:** 20/20 `OK` ไม่มี `ERROR` ทั้ง 2 รอบ (ผ่านเงื่อนไขหลักของ V16) แต่ `/telemetry` แสดง
  - รอบ 1: `172.19.0.2:8000` up 20 · `mock-ai-0:8080` down 0 · `mock-ai-1:8080` down 0 (3 แถว · down 2)
  - รอบ 2: `172.19.0.2:8000` up 20 · `172.19.0.4:8000` down 0 · `mock-ai-0:8080` down 0 · `mock-ai-1:8080` down 0 (4 แถว · down 3)
- **แก้แล้ว (`2e677cc`):** แถว telemetry ใช้ key `IP:port` แบบเดียวกับ `X-Upstream` (แปลงชื่อ `mock-ai-0:8000` · `mock-ai-1:8000` เป็น IP ตอนเปิดเว็บและตอน reset) และลบแถวค้าง · `seed.sql` ไม่สร้างแถวชื่อผิดอีก · NGINX เพิ่ม `proxy_connect_timeout 3s` · หลังแก้ทั้ง 2 รอบ: 20/20 `OK` · `upstream-row` 2 แถว (`down` 1 · `up` 1)
- **สาเหตุที่ชี้ได้:** `POST /api/test/reset` seed แถว upstream จาก `TELEMETRY_UPSTREAMS` ค่าตั้งต้น `mock-ai-0:8080,mock-ai-1:8080` แต่ `X-Upstream` จริงเป็น `IP:8000` · ตอนทุก upstream มีคำตอบ (TC-LB-1) แถว seed ไม่แสดง แต่เมื่อ upstream หนึ่งหยุด แถว seed ที่ไม่มีคำตอบโผล่เป็น `down`
- **เพิ่มเติม (รอบ 1):** 3 รายการ (`fo02` `fo05` `fo07`) ใช้ครั้งที่ 2 และชุดได้สถานะสุดท้ายครบเกิน 60 วินาที (ข้อนี้ใช้เวลา 86.9 วินาที) · ในรอบทดลองก่อนหน้า ล็อก NGINX มีคำขอไป `172.19.0.4:8000` (คอนเทนเนอร์ที่หยุด) ค้าง 59.99 วินาทีแล้วจบด้วย `499` — `nginx.conf` ไม่ตั้ง `proxy_connect_timeout` (ค่าตั้งต้น 60 วินาที) การเชื่อมต่อไปที่อยู่ที่ไม่มีเครื่องตอบจึงค้างจนเว็บตัดเองที่ 60 วินาที และเสียความพยายาม 1 ครั้ง · รอบ 2 ไม่เกิดอาการนี้ (ขึ้นกับจังหวะ `max_fails=1 fail_timeout=10s`) แต่ผลรายข้อของทั้งสองรอบยังเป็น "ไม่ผ่าน" เหมือนกัน

### ข้อที่ไม่ผ่านในรอบทดลอง (แก้ก่อนรอบจริงแล้ว)

| ข้อ | อาการ | ประเภท | การแก้ |
|---|---|---|---|
| TC-RES-1 | ชุดที่ 9 ได้ HTTP 429 (ถูกต้องตาม G6: ส่ง 10 ชุดติดกันเร็วกว่าที่ Dispatcher เคลียร์ คิวปกติจึงเกิน 200) | **แผนผิด** | ทดสอบยังตรวจ FR-08 เหมือนเดิม แต่รอให้แต่ละชุดได้สถานะสุดท้ายก่อนส่งชุดถัดไป (P1) |
| ทุกข้อในไฟล์เดียวกัน | `test.describe.configure({ mode: 'serial' })` ทำให้ข้อที่ตามหลังข้อที่ไม่ผ่านถูกข้าม | สคริปต์ผิด | เอาออก (ใช้ `workers: 1` เรียงอยู่แล้ว) |
| TC-FO-1 | ไม่เห็นสถานะสุดท้ายของแถวที่ค้าง | สคริปต์ผิด (ขาดข้อมูลวินิจฉัย) | เมื่อ `WAIT_FINAL(60)` ไม่ทันให้บันทึกความล้มเหลวแล้วรอดูต่ออีก ≤ 180 วินาที (ไม่เปลี่ยนผลตัดสิน) |

## 5. ข้อเสนอแก้แผน

| # | ข้อ | ที่ควรแก้ | เหตุผล |
|---|---|---|---|
| P1 | TC-RES-1 | ขั้นตอนเป็น "ส่งชุด k แล้ว `WAIT_FINAL` ก่อนส่งชุด k+1" หรือหยุด Dispatcher ไม่ได้เพราะเกิน 200 | แผนเดิมส่ง 300 รายการติดกันขณะที่ G6 ปฏิเสธเมื่อ P + n > 200 — ผลคาดหวังของแผนขัดกับ G6 |
| P2 | TC-SEC-1 ④ | ค้นด้วยรูปแบบที่มีตัวคีย์ เช่น `\bsk-[A-Za-z0-9_-]{20,}` · `ghp_[A-Za-z0-9]{30,}` · `github_pat_[A-Za-z0-9_]{30,}` · `\bhf_[A-Za-z0-9]{30,}` · `AKIA[0-9A-Z]{16}` | สตริงเปล่า `sk-` `hf_` พบในคำทั่วไปและใน TEST-PLAN.md เอง จึงไม่มีทางได้ 0 |
| P3 | TC-G5-3 ① | ระบุว่าคำตอบที่มาถึง "ที่ 60 วินาทีพอดี" นับอย่างไร และระบุลำดับเหตุการณ์ของนาฬิกาจำลอง | REQUIREMENTS ใช้คำว่า "เกิน 60 วินาที" แต่การตั้ง timer 60,000 ms ตัดที่ ≥ 60 วินาที · แผนควรบอกชัดเพื่อไม่ให้ตีความต่างกัน |
| P4 (ทำแล้ว · §8) | TC-ML-1 | กำหนดชื่อ field ใน `summary.json` (เช่น p95 `ttft_ms` · p5 `speed_tps` · error rate · error ของ `failover` ช่วง [40, 90)) และ field Baseline ใน `model-card.json` | สคริปต์ตอนนี้ใช้ชื่อสมมติ (`ttft_ms_p95` `speed_tps_p5` `error_rate` `errors_40_90` `baseline_acc_all`) ต้องปรับเมื่อระยะ M/C ได้ schema จริง |
| P5 | §3 `LOGIN` · `API(u)` | ระบุว่าเปลี่ยนผู้ใช้ในหน้าเดียวได้ (ล้าง cookie แล้ว `LOGIN` ใหม่) และ `API(u)` ล็อกอินผ่าน `POST /api/auth/login` | สคริปต์ทำแบบนี้เพื่อให้ 1 ข้อ = 1 วิดีโอ = 1 GIF |

## 6. Exit Criteria (วัดจากรอบหลังแก้เว็บ `final1` · `final2`)

| # | เงื่อนไข | ค่าที่ต้องได้ | วัดได้ | ผล |
|---|---|---|---|---|
| E1 | Must ที่ไม่ผ่าน | 0 จาก 54 | **0** (TC-BUG-1 ผ่านในระยะ D5) | ผ่าน |
| E2 | อัตราผ่านทั้งหมด | ≥ 95% (≥ 55/57) | **57/57 = 100%** · ไม่ผ่าน 0 · ยังไม่รัน 0 | ผ่าน |
| E3 | ★ ผ่าน | 16/16 | **16/16** | ผ่าน |
| E4 | GIF | 57/57 · ≤ 3 MB · ≤ 20 วินาที · 960 px · รวม ≤ 90 MB | 57/57 · ใหญ่สุด **2,968,445 ไบต์** · ยาวสุด **19.5 วินาที** · กว้าง 960 px · 10 fps · รวม **64,246,794 ไบต์** (นับใหม่หลังเปลี่ยน GIF ของ TC-ML-1 · รวม GIF ฉาก GPU 3 ไฟล์อีก 7,050,156 = 71,296,950) · วิดีโอที่ยาวเกิน 20 วินาทีเร่งด้วย `setpts` (เช่น TC-FO-1 ×1.46 · TC-RES-1 ×4.58) | ผ่าน |
| E5 | ความนิ่ง | 2 รอบติดกัน ผลรายข้อตรงกัน · flaky 0 | `final1` และ `final2` ผ่าน 55 · ข้าม 2 ตรงกันทุกข้อ · **flaky 0** | ผ่าน |
| E6 | Traceability | FR 16/16 · BR 16/16 มีข้อที่ผ่าน ≥ 1 | FR **16/16** (FR-16 ผ่านด้วย TC-ML-1 ในระยะ M/C) · BR **16/16** | ผ่าน |

ปิดระยะ D4 ได้ครบ · E6 ปิดเมื่อ TC-ML-1 ผ่านในระยะ M/C (§8)

## 7. หมายเหตุความโปร่งใส

- ระหว่างหาวิธีเรียก unit test ได้เปิดอ่าน `app/web/lib/__tests__/run.sh` ซึ่งคอมเมนต์ระบุข้อที่ `BUG_MODE=1` ทำให้ไม่ผ่าน และได้ค้น (grep) บรรทัด `import` / `okRateText` ใน `lib/__tests__/rules.test.mts` เพื่อหาชื่อฟังก์ชัน — ไม่ได้เปิด `BUGS-SECRET.md` · `bugmode.test.mts` และส่วนหัวของ `lib/rules.ts` · ระยะ D5 จึงไม่ "ตาบอด" เต็มที่
- ผู้เขียนชุดทดสอบ (subagent) ไม่ได้แก้โค้ดเว็บ ไม่ได้ตั้ง `BUG_MODE=1` ไม่ได้อ่าน `.env` · การแก้เว็บ 3 ข้อทำภายหลังโดยผู้สอบใน commit `2e677cc` แล้วรันชุดเต็มซ้ำ 2 รอบ
- ผู้สอบเป็นผู้เขียน `BUGS-SECRET.md` ในระยะ A4 เอง จึงรู้บั๊กที่ฝังไว้อยู่แล้ว ดูการเปิดเผยใน `BUG-HUNT.md`

## 8. ระยะ M/C · TC-ML-1 กับไฟล์ผลจริง

| รายการ | ค่า |
|---|---|
| ไฟล์ที่ตรวจ | `results/train/split.json` · `model-card.json` · `train-config.json` · `results/serving/summary.json` (คัดลอกจากเครื่องเช่า 66829833 ไม่แก้ไบต์ · sha256 ตรงกับ heartbeat สุดท้าย) |
| รอบ | `runm` · `runm2` ในคอนเทนเนอร์ทดสอบ (`HW_DIR` ชี้สำเนาของ `hw/` · ไม่ต้องเปิดเว็บ เพราะข้อนี้อ่านไฟล์อย่างเดียว) · ผ่านทั้ง 2 รอบ 1.4 s · 1.3 s |
| สิ่งที่ตรวจ | train 425 · val 50 · sha256 ซ้ำระหว่าง train กับ val = 0 · `train_seconds` 1137.5 ≤ 3600 · `train-config.json` มี `image_size` · `validation.trained_acc_all` 100.0 ≥ 80.0 · ต่างจาก Baseline 100.0 ≥ 5.0 · `summary.json` มี `c1` `c2` `c3` `failover` · ทุกแบบมีระดับที่วัด และ capacity ≥ 1 (2 · 32 · 256) · ทุกระดับที่ `pass` = true มี p95 TTFT ≤ 3,000 ms · p5 speed ≥ 15.0 · error < 1% · `failover.errors_40_90` = 0 |
| การเปลี่ยนสคริปต์ (P4) | ชื่อ field เดิมเป็นชื่อสมมติ: `card.acc_all` → `card.validation.trained_acc_all` · `card.baseline_acc_all` → `card.validation.baseline_acc_all` · `stages` → `levels` · `ttft_ms_p95` → `ttft_p95_ms` · `speed_tps_p5` → `speed_p5_tps` · `error_rate` (สัดส่วน) → `error_rate_pct` (ร้อยละ · เกณฑ์ < 1) · เพิ่มการตรวจว่ามีระดับที่วัดจริงและ capacity ≥ 1 (เดิมถ้า `levels` ว่าง ลูปจะไม่ตรวจอะไรเลยแต่ยังผ่าน) |
| พิสูจน์ว่าจับได้ | แก้สำเนา `trained_acc_all` = 70.0 และ `c2.levels[0].error_rate_pct` = 5.0 → ไม่ผ่าน 2 จุด (`acc_all (validation)` · `c2 N=1 error rate %`) · คืนไฟล์จริงแล้วผ่าน |
