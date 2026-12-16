import { visibleUnits } from '@/lib/permissions';
import { error, json, requireUser } from '../_lib/http';
import { listResults } from '../_lib/queries';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/results[?batch_id=…] → {items} newest first, no paging.
 * G12: staff see their own unit only · reviewer sees U1 + U2 · admin → 403.
 */
export async function GET(req: Request) {
  const g = await requireUser((u) => visibleUnits(u).length > 0);
  if (!g.ok) return g.response;
  const batchId = new URL(req.url).searchParams.get('batch_id') ?? undefined;
  if (batchId && !UUID_RE.test(batchId)) return error(400, 'batch_id ไม่ถูกต้อง');
  const items = await listResults(visibleUnits(g.value), { batchId });
  return json({ count: items.length, items });
}
