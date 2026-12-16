import { visibleUnits } from '@/lib/permissions';
import { error, json, requireUser } from '../../_lib/http';
import { listResults } from '../../_lib/queries';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/items/:id → {item} · item outside the user's units → 404 (G12, no existence leak). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const g = await requireUser((u) => visibleUnits(u).length > 0);
  if (!g.ok) return g.response;
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return error(404, 'ไม่พบรายการ');
  const [item] = await listResults(visibleUnits(g.value), { itemId: id });
  if (!item) return error(404, 'ไม่พบรายการ');
  return json({ item });
}
