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

## D3 · ตรวจไขว้ Test Plan ด้วย CLI อีกค่าย

Codex CLI (`cyolo1`) ผ่าน agent-team ใน container `multi-account` · run `20261216-131833-pkwy` · โหนด `D3B` (`cwd` `/workspace/d3/b` มีสำเนา TEST-PLAN · โจทย์ · REQUIREMENTS · USER-STORIES · DESIGN · TEST-DATA · ไม่มี BUGS-SECRET) · ผลดิบ `test/PLAN-REVIEW-raw.md` · agent หลัก (Claude Code) แก้ TEST-PLAN ตามข้อที่รุนแรงสูงแล้วสรุปใน `test/PLAN-REVIEW.md`

````text
คุณคือผู้ตรวจไขว้ Test Plan (ขั้น D3) ของโจทย์ 3 InvoiceFlow · Test Plan เขียนโดย Claude Code (ค่าย Anthropic) คุณเป็น Codex CLI (ค่าย OpenAI)
อ่าน /workspace/d3/b/TEST-PLAN.md เทียบกับ /workspace/d3/b/PROBLEM.md (ไฟล์โจทย์ โดยเฉพาะหัวข้อ Test Case ขั้นต่ำ) /workspace/d3/b/REQUIREMENTS.md /workspace/d3/b/USER-STORIES.md /workspace/d3/b/DESIGN.md /workspace/d3/b/TEST-DATA.md
หาข้อบกพร่องของแผน: Test Case ขั้นต่ำของโจทย์ที่ขาดหรือเจตนาไม่ตรง · ค่าขอบที่ผิดหรือขาด (ต่ำกว่า/เท่ากับ/สูงกว่าเส้น) · ผลที่คาดหวังที่ขัดกับ REQUIREMENTS · FR หรือ BR ที่ไม่มี Test Case · Exit Criteria ที่วัดไม่ได้ · ขั้นตอนที่ทำจริงไม่ได้หรือกำกวม
เขียนผลเป็นภาษาไทยลงไฟล์ /workspace/d3/b/REVIEW.md เท่านั้น รูปแบบ: ตาราง | # | รุนแรง (สูง/กลาง/ต่ำ) | Test Case หรือหัวข้อ | ปัญหา | หลักฐาน (ไฟล์:บรรทัด) | ข้อเสนอแก้ | แล้วสรุปจำนวนแต่ละระดับ
"สูง" = ทำให้ Test Case ผ่านทั้งที่เว็บผิด หรือขาด Test Case ขั้นต่ำ/FR/BR · ห้ามแก้ไฟล์อื่น
````

## D4 · Playwright ทุก Test Case + GIF

ส่งให้ subagent (Claude Code) เขียนและรันในคอนเทนเนอร์ทดสอบ · หลังได้ผล agent หลักแก้เว็บตามข้อที่เป็นเว็บผิด แก้สคริปต์ที่ผิด แล้วรันครบ 2 รอบใหม่ (รายละเอียดใน `test/TEST-REPORT.md`)

````text
You are implementing and running phase D4 (Playwright end-to-end tests with GIF evidence) for a homework web app called InvoiceFlow. Work carefully and report honestly; a test that you could not make pass must be reported as failing, never faked.

## Where things are
- The app runs inside a Docker container named `multi-account` (run commands with `docker exec multi-account bash -lc '...'`). It is NOT reachable from the Windows host. Inside the container the app's compose project is at `/workspace/plans/invoiceflow/app` (compose project name `app`; services web, db, nginx, mock-ai-0, mock-ai-1). Web: `http://127.0.0.1:3430` (inside the container). NGINX: `http://127.0.0.1:8080`. NGINX access log: `/workspace/plans/invoiceflow/app/logs/nginx_access.log`. It is already up and healthy (`/api/health` 200). It runs with defaults: AI_MODE=mock, ENABLE_TEST_API=1, TEST_KEY=hw-test-key, BUG_MODE=0, MOCK_DELAY_MS=200, STUDENT_TAG=hw-21b-2ogiw8.
- Playwright is installed inside the container: `/workspace/e2e` has `@playwright/test@1.66.0` in node_modules; Chromium headless shell is in `/opt/ms-playwright`; `ffmpeg` is installed. Put the test project in `/workspace/plans/invoiceflow/test-e2e/` (you can symlink or reuse `/workspace/e2e/node_modules`).
- The test plan to implement: host file `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\TEST-PLAN.md` (56 test cases, TC-…, with shared steps in section 3 and exit criteria in section 6). Supporting docs you may read: `hw/docs/DESIGN.md` (section 4 has data-testids and Test API), `hw/docs/TEST-DATA.md`, `hw/docs/REQUIREMENTS.md`, and the app source under `hw/app/` (same code as in the container) for selectors and API paths.
- All data-testids used in the plan exist in the web code (verified).

