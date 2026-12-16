# คำตอบระยะ D · InvoiceFlow · เลขผู้สอบ 21

คำตอบสุดท้ายของ AI แต่ละขั้น คัดลอกคำต่อคำ (พรอมต์อยู่ใน `hw/PROMPTS.md`) · ผลที่ใช้ตัดสินหลังแก้อยู่ในไฟล์ของ `hw/test/` เพราะคำตอบเหล่านี้เป็นรอบแรกก่อนแก้

## D2 · Test Plan (subagent Claude Code)

> I wrote `D:/chanwanich/cwn-id21/repos/cwn-id21-track-b/hw/test/TEST-PLAN.md` and added the "## D2 · Test Plan" section with your prompt word for word to the end of `hw/PROMPTS.md`. The existing 36 lines are unchanged. No other files were touched and git was not run.
>
> **Self-check results** (my script parses the plan and REQUIREMENTS.md; I gave it a copy with one FR row and one GIF removed, and it caught both):
> - **Test cases:** 56 (53 Must, 3 Should). That is above your 40–50 target because each edge value got its own test.
> - **Minimum test cases from §9:** all 16 present and starred: TC-R1-1..4, TC-R2-1..3, TC-R3-1..3, TC-R4-1..3, TC-PRI-1, TC-PRI-2, TC-MOCK-1.
> - **Coverage:** FR covered 16/16, BR covered 16/16. Every test case names its own `evidence/gif/TC-<id>.gif`.
> - **Exit criteria:** 6, all with numbers (E1–E6).
>
> **Things to settle when the web is built:**
> - DESIGN.md doesn't give an override API path, so TC-G8-3 replays the request captured from `reviewer1` instead.
> - TC-G5-3 and TC-G9-2 are unit tests; their GIF will be a recording of the Playwright HTML report.
> - I did not open `BUGS-SECRET.md`, so D5 stays blind.

## D3 · ตรวจไขว้ Test Plan (Codex CLI · cyolo1)

คำตอบเต็มอยู่ที่ [`test/PLAN-REVIEW-raw.md`](../../test/PLAN-REVIEW-raw.md) · ข้อที่แก้สรุปใน [`test/PLAN-REVIEW.md`](../../test/PLAN-REVIEW.md)

## D4 · Playwright + GIF (subagent Claude Code · รอบแรก)

