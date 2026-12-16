import { pool } from '@/lib/db';
import { json } from '../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/health → 200 {"status":"ok"} when the DB answers (DESIGN §4 part 1), else 503. */
export async function GET() {
  try {
    await pool.query('SELECT 1');
    return json({ status: 'ok' });
  } catch (e) {
    return json({ status: 'error', error: e instanceof Error ? e.message : String(e) }, 503);
  }
}
