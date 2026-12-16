/**
 * G12 permissions (block B04) — pure functions shared by pages, API routes and the middleware.
 *
 *  - staff (staff1 → U1, staff2 → U2): submit and see results of their own unit only
 *  - reviewer (reviewer1): see every unit, override results, see the report
 *  - admin (admin1): /telemetry only
 * No permission → redirect to /login (pages) or HTTP 403 (API).
 */
import type { Role, Unit } from './rules';

export interface SessionUser {
  username: string;
  role: Role;
  /** U1 / U2 for staff · null for reviewer and admin */
  unit: Unit | null;
}

/** Seeded test accounts (DESIGN.md §4 part 2) — role/unit only; passwords live in the DB seed. */
export const TEST_ACCOUNTS: readonly SessionUser[] = [
  { username: 'staff1', role: 'staff', unit: 'U1' },
  { username: 'staff2', role: 'staff', unit: 'U2' },
  { username: 'reviewer1', role: 'reviewer', unit: null },
  { username: 'admin1', role: 'admin', unit: null },
];

type MaybeUser = SessionUser | null | undefined;

export function canSubmit(u: MaybeUser): boolean {
  return !!u && u.role === 'staff' && (u.unit === 'U1' || u.unit === 'U2');
}

/** Unit a staff member submits to — always taken from the session, never from the client. */
export function submitUnit(u: MaybeUser): Unit | null {
  return canSubmit(u) ? (u as SessionUser).unit : null;
}

/** Units whose items the user may see on /results. */
export function visibleUnits(u: MaybeUser): Unit[] {
  if (!u) return [];
  if (u.role === 'reviewer') return ['U1', 'U2'];
  if (u.role === 'staff' && u.unit) return [u.unit];
  return [];
}

export function canViewResults(u: MaybeUser): boolean {
  return visibleUnits(u).length > 0;
}

export function canViewItem(u: MaybeUser, itemUnit: Unit): boolean {
  return visibleUnits(u).includes(itemUnit);
}

export function canOverride(u: MaybeUser): boolean {
  return !!u && u.role === 'reviewer';
}

export function canViewReport(u: MaybeUser): boolean {
  return !!u && u.role === 'reviewer';
}

export function canViewTelemetry(u: MaybeUser): boolean {
  return !!u && u.role === 'admin';
}

/** Page access by path (for middleware / server components). /login is public. */
export function canAccessPage(u: MaybeUser, pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/login') return true;
  if (!u) return false;
  if (p === '/submit' || p.startsWith('/submit/')) return canSubmit(u);
  if (p === '/results' || p.startsWith('/results/')) return canViewResults(u);
  if (p === '/report' || p.startsWith('/report/')) return canViewReport(u);
  if (p === '/telemetry' || p.startsWith('/telemetry/')) return canViewTelemetry(u);
  if (p === '/') return true; // home redirects to the user's landing page
  return false;
}

/** Where to send a user after login (or when hitting `/`). */
export function landingPage(u: MaybeUser): string {
  if (!u) return '/login';
  if (u.role === 'admin') return '/telemetry';
  if (u.role === 'reviewer') return '/results';
  return '/submit';
}
