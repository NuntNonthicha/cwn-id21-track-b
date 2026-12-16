# PROMPTS · โจทย์ 3 · InvoiceFlow

พรอมต์ทุกขั้นที่ใช้จริง บันทึกตามต้นฉบับ

## A1–A4

```text
You are writing the Phase A (Requirement & Design) documents of a course homework for ONE problem. Write in Thai, in the same style as the course's example documents.

PROBLEM: 03_invoiceflow (Track B — Qwen3-VL-2B-Instruct + LoRA, vLLM)
Problem file: D:/chanwanich/Teaching_CWN2026/05_Final_Homework/problems/03_invoiceflow.md
Output folder (write ONLY here): D:/chanwanich/cwn-id21/03_invoiceflow/hw/

READ FIRST
1. The problem file above, fully (interview §1.1, roles, R1–R4, mock format, quality criteria, serving SLO, minimum test cases).
2. D:/chanwanich/Teaching_CWN2026/05_Final_Homework/README.md — only these line ranges: 242–336 (system, 2 tracks, components, ports), 337–380 (terms, statuses, global rules G1–G12 with edge values, conf/logprobs rule), 398–405 (Phase A deliverables), 466–504 (serving protocol), 725–850 (web requirements for grading: 5 parts incl. data-testid, test accounts, mock processor/test API), 909–920 (Phase A grading rubric A1–A4).
3. FORMAT TEMPLATE ONLY (do not copy its problem-specific content): D:/chanwanich/Teaching_CWN2026/05_Final_Homework/example/B_beandoctor/docs/ (USER-STORIES.md, REQUIREMENTS.md, DESIGN.md, TEST-DATA.md, BUGS-SECRET.md).

WRITE these 5 files in hw/docs/:
- USER-STORIES.md (A1): ≥ 15 stories (aim 18–22). Each: id, role (must be one of the 3 roles named in the problem file), story, priority Must/Should/Could, and a verbatim quote from interview §1.1 as its source.
- REQUIREMENTS.md (A2): FR list · BR with ALL 16 rules G1–G12 and R1–R4, and every rule that has a number gets exactly 3 edge points (below/at/above) matching the README/problem file exactly · NFR ≥ 6 including the problem's serving SLO numbers and quality target/min-gap numbers copied exactly from the problem file · table User Story → Requirement where every Must story maps to ≥ 1 requirement.
- DESIGN.md (A3): 4 Mermaid diagrams (Architecture flowchart, erDiagram, sequenceDiagram, stateDiagram-v2) that render on GitHub — wrap Thai/special-character labels in double quotes, no parentheses/colons unquoted inside node labels, no HTML except <br>. API contract Dispatcher ↔ NGINX for this track (OpenAI-compatible request/response JSON incl. logprobs, headers Authorization/X-Upstream/X-Request-Id, error codes). Outbox/Dispatcher design that explains how G3, G4, G5, G6 are implemented (incl. FOR UPDATE SKIP LOCKED, 4:1 counter, attempts ≤ 3, 429 + Retry-After formula). A section covering all 5 parts of "ข้อกำหนดของเว็บเพื่อการตรวจ" (README 725–850) adapted to this problem.
- TEST-DATA.md (A4): concrete test data for every edge point of R1–R4 (and G-rule edges), expressed in this problem's mock input format (problem file "รูปแบบจำลอง") with the expected status.
- BUGS-SECRET.md (A4): exactly 3 bugs for BUG_MODE=1, chosen from R1–R4 and G3–G6, each wrong exactly at an edge value (state correct behaviour, buggy behaviour, the edge value that reveals it).

Also write:
- hw/PROMPTS.md: a section "A1–A4" containing this exact prompt text verbatim (the course requires recording the real prompts used).
- hw/results/answers/A.md: your short final report (what was produced, counts).

RULES
- Every number must match the problem file / README exactly; never invent SLO or thresholds. If something is ambiguous, write it as an explicit assumption in the doc.
- Placeholders where unknown: examinee number is 21, machine label `hw-21b-2ogiw8` (nonce not yet issued).
- Do not modify anything outside the output folder. Do not run git.

SELF-CHECK before finishing, and put the results in your final report: story count & every story has priority + role from the 3 roles; BR count = 16; list of numeric rules each with 3 edges; NFR count and the SLO/quality numbers you used next to their source line in the problem file; Mermaid blocks count = 4 (and their types); G3/G4/G5/G6 each covered in DESIGN; 5 web-requirement parts present; 3 bugs. Keep the final report under 200 words.
```

## D2 · Test Plan

