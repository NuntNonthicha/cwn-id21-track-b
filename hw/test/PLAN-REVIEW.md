# PLAN-REVIEW · ตรวจไขว้ Test Plan (D3) · แทร็ก B ข้อ 3 InvoiceFlow

| | ผู้เขียน Test Plan | ผู้ตรวจไขว้ |
|---|---|---|
| CLI · ค่าย | Claude Code · Anthropic | **Codex CLI · OpenAI** (`gpt-6-luna` · effort `medium`) |
| บัญชี | Claude Code ในเครื่องผู้สอบ | **`cyolo1`** (Codex บัญชีส่วนตัว) ใน container `multi-account` |
| หลักฐาน | `test/TEST-PLAN.md` | run `20261216-131833-pkwy` node `D3B` · `agent-team/d3-review/ledger.jsonl` (`"account": "cyolo1"` · `"cli": "codex"` · 13:18:39–13:19:56 +07:00) |

ผู้ตรวจได้รับ `TEST-PLAN.md` · `REQUIREMENTS.md` · `USER-STORIES.md` · `DESIGN.md` · `TEST-DATA.md` และไฟล์โจทย์ `03_invoiceflow.md` (ไม่ได้รับ `BUGS-SECRET.md`) · คำตอบดิบอยู่ที่ `test/PLAN-REVIEW-raw.md`

## ข้อที่พบและผลการแก้

ผลรวม: สูง **3** · กลาง **2** · ต่ำ **1** · ข้อรุนแรงสูงแก้ครบ **3/3**

| # | รุนแรง | Test Case | ข้อที่พบ (สรุป) | ผลการแก้ |
|---|---|---|---|---|
| 1 | สูง | TC-BUG-1 | `--grep` เขียน `\|` ซึ่งใน regex คือตัวอักษร `|` ไม่ใช่ OR อาจไม่รันชุดเป้าหมาย | **แก้แล้ว** · ในตาราง Markdown `\|` คือการ escape ของ `|` (หน้าที่ render ได้ regex ถูก) แต่ข้อความดิบกำกวมจริง จึงย้ายคำสั่งออกนอกตารางเป็น `BUG-GREP`: `--grep "TC-(R[1-4]|PRI|G[3-6])-"` และเพิ่มขั้นนับว่ารัน Test Case กี่ข้อ รหัสอะไร ต้องตรงกันทั้งสองโหมด |
| 2 | สูง | TC-ML-1 | ตรวจแค่ว่ามีไฟล์และ key ไม่ตรวจ `acc_all` ≥ 80.0 · − Baseline ≥ 5.0 และ SLO ของ Serving | **แก้แล้ว** · เพิ่มผลที่คาด: `acc_all` บน validation ≥ 80.0 และ − Baseline ≥ 5.0 · ทุกขั้นที่ผ่านมี p95 `ttft_ms` ≤ 3,000 · p5 `speed_tps` ≥ 15.0 · error rate < 1% · failover error ช่วง [40, 90) = 0 · ค่าบนชุดลับคิดโดย `hw_checker` |
| 3 | สูง | NFR-08 | ไม่มี Test Case ของความปลอดภัย (API key · พอร์ต · `.env` · ชุดวัดผลลับ) | **แก้แล้ว** · เพิ่ม **TC-SEC-1** (Must): NGINX ตอบ 401 เมื่อไม่มีคีย์หรือคีย์ผิด · publish พอร์ตเฉพาะ `nginx` 8080 และ `web` 127.0.0.1:3430 · ไม่มี `.env` ถูก track · รูปแบบคีย์ใน repo = 0 · `results/quality/` มีเฉพาะ `manifest.csv` · เพิ่มใน §1 ขอบเขต · Traceability FR-14 · Exit Criteria เป็น 57 ข้อ (Must 54) · การเบลอภาพและการไม่ใช้ split `test` ตรวจด้วยตาตอนส่งหลักฐานระยะ M/C |
| 4 | กลาง | NFR-10 | ไม่ตรวจว่า `X-Request-Id` · `X-Upstream` เก็บ 1 : 1 และประวัติแก้ผลไม่ถูกลบ | **แก้แล้ว** · TC-G8-4 เพิ่มขั้น ⑤ นับแถว `overrides` ของรายการ = 2 และเทียบ `items.request_id` · `items.x_upstream` กับแอตทริบิวต์ของแถว |
| 5 | กลาง | TC-G5-3 | กรณีไม่มี `logprobs` ระบุแค่ "นับล้มเหลว" | **แก้แล้ว** · ระบุผลครบ: นับเป็นความพยายามล้มเหลวเหมือน JSON แปลงไม่ได้ เพราะ FR-05 ต้องใช้ `logprobs` คิด `conf_pct` → `ERROR` · `answer = null` · attempts 3 |
| 6 | ต่ำ | หัวเอกสาร · ลิงก์ | ลิงก์ `../docs/…` หาไม่เจอ | **ตรวจแล้ว ไม่แก้** · ผู้ตรวจอ่านสำเนาที่วางทุกไฟล์ไว้โฟลเดอร์เดียวกัน ใน repo แผนอยู่ที่ `hw/test/` และเอกสารอยู่ที่ `hw/docs/` ลิงก์ `../docs/` จึงถูก |
