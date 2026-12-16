import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { canViewTelemetry } from '@/lib/permissions';
import { loadTelemetry } from '@/app/api/_lib/queries';
import AppShell from '../_components/AppShell';
import AutoRefresh from '../_components/AutoRefresh';
import { bkkTime } from '../_components/format';

export const dynamic = 'force-dynamic';

/**
 * /telemetry — admin1 only (G12); everyone else → /login.
 * `telemetry-pending` = normal (non-urgent) QUEUED + PROCESSING · one `upstream-row` per upstream (DESIGN §3.4).
 */
export default async function TelemetryPage() {
  const user = await getSessionUser();
  if (!user || !canViewTelemetry(user)) redirect('/login');
  const t = await loadTelemetry();

  return (
    <AppShell user={user}>
      <section className="if-card">
        <h1>สถานะระบบ</h1>
        <div className="if-row" style={{ gap: 32 }}>
          <div>
            <div className="if-muted">งานปกติค้างในคิว (QUEUED + PROCESSING)</div>
            <div className="if-stat" data-testid="telemetry-pending" data-value={String(t.pending)}>
              {t.pending}
            </div>
          </div>
          <div>
            <div className="if-muted">งานด่วนค้างในคิว</div>
            <div className="if-stat" data-testid="telemetry-urgent-pending">{t.urgent_pending}</div>
          </div>
          <div>
            <div className="if-muted">Dispatcher</div>
            <div className="if-stat" data-testid="telemetry-dispatcher" data-paused={t.dispatcher_paused ? 'true' : 'false'}>
              {t.dispatcher_paused ? 'หยุด' : 'ทำงาน'}
            </div>
          </div>
        </div>
      </section>
      <section className="if-card">
        <h2>Upstream</h2>
        <div className="if-table-wrap">
          <table className="if-table" data-testid="upstream-table">
            <thead>
              <tr>
                <th>upstream</th>
                <th>สถานะ</th>
                <th>จำนวนคำตอบ</th>
                <th>คำขอล่าสุด</th>
                <th>ตอบล่าสุดเมื่อ</th>
              </tr>
            </thead>
            <tbody>
              {t.upstreams.map((u) => (
                <tr key={u.upstream} data-testid="upstream-row" data-upstream={u.upstream} data-state={u.state} data-count={String(u.count)}>
                  <td>{u.upstream}</td>
                  <td>
                    <span className={`badge badge-${u.state}`}>{u.state}</span>
                  </td>
                  <td className="num">{u.count}</td>
                  <td>{u.last_ok === null ? '—' : u.last_ok ? 'สำเร็จ' : 'ล้มเหลว'}</td>
                  <td>{bkkTime(u.last_response_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {t.upstreams.length === 0 && <p className="if-muted">ยังไม่มีข้อมูล upstream</p>}
      </section>
      <AutoRefresh active ms={2000} />
    </AppShell>
  );
}
