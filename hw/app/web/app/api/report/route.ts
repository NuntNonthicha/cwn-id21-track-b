import { canViewReport } from '@/lib/permissions';
import { error, json, requireUser } from '../_lib/http';
import { loadReport, reportDate } from '../_lib/queries';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/report?date= → {date, rows} (reviewer only · G9 · G10). */
export async function GET(req: Request) {
  const g = await requireUser(canViewReport);
  if (!g.ok) return g.response;
  const date = reportDate(req);
  if (!date) return error(400, 'date ต้องเป็นรูปแบบ YYYY-MM-DD');
  return json({ date, rows: await loadReport(date) });
}
