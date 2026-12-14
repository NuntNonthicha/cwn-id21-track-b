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
- Placeholders where unknown: examinee number is 21, machine label `hw-21b-<nonce6>` (nonce not yet issued).
- Do not modify anything outside the output folder. Do not run git.

SELF-CHECK before finishing, and put the results in your final report: story count & every story has priority + role from the 3 roles; BR count = 16; list of numeric rules each with 3 edges; NFR count and the SLO/quality numbers you used next to their source line in the problem file; Mermaid blocks count = 4 (and their types); G3/G4/G5/G6 each covered in DESIGN; 5 web-requirement parts present; 3 bugs. Keep the final report under 200 words.
```
