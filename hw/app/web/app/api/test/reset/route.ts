/**
 * POST /api/test/reset (ENABLE_TEST_API=1 + X-Test-Key, else 403) — DESIGN §4 part 3:
 * clears items, results, override history and reports (they are computed from items), keeps accounts and sessions ·
 * resets upstream counters · dispatcher_paused=false · urgent_streak=0 · last_dispatch_seq=0 (data-seq restarts at 1).
 * Takes the same advisory lock as the Dispatcher pick step (4201) so no pick runs half-way through the reset.
 */
import { readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { pool } from '@/lib/db';
import { error, json, testApiAllowed } from '../../_lib/http';
import { uploadDir } from '../../_lib/uploads';
import { resetDispatcherState } from '@/dispatcher';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Upstream rows kept after reset (one per configured upstream, DESIGN §3.4). */
function seedUpstreams(): string[] {
  return (process.env.TELEMETRY_UPSTREAMS || 'mock-ai-0:8080,mock-ai-1:8080')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function POST(req: Request) {
  if (!testApiAllowed(req)) return error(403, 'forbidden');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(4201)');
    await client.query('TRUNCATE overrides, items, batches');
    await client.query('ALTER SEQUENCE items_enqueue_order_seq RESTART WITH 1');
    await client.query('ALTER SEQUENCE items_dispatch_seq RESTART WITH 1');
    const seeds = seedUpstreams();
    await client.query('DELETE FROM telemetry WHERE NOT (upstream = ANY($1::text[]))', [seeds]);
    await client.query(
      `INSERT INTO telemetry (upstream) SELECT unnest($1::text[])
       ON CONFLICT (upstream) DO UPDATE SET response_count = 0, last_ok = NULL, last_response_at = NULL`,
      [seeds],
    );
    await resetDispatcherState(client);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    return error(500, `reset failed: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    client.release();
  }
  // best effort: remove uploaded images (rows referencing them are gone)
  try {
    const dir = uploadDir();
    for (const name of await readdir(dir)) await rm(path.join(dir, name), { recursive: true, force: true });
  } catch {
    /* upload dir may not exist yet */
  }
  return json({ ok: true, dispatcher_paused: false, urgent_streak: 0, last_dispatch_seq: 0 });
}
