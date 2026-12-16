import type { ReactNode } from 'react';
import type { AuthUser } from '@/lib/auth';
import { canSubmit, canViewReport, canViewResults, canViewTelemetry } from '@/lib/permissions';
import './ui.css';

const ROLE_LABEL: Record<AuthUser['role'], string> = { staff: 'ผู้ส่งงาน', reviewer: 'ผู้ตรวจทาน', admin: 'ผู้ดูแลระบบ' };

/** Page frame (block B08): logo + role-based navigation + logout. `build-stamp` is rendered by layout.tsx. */
export default function AppShell({ user, children }: { user: AuthUser; children: ReactNode }) {
  return (
    <>
      <header className="if-header">
        <a className="if-brand" href="/">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="InvoiceFlow" width={36} height={36} />
          InvoiceFlow
        </a>
        <nav className="if-nav" data-testid="nav">
          {canSubmit(user) && <a href="/submit" data-testid="nav-submit">ส่งงาน</a>}
          {canViewResults(user) && <a href="/results" data-testid="nav-results">ผล</a>}
          {canViewReport(user) && <a href="/report" data-testid="nav-report">รายงานรายวัน</a>}
          {canViewTelemetry(user) && <a href="/telemetry" data-testid="nav-telemetry">สถานะระบบ</a>}
        </nav>
        <div className="if-user">
          <span data-testid="current-user" data-role={user.role} data-unit={user.unit ?? ''}>
            {user.username} · {ROLE_LABEL[user.role]}
            {user.unit ? ` · ${user.unit}` : ''}
          </span>
          <form action="/api/auth/logout" method="post">
            <button type="submit" className="secondary" data-testid="logout">ออกจากระบบ</button>
          </form>
        </div>
      </header>
      <main className="if-main">{children}</main>
    </>
  );
}