> ## D4 result: 52 passed · 3 failed · 2 not run (57 cases, following the updated plan)
>
> **Failures. I classified all three as web wrong (เว็บผิด). Both final runs gave the same result.**
> - **TC-AUTH-1:** `build-stamp` shows `hw-21b-2ogiw8 · mock · unknown · <UTC>` on all 5 pages. `layout.tsx` falls back to `'unknown'` when `GIT_COMMIT` is not set, and no compose, Dockerfile or next config file sets it.
> - **TC-G5-3:** the test drives the real `callAi`, `interpretCompletion` and `statusAfterFailure` with a simulated clock and a stub fetch. A reply at exactly 60 s gives `OK/2`, i.e. it was counted as a failure; the requirement says only "over 60 s" fails. `ai-client.ts:104` aborts at ≥60,000 ms. All other points pass: 59 s → `OK/1`, 61 s → `OK/2`, broken JSON ×3 → `ERROR/3`, no logprobs ×3 → `ERROR/3`.
>   - Caveat: this comes from the simulated clock's tie rule (when both are due at once, the timer fires before the reply, as in Node's event loop). It was not measured on a real network, and the real impact is about 1 ms.
> - **TC-FO-1:** 20/20 rows are OK with no ERROR, so the core V16 condition holds. But `/telemetry` shows 3–4 `upstream-row`s instead of 2: seed rows `mock-ai-0:8080` and `mock-ai-1:8080` (wrong names, count 0, down) appear next to the real `IP:8000` rows.
>   - Run 1 also took over 60 s to finish: 3 items needed a second attempt.
>   - In a dev run the NGINX log showed requests to the stopped container's IP hanging 59.99 s and ending in 499. `nginx.conf` sets no `proxy_connect_timeout`.
>
> **Not run:**
> - TC-BUG-1 is implemented with the new `--grep "TC-(R[1-4]|PRI|G[3-6])-"` but skipped unless `RUN_BUGHUNT=1` — run it in D5 (bug hunt).
> - TC-ML-1 is skipped until the M/C output files exist. Its field names for the stricter checks are guesses until M/C fixes the JSON schema.
>
> **Coordinator's plan changes:** TC-SEC-1 added and passes, TC-G5-3 ③ updated, TC-G8-4 ⑤ added (psql shows 2 override rows, and `request_id` / `x_upstream` match the row), BUG-1 grep updated, ML-1 made stricter.
>
> **Exit criteria:**
>
> | | Result |
> |---|---|
> | E1 | ✗ — 3 Must failing, plus BUG-1 not run |
> | E2 | ✗ — 52/57 = 91.2%; all 3 failures classified |
> | E3 | ✓ — 16/16 ★ |
> | E4 | ✓ — see GIFs below |
> | E5 | ✓ — identical per-test results in both runs, 0 flaky (FO-1's failure details differed between runs) |
> | E6 | ✗ — FR 13/16 (FR-13 only has the failing AUTH-1; FR-15 and FR-16 not run); BR 16/16 |
>
> **GIFs:** 57 files, each 960 px at 10 fps. Largest is 2.98 MB (TC-G6-3), longest 19.5 s, total 64.39 MB. Videos longer than 20 s were sped up. TC-RES-1 needed ×5.24 (down to 10 s) to stay under 3 MB. For TC-G5-3, TC-G9-2, TC-BUG-1 and TC-ML-1 the GIF is a recording of that test's page in the HTML report.
>
> **Fixed in dev runs before the final two runs:**
> - **Plan wrong (แผนผิด):** in TC-RES-1, batch 9 got a correct G6 429 because the plan sends 10 batches back-to-back. The test now waits for each batch to finish before sending the next.
> - **Script wrong (สคริปต์ผิด):** serial describe mode was skipping later tests after a failure; I removed it. I also added diagnostics to FO-1.
>
> **Plan corrections proposed:**
> - P1: RES-1 should wait for each batch.
> - P2: SEC-1 should search for keys with a real key body, not bare prefixes like `sk-`, which also appear in normal words and in the plan itself.
> - P3: G5-3 should say how a reply at exactly 60 s counts.
> - P4: ML-1 needs a JSON schema.
> - P5: the plan should allow switching users on one page and logging `API(u)` in through the login API (both done for one-video-per-test).
>
> **Blindness — please note:**
> - I read `hw/app/web/lib/__tests__/run.sh`. Its comment names the 3 tests that `BUG_MODE=1` breaks (TC-R1-2, TC-R2-2, G6 P+n=200).
> - I grepped `rules.test.mts` for its import / `okRateText` lines before your message arrived.
> - I did not read the header of `rules.ts`, `BUGS-SECRET.md` or `bugmode.test.mts`.
> - I never set `BUG_MODE`, edited the app or read `.env`.
>
> **Other things to know:** SEC-1 ④⑤ checked a `git clone` of HEAD `f92f9d9` copied into the container. Unit tests import the app's TS from `APP_DIR/web`. Nothing was committed.
>
> **Files written:**
> - `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\e2e\`: `playwright.config.ts`, `helpers.ts`, `files.ts`, `gif.mjs`, `package.json`, `README.md`, `.gitignore`, `specs\01-sys-auth … 12-sec.spec.ts` (12 files)
> - `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\evidence\gif\TC-*.gif` (57 files)
> - `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\TEST-REPORT.md`

## D5 · ล่าบั๊ก

ไม่มีคำตอบจาก AI แยก · agent หลักรัน TC-BUG-1 เอง · ผลอยู่ที่ [`test/BUG-HUNT.md`](../../test/BUG-HUNT.md)

## D1 · EXPLORATION (subagent Claude Code)

> I ran all 5 charters with `playwright-cli` 0.1.26 plus direct `curl` calls, reset before each charter, and wrote `EXPLORATION.md` in Thai. **I found no defect against REQUIREMENTS: 0 rows came out "ไม่ตรง".** Everything I found is a low-severity observation, except one medium item about how G4 should be read.
>
> Each charter took 2–7 minutes of real time, well under the 20-minute timebox, because I drove the browser with scripts rather than clicking by hand. The file says so.
>
> | Charter | Rows | Findings (severity) |
> |---|---|---|
> | CH-1 submit, G1–G3 | 19 | O-1 (ต่ำ) a PNG that is only the 8-byte signature plus garbage gets through G2, because only the header bytes are checked. What happens in GPU mode is untested. O-2 (ต่ำ) an empty filename is saved as `upload` with no warning. |
> | CH-2 R1–R4, G7 | 13 | O-3 (ต่ำ) mock filenames that are slightly off (space, uppercase, `m01`, `m0a`, text before the name, no `m`) silently get the default values and show `OK`. This matches assumption A-5, but a typo in a test filename can make a test pass when it shouldn't. O-4 (ต่ำ) a gross above 2^53−1 cents becomes `null`, so the item shows `INVALID`. |
> | CH-3 queue, retry, 429 | 12 | O-5 (กลาง) see below. O-6 (ต่ำ) one `poison` item flips both upstreams to `down` in `/telemetry` even though both containers are running. O-7 (ต่ำ) the 429 message on the page repeats "ลองใหม่ใน 60 วินาที" twice. |
> | CH-4 permissions | 14 | O-8 (ต่ำ, UX) a refused page sends you to `/login` with no reason given while you are still logged in. Nothing a role shouldn't do got through, by page or by API. |
> | CH-5 override, report, CSV | 16 | O-9 (ต่ำ) override reasons are capped at 500 code points; G8 doesn't mention a cap. O-10 (ต่ำ) overriding to the same status is accepted and adds a history row. O-11 (ต่ำ) `/report?date=<bad>` quietly shows today, while the API returns 400. |
>
> **O-5, the medium item.** After 5 urgent items ran with no normal items waiting, a normal item submitted next went ahead of a new urgent batch. Repro: pause the dispatcher → submit 5 urgent → resume → pause → submit 1 normal (X1), then 5 urgent → resume. The resulting order is `21–25` urgent, `26` X1, `27–31` urgent. That is correct if G4 is measured on `data-seq`, but G4 can also be read the other way. Someone needs to decide which reading is right before a test asserts it.
>
> Checked and passing at the boundaries:
> - G4 order 4:1 matches exactly.
> - `fail2` and `poison` each made exactly 3 NGINX calls per item.
> - With `mock-ai-1` stopped, 20 of 20 items finished non-`ERROR`.
> - `Retry-After` was 60, 120 and 240 as expected.
> - Two concurrency runs at P=190 (10 and 20 parallel requests) both ended at P=200.
> - The 10-code-point Thai reason `ทดสอบเหตุผ` (it looks like 9 characters) was accepted and the 9-code-point one refused.
> - Overriding an INVALID item to OK gave exactly 80.0, not red.
> - The downloaded CSV matches `report-row`.
>
> **Files:**
> - `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\EXPLORATION.md`
> - `D:\chanwanich\cwn-id21\repos\cwn-id21-track-b\hw\test\evidence\exploration\CH-1…CH-5\`: 2.2 MB, PNG/TXT only, each file under 300 KB, with a full `cmdlog.txt` per charter. I checked them for secrets and found none.
> - Originals are in `/workspace/clone-b/explore/` in the container.
>
> **What I couldn't do or skipped:**
> - No 79.95 rounding case (it needs about 2,000 items) and no Bangkok-midnight case (it needs the clock moved).
> - No GPU mode, so O-1's GPU behaviour is a hypothesis.
> - CH-5's bulk data went in through the API, not the page.
> - My first double-click-save attempt used a broken selector of my own; I re-ran it and noted this in the log.
>
> **Side effects:**
> - I stopped and restarted `mock-ai-1` twice. The stack is healthy now.
> - I added helper scripts `p`, `api`, `sub`, `ovr` and `login` to `/usr/local/bin` in the container, and created `.playwright/cli.config.json` under `explore/` because the default `chrome` channel wasn't installed there.
> - No app code or `.env` was touched, nothing was committed, and I didn't open any of the forbidden files.
