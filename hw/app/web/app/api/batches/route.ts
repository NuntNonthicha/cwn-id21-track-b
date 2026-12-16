/**
 * POST /api/batches — atomic batch submit (DESIGN §3.1 · FR-03).
 *
 * multipart/form-data: `files` (1–30 images; `file` also accepted) + `urgent` (true/1/on).
 * 1. G12: staff only; unit comes from the session, never from the client → else 403.
 * 2. G1 · G2 · G3 before any transaction → 422 {error, rule}, nothing saved.
 * 3. Files written to disk, then BEGIN; LOCK TABLE items; count P; G6 → 429 + Retry-After (ROLLBACK, files removed).
 * 4. INSERT batches + items (QUEUED, attempts 0, dispatch_seq NULL, enqueue_order in file order) → COMMIT → 201.
 */
import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pool } from '@/lib/db';
import { checkBatchSize, checkCapacity, detectImageType, validateBatch, type UploadedFile } from '@/lib/batch';
import { canSubmit, submitUnit } from '@/lib/permissions';
import { error, json, requireUser, truthy } from '../_lib/http';
import { uploadDir } from '../_lib/uploads';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(req: Request) {
  const g = await requireUser(canSubmit);
  if (!g.ok) return g.response;
  const user = g.value;
  const unit = submitUnit(user)!;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return error(400, 'ต้องส่งแบบ multipart/form-data');
  }
  const files = [...form.getAll('files'), ...form.getAll('file')].filter((v): v is File => typeof v === 'object' && v !== null && 'arrayBuffer' in v);
  const urgent = truthy(form.get('urgent'));

  // ── Step 1: G1 · G2 · G3 (atomic: first violation rejects the whole batch) ──
  const g1 = checkBatchSize(files.length);
  if (!g1.ok) return error(422, g1.message, { rule: g1.rule });
  const uploaded: UploadedFile[] = [];
  for (const f of files) {
    const head = new Uint8Array(await f.slice(0, 16).arrayBuffer());
    uploaded.push({ name: f.name || 'upload', size: f.size, head });
  }
  const v = validateBatch(uploaded, urgent);
  if (!v.ok) return error(422, v.message, { rule: v.rule });

  // ── Write files (after step 1) ──
  const batchId = randomUUID();
  const dir = path.join(uploadDir(), batchId);
  const stored: { name: string; filePath: string; size: number }[] = [];
  try {
    await mkdir(dir, { recursive: true });
    for (let i = 0; i < files.length; i++) {
      const ext = detectImageType(uploaded[i].head) === 'png' ? 'png' : 'jpg';
      const filePath = path.join(dir, `${String(i + 1).padStart(2, '0')}.${ext}`);
      await writeFile(filePath, Buffer.from(await files[i].arrayBuffer()));
      stored.push({ name: uploaded[i].name, filePath, size: uploaded[i].size });
    }
  } catch (e) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
    return error(500, `บันทึกไฟล์ไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
  }

  // ── Step 2: transaction with G6 ──
  const client = await pool.connect();
  let committed = false;
  try {
    await client.query('BEGIN');
    await client.query('LOCK TABLE items IN SHARE ROW EXCLUSIVE MODE');
    const { rows } = await client.query<{ p: number }>(
      `SELECT count(*)::int AS p FROM items WHERE urgent = false AND status IN ('QUEUED','PROCESSING')`,
    );
    const p = rows[0].p;
    const cap = checkCapacity(p, files.length, urgent);
    if (!cap.ok) {
      await client.query('ROLLBACK');
      await rm(dir, { recursive: true, force: true }).catch(() => {});
      return error(429, cap.message, { rule: 'G6', retry_after: cap.retryAfter, pending: p }, { 'Retry-After': String(cap.retryAfter) });
    }
    await client.query(`INSERT INTO batches (id, submitted_by, unit, urgent, item_count) VALUES ($1, $2, $3, $4, $5)`, [
      batchId,
      user.id,
      unit,
      urgent,
      files.length,
    ]);
    const items: { id: string; file_name: string; enqueue_order: string }[] = [];
    for (const s of stored) {
      // one INSERT per file so enqueue_order follows the file order exactly
      const r = await client.query<{ id: string; file_name: string; enqueue_order: string }>(
        `INSERT INTO items (batch_id, unit, urgent, file_name, file_path, size_bytes)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, file_name, enqueue_order`,
        [batchId, unit, urgent, s.name, s.filePath, s.size],
      );
      items.push(r.rows[0]);
    }
    await client.query('COMMIT');
    committed = true;
    return json(
      {
        batch_id: batchId,
        unit,
        urgent,
        item_count: items.length,
        items: items.map((it) => ({ id: it.id, file_name: it.file_name, status: 'QUEUED' })),
      },
      201,
    );
  } catch (e) {
    if (!committed) {
      await client.query('ROLLBACK').catch(() => {});
      await rm(dir, { recursive: true, force: true }).catch(() => {});
    }
    return error(500, `บันทึกชุดไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    client.release();
  }
}
