import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { canOverride, canViewResults, visibleUnits } from '@/lib/permissions';
import { listResults } from '@/app/api/_lib/queries';
import AppShell from '../_components/AppShell';
import AutoRefresh from '../_components/AutoRefresh';
import { bkkTime, dollars, text } from '../_components/format';
import { OverrideOpenButton, OverrideProvider } from './OverrideDialog';

export const dynamic = 'force-dynamic';

/**
 * /results — staff see their own unit, reviewer1 sees every unit (G12) · admin → /login.
 * One page, no paging (≥ 300 rows), newest first. `override-open` on every row for reviewer1 only.
 */
export default async function ResultsPage() {
  const user = await getSessionUser();
  if (!user || !canViewResults(user)) redirect('/login');
  const units = visibleUnits(user);
  const items = await listResults(units);
  const reviewer = canOverride(user);
  const inProgress = items.some((i) => i.status === 'QUEUED' || i.status === 'PROCESSING');

  const table = (
    <div className="if-table-wrap">
      <table className="if-table" data-testid="result-table">
        <thead>
          <tr>
            <th>ไฟล์</th>
            <th>แผนก</th>
            <th>ด่วน</th>
            <th>สถานะ</th>
            <th>สถานะเดิม</th>
            <th>เลขที่</th>
            <th>วันที่</th>
            <th>ผู้ขาย</th>
            <th>ผู้ซื้อ</th>
            <th>ยอดก่อนภาษี</th>
            <th>ภาษี</th>
            <th>ยอดรวม</th>
            <th>M</th>
            <th>D</th>
            <th>conf_pct</th>
            <th>seq</th>
            <th>ครั้ง</th>
            <th>upstream</th>
            <th>request id</th>
            <th>ส่งเมื่อ</th>
            {reviewer && <th>แก้ผล</th>}
          </tr>
        </thead>
        <tbody>
          {items.map((it) => {
            return (
              <tr
                key={it.id}
                data-testid="result-row"
                data-id={it.id}
                data-batch={it.batch_id}
                data-item={it.file_name}
                data-unit={it.unit}
                data-urgent={it.urgent ? 'true' : 'false'}
                data-status={it.status}
                data-original-status={it.original_status ?? ''}
                data-seq={it.seq === null ? '' : String(it.seq)}
                data-attempts={String(it.attempts)}
                data-upstream={it.upstream ?? ''}
                data-request-id={it.request_id ?? ''}
                data-conf-pct={it.conf_pct === null ? '' : String(it.conf_pct)}
                data-m={it.m === null ? '' : String(it.m)}
                data-d={it.d === null ? '' : String(it.d)}
              >
                <td title={it.error_message ?? undefined}>{it.file_name}</td>
                <td>{it.unit}</td>
                <td>{it.urgent ? 'ด่วน' : '—'}</td>
                <td>
                  <span className={`badge badge-${it.status}`}>{it.status}</span>
                  {it.override && (
                    <div className="if-muted" title={`${it.override.by} · ${bkkTime(it.override.at)}`}>
                      แก้จาก {it.override.prev_status}: {it.override.reason}
                    </div>
                  )}
                </td>
                <td>{text(it.original_status)}</td>
                <td>{text(it.invoice_no)}</td>
                <td>{text(it.invoice_date)}</td>
                <td>{text(it.seller)}</td>
                <td>{text(it.client)}</td>
                <td className="num">{dollars(it.net_c)}</td>
                <td className="num">{dollars(it.vat_c)}</td>
                <td className="num">{dollars(it.gross_c)}</td>
                <td className="num">{text(it.m)}</td>
                <td className="num">{text(it.d)}</td>
                <td className="num">{it.conf_pct === null ? '—' : `${it.conf_pct}%`}</td>
                <td className="num">{text(it.seq)}</td>
                <td className="num">{it.attempts}</td>
                <td>{text(it.upstream)}</td>
                <td>{text(it.request_id)}</td>
                <td>{bkkTime(it.created_at)}</td>
                {reviewer && (
                  <td>
                    <OverrideOpenButton itemId={it.id} fileName={it.file_name} status={it.status} />
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <AppShell user={user}>
      <section className="if-card">
        <h1>ผลการอ่านใบแจ้งหนี้</h1>
        <p className="if-muted">
          แผนก {units.join(' · ')} · ทั้งหมด <b data-testid="result-count">{items.length}</b> รายการ
          {inProgress ? ' · กำลังประมวลผล (หน้านี้รีเฟรชเอง)' : ''}
        </p>
        {items.length === 0 && <p data-testid="result-empty">ยังไม่มีรายการ</p>}
        {reviewer ? <OverrideProvider>{table}</OverrideProvider> : table}
      </section>
      <AutoRefresh active={inProgress} ms={2000} />
    </AppShell>
  );
}