```text
Write the D2 Test Plan (in Thai, same style as the course docs) for course homework problem 3 InvoiceFlow (Track B).

Write ONLY: D:/chanwanich/cwn-id21/repos/cwn-id21-track-b/hw/test/TEST-PLAN.md
Then APPEND (do not rewrite existing content) a section "## D2 · Test Plan" containing this exact prompt text verbatim to D:/chanwanich/cwn-id21/repos/cwn-id21-track-b/hw/PROMPTS.md. Do not touch other files. Do not run git.

READ
- D:/chanwanich/cwn-id21/repos/cwn-id21-track-b/hw/docs/REQUIREMENTS.md (every FR and BR id), USER-STORIES.md, DESIGN.md (pages, data-testid, test accounts, test API), TEST-DATA.md (edge data in mock filename format n<net_c>_v<vat_c>_g<gross_c>_m<M>)
- D:/chanwanich/Teaching_CWN2026/05_Final_Homework/problems/03_invoiceflow.md §9 "Test Case ขั้นต่ำเฉพาะข้อ" (16 minimum TCs; every one must appear, keep their ids/intent)
- D:/chanwanich/Teaching_CWN2026/05_Final_Homework/README.md lines 436–445 (Phase D), 725–850 (web requirements; §5 lists what the instructor's V suite checks), 965–978 (rubric D1–D5)

REQUIREMENTS FOR THE FILE (rubric D2a–D2d)
- ≥ 30 Test Cases with ids `TC-…` (aim 40–50). Each: id, title, linked requirement ids (FR/BR/US), preconditions (account/role, mode AI_MODE=mock), steps (Playwright-automatable: page, data-testid, input file names in mock format), expected result (exact status / HTTP code / header value / number), priority.
- Include every minimum TC from the problem file §9, marked as such.
- Cover the global rules G1–G12 at their edge values (e.g. G1 30/31/0, G2 5 MiB exactly and +1 byte, G3 5/6, G4 urgent streak 3/4, G5 fail 2 then success / fail 3 → ERROR via test API, G6 P+n 199/200/201 with Retry-After: 60, G8 9/10/11 chars, G9 rounding & NA, G10 below/at/above threshold, G11 CSV header order, G12 role permissions) and every R1–R4 edge from TEST-DATA.md.
- Traceability table: every FR and every BR id in REQUIREMENTS.md → ≥ 1 TC. Add a check line stating counts (FR covered x/x, BR covered 16/16).
- Exit Criteria: ≥ 2 numeric conditions (e.g. pass rate, zero failing Must-priority TCs, every TC has a GIF).
- Each TC must name the GIF file it will produce: evidence/gif/TC-<id>.gif.
- Note at top: plan written before the web exists; ids of data-testid follow DESIGN.md.

SELF-CHECK by script before finishing and report (≤ 150 words): TC count, minimum-TC ids present, FR x/x and BR 16/16 coverage, number of numeric exit criteria.
```

## B1–B2 · แตกบล็อก · DAG · Gantt

ใช้สกิล `dag-planner` ใน container `multi-account` (บัญชียังไม่ล็อกอิน จึงวางแผนด้วยโควตาสมมติ)

```bash
D=/root/ai-accounts/.Claude/shared/skills/dag-planner/scripts/dagplan.py
python3 $D doctor
python3 $D dag invoiceflow --blocks invoiceflow/blocks.json
python3 $D plan invoiceflow --accounts yolo1:80,yolo2:80,cyolo1:80
python3 $D plan invoiceflow-whatif --accounts yolo1:5,yolo2:80,cyolo1:80   # What-if: yolo1 โควตาหมด
```

`blocks.json` 12 บล็อกเขียนจาก `docs/REQUIREMENTS.md` และ `docs/DESIGN.md` ตามกติกาแตกบล็อกของ `dag-planner` (บล็อกแรก = โครงโปรเจกต์ · บล็อกสุดท้าย = รวม + ทดสอบ `exclusive`)

## B3 · ให้ทีมรันจริง

ทีมคือ yolo1 (Claude Code บัญชีบริษัท) · yolo2 (Claude Code บัญชีส่วนตัว) · cyolo1 (Codex CLI) ใน container `multi-account` คำสั่งทั้งหมดรันใน container:

```bash
D=/root/ai-accounts/.Claude/shared/skills/dag-planner/scripts/dagplan.py
T=/root/ai-accounts/.Claude/shared/skills/agent-team/scripts/team.py
python3 $T check && python3 $T quota --refresh yolo1 yolo2 cyolo1
python3 $D dag invoiceflow --blocks /workspace/cwn-id21-track-b/hw/plan/blocks.json
python3 $D plan invoiceflow --accounts yolo1,yolo2,cyolo1 && python3 $D export invoiceflow
python3 $D run invoiceflow --detach                       # run invoiceflow-20261216-113001 → 9/12 ok · B09 timeout 2400 s
# resume 1: บอก B09 ว่าไฟล์เดิมยังอยู่ · ห้ามติดตั้ง torch · ทุกคำสั่งครอบ timeout 120
python3 $T run /workspace/.agent-team/invoiceflow-20261216-113001/graph.json --resume invoiceflow-20261216-113001 \
  --workers yolo1,yolo2,cyolo1 --set "B09.prompt=<prompt เดิม> + หมายเหตุรอบ resume" --set B09.timeout=1800
# → B09 ไม่ได้ APPROVED ใน 3 รอบ เพราะเกณฑ์ขอผลเทรนที่ต้องใช้ GPU
# resume 2: แก้ B09.criteria / B09.prompt / B11.prompt เป็นเกณฑ์ที่ตรวจได้บนเครื่องที่ไม่มี GPU (ข้อความเดียวกับ plan/blocks.json)
python3 $T run ... --resume invoiceflow-20261216-113001 --set "B09.criteria=..." --set "B09.prompt=..." --set "B11.prompt=..." --set B09.timeout=1800
python3 $D report invoiceflow                             # 12/12 ok · 1,604,288 tokens
```
