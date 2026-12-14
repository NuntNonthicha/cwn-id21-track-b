# คำตอบระยะ A · Requirement และ Design (โจทย์ 3 · InvoiceFlow)

| ขั้น | ไฟล์ | สิ่งที่ได้ |
|---|---|---|
| A1 | `docs/USER-STORIES.md` | 22 เรื่อง (Must 20 · Should 2) · ทุกเรื่องมีบทบาทจาก 3 บทบาท (พนักงานบัญชี · ผู้จัดการบัญชี · เจ้าหน้าที่ไอที) และอ้างบทพูดตรงตัวพร้อมเลขบรรทัด · แยกตาราง "ตัดออกจากรุ่นแรก" (PDF · รายการสินค้าทีละบรรทัด) |
| A2 | `docs/REQUIREMENTS.md` | FR 16 ข้อ · BR 16 ข้อ (G1–G12 · R1–R4) · กติกาที่มีตัวเลข 13 ข้อมีค่าขอบ 3 จุด (G1 G2 G3 G4 G5 G6 G8 G9 G10 R1 R2 R3 R4) · NFR 10 ข้อ · ตาราง US → Requirement ครบทุกเรื่อง Must · สมมติฐาน 6 ข้อ |
| A3 | `docs/DESIGN.md` | Mermaid 4 ภาพ (flowchart · erDiagram · sequenceDiagram · stateDiagram-v2) · API contract Dispatcher ↔ NGINX (OpenAI-compatible · logprobs · header · รหัสข้อผิดพลาด) · Outbox/Dispatcher ของ G3 G4 G5 G6 · ข้อกำหนดเว็บครบ 5 ส่วน |
| A4 | `docs/TEST-DATA.md` · `docs/BUGS-SECRET.md` | ค่าขอบ R1–R4 ครบ 13 จุด (รวม TC-R1-4 ทางขาด) + G7 · mock · G5 · G1–G12 ในรูปแบบชื่อไฟล์ `n…_v…_g…_m…` · บั๊ก 3 ข้อ: R1 (D = 1) · R2 (`gross_c` = 1,000,000) · G6 (P + n = 200) |

ค่า SLO/คุณภาพที่ใช้: p95 `ttft_ms` ≤ 3,000 ms (ไฟล์โจทย์บรรทัด 282) · p5 `speed_tps` ≥ 15.0 (283) · error rate < 1% (284) · `acc_all` ≥ 80.0 (272) · ดีกว่า Baseline ≥ 5.0 (273) · เกณฑ์สีแดง < 80.0 (242)

ยังไม่ได้ตรวจ: Mermaid ยังไม่ได้ render จริงบน GitHub (ตรวจด้วยตาตามกติกาไวยากรณ์เท่านั้น) · nonce ยังไม่ได้รับ ป้ายเครื่องเป็น `hw-21b-<nonce6>`
