/**
 * Outbox Dispatcher (DESIGN.md §3.2–3.4) — runs inside the `web` process.
 *
 *  - N workers (default 4). The pick step is serialized by pg_advisory_xact_lock(4201) in a short transaction and uses
 *    FOR UPDATE SKIP LOCKED; the HTTP step runs in parallel.
 *  - Pick order: (a) retries first (status QUEUED, dispatch_seq set) · (b) new rows by G4 4:1 (`decideG4`).
 *  - First pick: last_dispatch_seq += 1 → items.dispatch_seq (data-seq). Every pick: PROCESSING, attempts + 1.
 *  - G5: failure with attempts < 3 → QUEUED (keep dispatch_seq); attempts = 3 → ERROR, answer NULL. No 4th attempt.
 *  - Stores X-Upstream → x_upstream and X-Request-Id → request_id; updates `telemetry` on every HTTP response.
 *
 * Wiring: call `startDispatcher()` once from instrumentation.ts (nodejs runtime). Test API: `setDispatcherPaused()`,
 * `resetDispatcherState()`.
 */
import type { Pool, PoolClient } from 'pg';
import { decideG4 } from './g4';
import { interpretCompletion, statusAfterFailure, MAX_ATTEMPTS } from './g5';
import { callAi, aiConfigFromEnv, type AiConfig, type AiCallResult } from './ai-client';
import { parseUpstreamAddr, SQL_RECORD_RESPONSE, SQL_RECORD_SKIPPED } from './telemetry';

export const PICK_LOCK_KEY = 4201;

type Queryable = Pick<Pool, 'query'> | PoolClient;

export interface PickedItem {
  id: string;
  file_name: string;
  file_path: string;
  urgent: boolean;
  attempts: number;
  dispatch_seq: number;
  retry: boolean;
}

export interface DispatcherOptions {
  pool: Pool;
  ai?: Partial<AiConfig>;
  workers?: number;
  /** Sleep when the queue is empty or paused. */
  idleMs?: number;
  log?: (msg: string) => void;
}

const RETURNING = 'RETURNING id, file_name, file_path, urgent, attempts, dispatch_seq';

function toPicked(row: Record<string, unknown>, retry: boolean): PickedItem {
  return {
    id: String(row.id),
    file_name: String(row.file_name),
    file_path: String(row.file_path),
    urgent: Boolean(row.urgent),
    attempts: Number(row.attempts),
    dispatch_seq: Number(row.dispatch_seq),
    retry,
  };
}

async function readState(c: PoolClient, key: string): Promise<string | null> {
  const r = await c.query('SELECT value FROM system_state WHERE key = $1', [key]);
  return r.rows[0]?.value ?? null;
}

