# InvoiceFlow e2e (D4) — Playwright

Implements `hw/test/TEST-PLAN.md` (57 test cases). One shared database → `workers: 1`, fully serial; every test starts with `RESET`.

| File | What |
|---|---|
| `playwright.config.ts` | serial, video on (960 × 600), reporters list + JSON + HTML into `out/` |
| `helpers.ts` | shared steps §3: `RESET` `PAUSE` `RESUME` `LOGIN` `SUBMIT` `WAIT_FINAL` `ROW` `COUNT` `API` `FILL200`, NGINX log reader |
| `files.ts` | test-file generator (TEST-DATA §5): real 64 × 64 JPG/PNG, exact-byte PNG via `tEXt`, `fake.jpg`, PDF — written at runtime to `.files/` |
| `specs/*.spec.ts` | the test cases; every title starts with its `TC-…` id |
| `gif.mjs` | videos → `hw/evidence/gif/TC-<id>.gif` (10 fps · 960 px · ≤ 3 MB · ≤ 20 s), HTML-report visit for unit-level/skipped tests; prints stats |

## Run

App up first (`cd hw/app && cp .env.example .env && docker compose up -d --build`, `/api/health` = 200). Needs Node 22, `ffmpeg`, Docker CLI (TC-FO-1 stops/starts `mock-ai-1`).

```bash
cd hw/test/e2e
npm install && npx playwright install chromium
npx playwright test                 # full suite → out/results.json, out/playwright-report/, out/test-results/*/video.webm
node gif.mjs out ../../evidence/gif # GIFs + size/duration check (exit 1 if a limit is exceeded)
```

Env: `BASE_URL` (default `http://127.0.0.1:3430`) · `APP_DIR` (default `../../app`, compose project + `logs/nginx_access.log`) · `TEST_KEY` · `E2E_OUT` (default `out`).

- `TC-BUG-1` is skipped unless `RUN_BUGHUNT=1` (phase D5: flips `BUG_MODE` in `hw/app/.env`, reruns `--grep "TC-(R[1-4]|PRI|G[3-6])-"`, results in `hw/test/evidence/bughunt/`, always restores `BUG_MODE=0`).
- `TC-ML-1` is skipped while `hw/results/train/*.json` / `hw/results/serving/summary.json` do not exist (phases M/C); `ML_RESULTS=1` forces it.
