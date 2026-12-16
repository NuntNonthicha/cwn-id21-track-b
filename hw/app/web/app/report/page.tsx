import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { canViewReport } from '@/lib/permissions';
import { bangkokDate } from '@/lib/rules';
import { loadReport } from '@/app/api/_lib/queries';
import AppShell from '../_components/AppShell';
import ReportDatePicker from './ReportDatePicker';

export const dynamic = 'force-dynamic';

function validDate(raw: unknown): string | null {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return Number.isNaN(Date.parse(`${raw}T00:00:00Z`)) ? null : raw;
}

/**
 * /report — reviewer1 only (G12). Defaults to today in Asia/Bangkok.
 * One `report-row` per unit · ok_rate per G9 · red when < 80.0 (G10) · CSV (G11) from the same loadReport().
 */
export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getSessionUser();
  if (!user || !canViewReport(user)) redirect('/login');
  const sp = await searchParams;
  const date = validDate(sp.date) ?? bangkokDate();
  const rows = await loadReport(date);

  return (
    <AppShell user={user}>
      <section className="if-card">
        <h1>รายงานรายวัน</h1>
        <div className="if-row" style={{ marginBottom: 12 }}>
          <ReportDatePicker date={date} />
          <a className="if-btn secondary" href={`/api/report/csv?date=${date}`} download={`report-${date}.csv`} data-testid="report-export-csv">
            ส่งออก CSV
          </a>
        </div>
        <div className="if-table-wrap">
          <table className="if-table" data-testid="report-table">
            <thead>
              <tr>
                <th>แผนก</th>
                <th>ทั้งหมด</th>
                <th>OK</th>
                <th>WARN</th>
                <th>ALERT</th>
                <th>INVALID</th>
                <th>ERROR</th>
                <th>อัตราปกติ (%)</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.unit}
                  className={r.alert_flag === 'red' ? 'rate-red' : undefined}
                  data-testid="report-row"
                  data-date={r.date}
                  data-unit={r.unit}
                  data-ok-rate={r.ok_rate}
                  data-alert={r.alert_flag}
                  data-total={String(r.total)}
                  data-n-ok={String(r.ok)}
                  data-n-warn={String(r.warn)}
                  data-n-alert={String(r.alert)}
                  data-n-invalid={String(r.invalid)}
                  data-n-error={String(r.error)}
                >
                  <td>{r.unit}</td>
                  <td className="num">{r.total}</td>
                  <td className="num">{r.ok}</td>
                  <td className="num">{r.warn}</td>
                  <td className="num">{r.alert}</td>
                  <td className="num">{r.invalid}</td>
                  <td className="num">{r.error}</td>
                  <td className="num rate">{r.ok_rate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="if-muted">
          อัตราปกติ = OK ÷ (OK + WARN + ALERT) × 100 ปัดทศนิยม 1 ตำแหน่ง (ไม่นับ INVALID และ ERROR) · ตัวหารเป็น 0 แสดง NA · ต่ำกว่า 80.0 แสดงสีแดง
        </p>
      </section>
    </AppShell>
  );
}
