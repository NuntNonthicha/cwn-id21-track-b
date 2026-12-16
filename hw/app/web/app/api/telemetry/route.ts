import { canViewTelemetry } from '@/lib/permissions';
import { json, requireUser } from '../_lib/http';
import { loadTelemetry } from '../_lib/queries';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/telemetry → {pending, urgent_pending, dispatcher_paused, upstreams[{upstream, state, count}]} (admin only). */
export async function GET() {
  const g = await requireUser(canViewTelemetry);
  if (!g.ok) return g.response;
  return json(await loadTelemetry());
}