## Hard rules
- DO NOT open or read `hw/docs/BUGS-SECRET.md`, `hw/app/web/lib/__tests__/bugmode.test.mts`, and do not grep for or read code paths handling `BUG_MODE`. The later bug-hunt phase must stay blind. Never set BUG_MODE=1. For TC-BUG-1: implement the spec so it can be run later with a grep, but do not execute the BUG_MODE=1 part; in the report mark it "run in D5 (bug hunt)".
- TC-ML-1 depends on GPU training results that don't exist yet: implement it, and report it as "not run — waits for phases M/C" (still give it a GIF of the HTML report if it runs and fails for missing files, or note pending).
- Do not modify the application code under `hw/app/` or in the container's app dir. If the web behaves differently from the plan, the test fails and you classify it. Do not touch git (no commit/push). Do not print or copy any secrets; do not read `.env` files other than the app's `.env.example`.
- TC-FO-1 may `docker compose stop mock-ai-1` and must always restart it in teardown (`docker compose start mock-ai-1`), even on failure.
- Tests share one database, so run with `workers: 1`, fully serial; every test starts with RESET as the plan says.

## GIF evidence (graded)
- Record video for every test (`video: 'on'`, viewport width ~960). Convert each test's video to `evidence/gif/TC-<id>.gif`: 10 fps, width 960 px, each ≤ 3 MB and ≤ 20 seconds, total ≤ 90 MB. If a test runs longer than 20 s, speed the video up (ffmpeg `setpts`) to fit 20 s; reduce colors/palette to stay under 3 MB. For unit-level cases (TC-G5-3, TC-G9-2, TC-ML-1) record a short page visit of the Playwright HTML report for that test, as the plan says.
- Write a small script that does the conversion and checks size/duration; report the max file size, max duration and total.

