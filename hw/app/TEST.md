# InvoiceFlow B12 integration and smoke results

Run on 2026-12-16 in `/workspace/plans/invoiceflow/app`.

## Integration wiring

- `docker compose up -d --build` completed successfully with web, PostgreSQL, NGINX and both mock upstreams running.
- PostgreSQL uses the isolated `invoiceflow_postgres_data` volume and initializes from `web/db/schema.sql` and `web/db/seed.sql`. This avoids reusing a pre-existing unrelated `app_postgres_data` volume.
- `GET http://127.0.0.1:3430/api/health`: **200**, 0.028 s.
- `GET http://127.0.0.1:8080/lb/health`: **200**.
- Build: Next.js production build completed successfully.

## Unit and database integration suites

- `bash web/lib/__tests__/run.sh`: **63 passed, 0 failed** (G1–G12 rule and helper cases, including R1–R4/G7 boundaries, G6 capacity, G8–G11 report behavior).
- `INTEGRATION=1 bash web/dispatcher/__tests__/run.sh`: **39 passed, 0 failed**. PostgreSQL integration covered pause/resume, G4 sequence, fail2/poison with exactly 3 attempts and no fourth request, timeout, concurrent picking, and reset.

## Mock NGINX end-to-end batch

Logged in as `staff1`, submitted one batch of **26 valid image files** through `/api/batches`, then polled `/api/results` until all 26 were final. The batch included all 19 section 1 R1–R4/G7/mock cases from `TEST-DATA.md`, TC-G5-1 through TC-G5-3, and four normal OK controls to reach 26 files. The duplicate filename used by TC-R1-1 and TC-R3-1 was submitted twice and checked by item ID.

| Expected status | Count | Result |
|---|---:|---|
| OK | 14 | Pass |
| WARN | 3 | Pass |
| ALERT | 6 | Pass |
| INVALID | 2 | Pass |
| ERROR | 1 | Pass |

- TC-G5-1 `ok`: `OK`, attempts **1**.
- TC-G5-2 `fail2`: `OK`, attempts **3**.
- TC-G5-3 `poison`: `ERROR`, attempts **3**.
- NGINX `/v1/chat/completions` access log recorded **30** requests for the batch (26 first attempts plus the expected four retries).
- Admin telemetry reported both mock backends with traffic: `172.19.0.2:8000` count 16 and `172.19.0.4:8000` count 14. The final request to one backend was the poison failure, so its current state was `down`.

## Notes

- The first smoke attempt exposed that B05's NGINX config uses the literal `<AI_API_KEY>` placeholder. Compose now substitutes it at container startup; the rerun passed through NGINX.
- This records the requested 26-item R/G5 smoke and the repository's full available unit/database suites. It does not claim browser-driven end-to-end execution of every G1–G12 workflow or the separate TEST-DATA failover batch.
