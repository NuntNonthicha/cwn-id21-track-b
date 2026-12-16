# web/dispatcher — Outbox Dispatcher (B06)

DESIGN.md §2 (API contract) · §3.2 G4 · §3.3 G5 · §3.4 telemetry. Tables: `items` (outbox), `system_state`, `telemetry` (= UPSTREAM_STATS).

| File | Purpose |
|---|---|
| `g4.ts` | `decideG4()` 4:1 rule (pure) · `simulateG4()` |
| `g5.ts` | `statusAfterFailure()` / `canAttempt()` (max 3) · `interpretCompletion()` → rules.ts (`parseModelContent`, `computeConfPct`, `classify`) |
| `ai-client.ts` | `callAi()` POST `{AI_BASE_URL}/v1/chat/completions`, `Authorization: Bearer AI_API_KEY`, `X-Item-Id/Filename/Attempt`, 60 s AbortController, reads `X-Upstream` / `X-Request-Id` |
| `telemetry.ts` | `parseUpstreamAddr()` (failover lists) · `upstreamStates()` up/down per §3.4 |
| `dispatcher.ts` | `pickNext()` (advisory lock 4201 + `FOR UPDATE SKIP LOCKED`, retries first, then G4, `last_dispatch_seq` → `dispatch_seq`) · `processItem()` · `Dispatcher` (4 workers) · `startDispatcher()` · `setDispatcherPaused()` · `resetDispatcherState()` · `recoverStale()` |

## Wiring (other blocks)

```ts
// instrumentation.ts (nodejs runtime), after ensureSchema():
const { startDispatcher } = await import('./dispatcher');
await startDispatcher();                       // idempotent singleton, uses pool from lib/db

// POST /api/test/dispatcher {paused}
await setDispatcherPaused(pool, paused);       // same lock as pick → no pick in flight after return
// POST /api/test/reset (inside the transaction that deletes items/batches/overrides)
await resetDispatcherState(client);            // paused=false, urgent_streak=0, last_dispatch_seq=0, telemetry counters 0
// /telemetry
upstreamStates((await pool.query('SELECT * FROM telemetry ORDER BY upstream')).rows)
```

Env: `AI_BASE_URL` `AI_API_KEY` `AI_MODEL` · optional `AI_TIMEOUT_MS` (default 60000), `DISPATCHER_WORKERS` (4), `UPLOAD_DIR` (base for relative `file_path`).

## Tests

```bash
bash web/dispatcher/__tests__/run.sh                # unit: G4, G5, telemetry, AI client
INTEGRATION=1 bash web/dispatcher/__tests__/run.sh  # + real PostgreSQL in a throwaway container (V9, V10, SKIP LOCKED, timeout)
```