## Outputs (write the final versions to the host repo; copy from the container with `docker cp`)
1. `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\e2e\` — playwright.config, helpers (RESET/PAUSE/RESUME/LOGIN/SUBMIT/WAIT_FINAL…), the test-file generator (64×64 real JPG/PNG, exact-byte PNGs via tEXt chunk, as TEST-DATA §5 says; do not commit huge files — generate at runtime), spec files, the GIF conversion script, and a README with the run command. No node_modules, no test-results, no videos.
2. `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\evidence\gif\TC-<id>.gif` — one per test case.
3. `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\TEST-REPORT.md` in Thai, matching the style of the plan: run date, environment, the exact command, a per-test-case table (id · ★ · result ผ่าน/ไม่ผ่าน/ยังไม่รัน · duration · GIF path · note), totals, then every failure classified as exactly one of เว็บผิด / แผนผิด / สคริปต์ผิด with the evidence (actual vs expected). Then the exit criteria E1–E6 from the plan, each with the measured number and pass/fail. E5 requires running the full suite 2 times in a row and comparing per-test results (flaky count).
- Fix "สคริปต์ผิด" failures in your own test code before the final two runs; for "แผนผิด" (the plan's expectation contradicts REQUIREMENTS/DESIGN), keep the test asserting the documented requirement and explain; list each plan correction you think is needed.

## Report back to me (final message)
Pass/fail counts, the list of failing TCs with classification and one-line evidence, which E1–E6 pass, GIF stats (count, max size, max duration, total), the two-run flaky comparison, the exact files you wrote, and anything you were unsure of. Keep it under 600 words.
````

## D5 · ล่าบั๊ก `BUG_MODE=1`

ไม่มีพรอมต์แยก · agent หลักรัน TC-BUG-1 ของชุด D4 เอง แล้วเปิด `BUGS-SECRET.md` หลังรันเสร็จเพื่อเทียบ

```bash
cd hw/test/e2e
RUN_BUGHUNT=1 APP_DIR=<clone>/hw/app REPO_DIR=<clone> E2E_OUT=bughunt npx playwright test --grep TC-BUG-1
node bug-gif.mjs   # ตารางผลรายข้อ → evidence/gif/TC-BUG-1.gif
```

## D1 · Test Charter + EXPLORATION ด้วย playwright-cli

Test Charter 5 ใบเขียนโดย agent หลัก (`test/CHARTERS.md`) · การสำรวจส่งให้ subagent (Claude Code) · agent หลักทำซ้ำข้อที่ไม่ตรงด้วย curl ก่อน commit

````text
Do exploratory testing (homework phase D1) of the InvoiceFlow web app using `playwright-cli`, and write `EXPLORATION.md`. Be honest: record what you actually observed, including "found nothing" when that is the case.

## Setup
- The app runs inside Docker container `multi-account` (use `docker exec multi-account bash -lc '...'`; with Git Bash on Windows prefix commands with `export MSYS_NO_PATHCONV=1` so `/workspace` paths aren't rewritten). Not reachable from the Windows host. Stack started from a fresh clone at `/workspace/clone-b/hw/app` (compose project `app`). Web `http://127.0.0.1:3430`, NGINX `http://127.0.0.1:8080`, NGINX log `/workspace/clone-b/hw/app/logs/nginx_access.log`. Mock mode, BUG_MODE=0 (do NOT change BUG_MODE or edit `.env`).
- `playwright-cli` 0.1.26 is installed globally in the container (run `playwright-cli --help` first to learn its commands; it drives a headless Chromium). Test API: `POST /api/test/reset` and `POST /api/test/dispatcher` `{"paused":true|false}` with header `X-Test-Key: hw-test-key`. Accounts staff1, staff2 (units U1/U2), reviewer1, admin1, password `Hw-test-pass`. Mock filenames encode the answer, e.g. `n10000_v700_g10702_m0.jpg` (net/vat/gross in cents, m = missing fields); see `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\docs\TEST-DATA.md` for how to generate real 64×64 JPG/PNG files; the e2e generator `hw/test/e2e/files.ts` shows how.
- Read first: `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\CHARTERS.md` (5 charters CH-1…CH-5) and `hw/docs/REQUIREMENTS.md` (rules G1–G12, R1–R4) for the expected behaviour.

## Rules
- DO NOT open `hw/docs/BUGS-SECRET.md`, `hw/app/web/lib/__tests__/bugmode.test.mts`, `rules.test.mts`, `run.sh` or the header comment of `rules.ts`.
- Do not modify app code, do not commit/push, do not print secrets.
- Run charters one at a time; POST reset before each charter. Timebox each charter to ~20 minutes of real exploration. Vary inputs beyond what the formal test plan does (that's the point of exploration): odd filenames, unicode, double-click submit, back button, very long override reasons, concurrent tabs, direct API calls with wrong roles, etc.
- Save evidence: for each charter keep a few `playwright-cli` snapshots/screenshots and the command log under `/workspace/clone-b/explore/CH-n/` then copy (docker cp) the useful small files (≤ 300 KB each, total ≤ 5 MB, PNG/TXT/MD only) to `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\evidence\exploration\CH-n\`.

## Output: `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\EXPLORATION.md` (Thai)
Header: date/time UTC, environment, tool (`playwright-cli` version), commit `2e677cc`. Then for EACH charter CH-1…CH-5 a section with: start/end time, what you explored, then a table `| # | สิ่งที่ทำ | ผลที่คาด | ผลที่พบ | สรุป (ตรง / ไม่ตรง / ข้อสังเกต) | หลักฐาน |` — the expected-result column must be written from REQUIREMENTS before you run the step (the grading checks "ผลที่คาดก่อนผลที่พบ"). At least 5 rows per charter. End each charter with "สิ่งที่พบ" (findings, or "ไม่พบปัญหา" with what was covered) and any new test case ideas (`TC-…` proposal) for findings worth automating. Finish with a summary table of all findings with severity (สูง/กลาง/ต่ำ).

## Report back (≤ 400 words)
Per charter: number of rows, findings with severity, any real defects with the exact repro. Files written. Anything you couldn't do.
````