async function writeState(c: Queryable, key: string, value: string): Promise<void> {
  await c.query(
    `INSERT INTO system_state (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [key, value],
  );
}

/** Pick one item (or null when paused / nothing to do). One short transaction. */
export async function pickNext(pool: Pool): Promise<PickedItem | null> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock($1)', [PICK_LOCK_KEY]);

    if ((await readState(c, 'dispatcher_paused')) === 'true') {
      await c.query('COMMIT');
      return null;
    }

    // (a) retry rows first — not counted in G4, keep their dispatch_seq
    const retry = await c.query(
      `SELECT id FROM items
        WHERE status = 'QUEUED' AND dispatch_seq IS NOT NULL AND attempts < $1
        ORDER BY dispatch_seq
        FOR UPDATE SKIP LOCKED
        LIMIT 1`,
      [MAX_ATTEMPTS],
    );
    if (retry.rows.length > 0) {
      const u = await c.query(
        `UPDATE items SET status = 'PROCESSING', attempts = attempts + 1 WHERE id = $1 ${RETURNING}`,
        [retry.rows[0].id],
      );
      await c.query('COMMIT');
      return toPicked(u.rows[0], true);
    }

    // (b) new rows by G4
    const w = await c.query(
      `SELECT coalesce(bool_or(urgent), false) AS u, coalesce(bool_or(NOT urgent), false) AS n
         FROM items WHERE status = 'QUEUED' AND dispatch_seq IS NULL`,
    );
    const streak = Number((await readState(c, 'urgent_streak')) ?? '0') || 0;
    const d = decideG4({ urgentWaiting: w.rows[0].u, normalWaiting: w.rows[0].n, urgentStreak: streak });
    if (d.pick === null) {
      await c.query('COMMIT');
      return null;
    }
    const sel = await c.query(
      `SELECT id FROM items
        WHERE status = 'QUEUED' AND dispatch_seq IS NULL AND urgent = $1
        ORDER BY enqueue_order
        FOR UPDATE SKIP LOCKED
        LIMIT 1`,
      [d.pick === 'urgent'],
    );
    if (sel.rows.length === 0) {
      await c.query('COMMIT');
      return null;
    }
    const seq = await c.query(
      `INSERT INTO system_state (key, value) VALUES ('last_dispatch_seq', '1')
       ON CONFLICT (key) DO UPDATE SET value = ((system_state.value)::bigint + 1)::text
       RETURNING value`,
    );
    const u = await c.query(
      `UPDATE items SET status = 'PROCESSING', attempts = attempts + 1, dispatch_seq = $2 WHERE id = $1 ${RETURNING}`,
      [sel.rows[0].id, seq.rows[0].value],
    );
    await writeState(c, 'urgent_streak', String(d.nextStreak));
    await c.query('COMMIT');
    return toPicked(u.rows[0], false);
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

/** Update `telemetry` for one HTTP result (only when a response was received). */
export async function recordTelemetry(db: Queryable, r: Pick<AiCallResult, 'httpStatus' | 'upstream' | 'transportError'>): Promise<void> {
  if (r.httpStatus === null) return;
  const addrs = parseUpstreamAddr(r.upstream);
  if (addrs.length === 0) return; // e.g. 401 from NGINX itself: no upstream involved
  const last = addrs[addrs.length - 1];
  for (const a of addrs.slice(0, -1)) if (a !== last) await db.query(SQL_RECORD_SKIPPED, [a]);
  await db.query(SQL_RECORD_RESPONSE, [last, r.httpStatus === 200 && !r.transportError]);
}

export interface ProcessResult {
  status: string;
  attempts: number;
  error?: string;
}

/** Send one attempt for a picked item and write the outcome. */
export async function processItem(pool: Pool, item: PickedItem, ai: AiConfig): Promise<ProcessResult> {
  const r = await callAi({ itemId: item.id, fileName: item.file_name, filePath: item.file_path, attempt: item.attempts }, ai);
  const out = interpretCompletion(r.httpStatus, r.bodyText, r.transportError);

  await recordTelemetry(pool, r).catch(() => {});

  if (out.ok) {
    const a = out.answer;
    await pool.query(
      `UPDATE items SET
          status = $2::text, original_status = coalesce(original_status, $2::text),
          invoice_no = $3, invoice_date = $4, seller = $5, client = $6,
          net_c = $7, vat_c = $8, gross_c = $9,
          conf_pct = $10, m_missing = $11, d_diff = $12,
          raw_text = $13, raw_logprobs = $14::jsonb,
          x_upstream = $15, request_id = $16, error_message = NULL, completed_at = now()
        WHERE id = $1 AND status = 'PROCESSING'`,
      [
        item.id, out.status,
        a.invoice_no, a.invoice_date, a.seller, a.client,
        a.net_c, a.vat_c, a.gross_c,
        out.confPct, out.m, out.d,
        out.rawText, JSON.stringify(out.rawLogprobs),
        r.upstream, r.requestId,
      ],
    );
    return { status: out.status, attempts: item.attempts };
  }

  const next = statusAfterFailure(item.attempts);
  const msg = `attempt ${item.attempts}/${MAX_ATTEMPTS}: ${out.error}`;
  if (next === 'ERROR') {
    await pool.query(
      `UPDATE items SET
          status = 'ERROR', original_status = coalesce(original_status, 'ERROR'),
          invoice_no = NULL, invoice_date = NULL, seller = NULL, client = NULL,
          net_c = NULL, vat_c = NULL, gross_c = NULL, conf_pct = NULL, m_missing = NULL, d_diff = NULL,
          raw_text = NULL, raw_logprobs = NULL,
          x_upstream = coalesce($3, x_upstream), request_id = coalesce($4, request_id),
          error_message = $2, completed_at = now()
        WHERE id = $1 AND status = 'PROCESSING'`,
      [item.id, msg, r.upstream, r.requestId],
    );
  } else {
    await pool.query(
      `UPDATE items SET status = 'QUEUED',
          x_upstream = coalesce($3, x_upstream), request_id = coalesce($4, request_id), error_message = $2
        WHERE id = $1 AND status = 'PROCESSING'`,
      [item.id, msg, r.upstream, r.requestId],
    );
  }
  return { status: next, attempts: item.attempts, error: out.error };
}

/**
 * Rows left PROCESSING by a crash/restart: the attempt already counted. attempts < 3 → QUEUED (retry path),
 * attempts = 3 → ERROR. Only safe while no worker is running (called by start()).
 */
export async function recoverStale(db: Queryable): Promise<number> {
  const r = await db.query(
    `UPDATE items SET
        status = CASE WHEN attempts >= $1 THEN 'ERROR' ELSE 'QUEUED' END,
        original_status = CASE WHEN attempts >= $1 THEN coalesce(original_status, 'ERROR') ELSE original_status END,
        completed_at = CASE WHEN attempts >= $1 THEN now() ELSE completed_at END,
        error_message = 'interrupted by dispatcher restart'
      WHERE status = 'PROCESSING'`,
    [MAX_ATTEMPTS],
  );
  return r.rowCount ?? 0;
}

/** POST /api/test/dispatcher. Takes the pick lock, so no pick is mid-flight when it returns. */
export async function setDispatcherPaused(pool: Pool, paused: boolean): Promise<void> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock($1)', [PICK_LOCK_KEY]);
    await writeState(c, 'dispatcher_paused', paused ? 'true' : 'false');
    await c.query('COMMIT');
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

export async function isDispatcherPaused(db: Queryable): Promise<boolean> {
  const r = await db.query(`SELECT value FROM system_state WHERE key = 'dispatcher_paused'`);
  return r.rows[0]?.value === 'true';
}

/**
 * Dispatcher part of POST /api/test/reset: paused=false · urgent_streak=0 · last_dispatch_seq=0 · telemetry counters
 * cleared (rows kept). Pass the API's transaction client to run it inside the same transaction (items deleted there).
 */
export async function resetDispatcherState(db: Queryable): Promise<void> {
  await writeState(db, 'dispatcher_paused', 'false');
  await writeState(db, 'urgent_streak', '0');
  await writeState(db, 'last_dispatch_seq', '0');
  await db.query('UPDATE telemetry SET response_count = 0, last_ok = NULL, last_response_at = NULL');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Dispatcher {
  readonly pool: Pool;
  readonly ai: AiConfig;
  readonly workers: number;
  readonly idleMs: number;
  private log: (msg: string) => void;
  private running = false;
  private loops: Promise<void>[] = [];

  constructor(o: DispatcherOptions) {
    this.pool = o.pool;
    this.ai = { ...aiConfigFromEnv(), ...o.ai };
    this.workers = o.workers ?? (Number(process.env.DISPATCHER_WORKERS) || 4);
    this.idleMs = o.idleMs ?? 200;
    this.log = o.log ?? ((m) => console.log(`[dispatcher] ${m}`));
  }

  get isRunning(): boolean {
    return this.running;
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    // Schema may not exist yet on first boot: retry recovery until the DB is ready.
    for (;;) {
      try {
        const n = await recoverStale(this.pool);
        if (n) this.log(`recovered ${n} PROCESSING item(s)`);
        break;
      } catch (e) {
        if (!this.running) return;
        this.log(`waiting for database: ${(e as Error).message}`);
        await sleep(2000);
      }
    }
    for (let i = 0; i < this.workers; i++) this.loops.push(this.loop(i));
    this.log(`started ${this.workers} worker(s) → ${this.ai.baseUrl}`);
  }

  /** Stop picking; resolves after in-flight attempts are written. */
  async stop(): Promise<void> {
    this.running = false;
    await Promise.all(this.loops);
    this.loops = [];
  }

  private async loop(worker: number): Promise<void> {
    while (this.running) {
      let item: PickedItem | null = null;
      try {
        item = await pickNext(this.pool);
      } catch (e) {
        this.log(`w${worker} pick failed: ${(e as Error).message}`);
        await sleep(1000);
        continue;
      }
      if (!item) {
        await sleep(this.idleMs);
        continue;
      }
      try {
        const r = await processItem(this.pool, item, this.ai);
        if (r.error) this.log(`w${worker} seq=${item.dispatch_seq} ${item.file_name} → ${r.status} (${r.error})`);
      } catch (e) {
        // DB write failed: the row stays PROCESSING and is recovered on next start.
        this.log(`w${worker} seq=${item.dispatch_seq} ${item.file_name} write failed: ${(e as Error).message}`);
        await sleep(1000);
      }
    }
  }
}

const g = globalThis as typeof globalThis & { invoiceFlowDispatcher?: Dispatcher };

/** Start the singleton dispatcher (idempotent). Uses the shared pool from lib/db unless one is given. */
export async function startDispatcher(opts: Partial<DispatcherOptions> = {}): Promise<Dispatcher> {
  if (g.invoiceFlowDispatcher) return g.invoiceFlowDispatcher;
  const pool = opts.pool ?? (await import('../lib/db')).pool;
  const d = new Dispatcher({ ...opts, pool });
  g.invoiceFlowDispatcher = d;
  void d.start();
  return d;
}

export function getDispatcher(): Dispatcher | undefined {
  return g.invoiceFlowDispatcher;
}
