import { canViewReport } from '@/lib/permissions';
import { reportToCsv } from '@/lib/rules';
import { error, requireUser } from '../../_lib/http';
import { loadReport, reportDate } from '../../_lib/queries';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/report/csv?date= → CSV with G11 columns date,unit,total,ok,warn,alert,invalid,error,ok_rate. */
export async function GET(req: Request) {
  const g = await requireUser(canViewReport);
  if (!g.ok) return g.response;
  const date = reportDate(req);
  if (!date) return error(400, 'date ต้องเป็นรูปแบบ YYYY-MM-DD');
  const csv = reportToCsv(await loadReport(date));
  return new Response(csv, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="report-${date}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
