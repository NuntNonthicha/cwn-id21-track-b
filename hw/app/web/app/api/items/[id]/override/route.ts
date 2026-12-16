/**
 * Override (G8 · G12 · FR-09)
 *   POST /api/items/:id/override  body {status | new_status, reason}
 *     no session → 401 · not reviewer → 403 · bad status / reason < 10 code points → 422 · unknown item → 404
 *     item not final yet (QUEUED / PROCESSING) → 409
 *     ok → 200: items.status = new status · original_status, answer and raw are never touched ·
 *     history row in `overrides` (prev_status, new_status, reason, overridden_by, created_at)
 *   GET  /api/items/:id/override → {history} (reviewer only)
 */
import { pool } from '@/lib/db';
import { canOverride } from '@/lib/permissions';
import { validateOverride } from '@/lib/rules';
import { error, json, readBody, requireUser } from '../../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REASON = 500; // matches the CHECK on overrides.reason

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const user = g.value;
  const { id } = await ctx.params;
  const body = await readBody(req);
  const newStatus = body.status ?? body.new_status;
  const v = validateOverride(user.role, newStatus, body.reason);
  if (!v.ok) return error(v.rule === 'G12' ? 403 : 422, v.message, { rule: v.rule });
  const reason = String(body.reason).trim();
  if ([...reason].length > MAX_REASON) return error(422, `เหตุผลยาวได้ไม่เกิน ${MAX_REASON} ตัวอักษร`, { rule: 'G8' });
  if (!UUID_RE.test(id)) return error(404, 'ไม่พบรายการ');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{ status: string; original_status: string | null }>(
      `SELECT status, original_status FROM items WHERE id = $1 FOR UPDATE`,
      [id],
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return error(404, 'ไม่พบรายการ');
    }
    const prev = rows[0].status;
    if (prev === 'QUEUED' || prev === 'PROCESSING') {
      await client.query('ROLLBACK');
      return error(409, 'รายการยังประมวลผลไม่เสร็จ แก้ผลไม่ได้');
    }
    const ins = await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO overrides (item_id, prev_status, new_status, reason, overridden_by)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
      [id, prev, newStatus, reason, user.id],
    );
    await client.query(`UPDATE items SET status = $2 WHERE id = $1`, [id, newStatus]);
    await client.query('COMMIT');
    return json({
      id,
      status: newStatus,
      original_status: rows[0].original_status,
      override: {
        id: ins.rows[0].id,
        prev_status: prev,
        new_status: newStatus,
        reason,
        by: user.username,
        at: new Date(ins.rows[0].created_at).toISOString(),
      },
    });
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    return error(500, `แก้ผลไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    client.release();
  }
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireUser(canOverride);
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return error(404, 'ไม่พบรายการ');
  const { rows } = await pool.query(
    `SELECT o.id, o.prev_status, o.new_status, o.reason, a.username AS by, o.created_at AS at
       FROM overrides o JOIN accounts a ON a.id = o.overridden_by
      WHERE o.item_id = $1 ORDER BY o.created_at DESC, o.id DESC`,
    [id],
  );
  return json({ history: rows });
}
