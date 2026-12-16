import { landingPage } from '@/lib/permissions';
import { json, requireUser } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/auth/me → {user, landing} · not logged in → 401. */
export async function GET() {
  const g = await requireUser();
  if (!g.ok) return g.response;
  const u = g.value;
  return json({ user: { username: u.username, role: u.role, unit: u.unit }, landing: landingPage(u) });
}
