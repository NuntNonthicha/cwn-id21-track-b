/**
 * POST /api/test/dispatcher body {"paused": true|false} (ENABLE_TEST_API=1 + X-Test-Key, else 403)
 * Sets system_state.dispatcher_paused under the Dispatcher pick lock (4201), so once this returns no new item
 * is picked until it is resumed (items already PROCESSING finish normally).
 * GET returns the current state.
 */
import { pool } from '@/lib/db';
import { setDispatcherPaused } from '@/dispatcher';
import { error, json, readBody, testApiAllowed } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  if (!testApiAllowed(req)) return error(403, 'forbidden');
  const body = await readBody(req);
  const raw = body.paused;
  const paused = raw === true || raw === 'true' ? true : raw === false || raw === 'false' ? false : null;
  if (paused === null) return error(400, 'body ต้องเป็น {"paused": true} หรือ {"paused": false}');
  try {
    await setDispatcherPaused(pool, paused);
  } catch (e) {
    return error(500, `failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  return json({ ok: true, paused });
}

export async function GET(req: Request) {
  if (!testApiAllowed(req)) return error(403, 'forbidden');
  const { rows } = await pool.query<{ value: string }>(`SELECT value FROM system_state WHERE key = 'dispatcher_paused'`);
  return json({ paused: rows[0]?.value === 'true' });
}
