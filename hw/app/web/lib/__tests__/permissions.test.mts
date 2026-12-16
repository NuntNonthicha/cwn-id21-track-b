/** G12 permissions (TEST-DATA §3 G12 · DESIGN V14). Run: node --no-warnings --test web/lib/__tests__/ */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  TEST_ACCOUNTS, canSubmit, submitUnit, visibleUnits, canViewItem, canOverride, canViewReport,
  canViewTelemetry, canAccessPage, landingPage,
} from '../permissions.ts';

const [staff1, staff2, reviewer1, admin1] = TEST_ACCOUNTS;
const PAGES = ['/submit', '/results', '/report', '/telemetry'];
const allowed = (u: (typeof TEST_ACCOUNTS)[number] | null) => PAGES.filter((p) => canAccessPage(u, p));

test('page access per account', () => {
  assert.deepEqual(allowed(staff1), ['/submit', '/results']);
  assert.deepEqual(allowed(staff2), ['/submit', '/results']);
  assert.deepEqual(allowed(reviewer1), ['/results', '/report']);
  assert.deepEqual(allowed(admin1), ['/telemetry']);
  assert.deepEqual(allowed(null), []); // wrong password / no session → /login
  assert.equal(canAccessPage(null, '/login'), true);
  assert.equal(canAccessPage(staff1, '/telemetry/'), false);
});

test('staff see only their own unit · reviewer sees all · admin none', () => {
  assert.deepEqual(visibleUnits(staff1), ['U1']);
  assert.deepEqual(visibleUnits(staff2), ['U2']);
  assert.equal(canViewItem(staff2, 'U1'), false);
  assert.equal(canViewItem(staff1, 'U1'), true);
  assert.deepEqual(visibleUnits(reviewer1), ['U1', 'U2']);
  assert.deepEqual(visibleUnits(admin1), []);
});

test('submit / override / report / telemetry', () => {
  assert.equal(canSubmit(staff1), true);
  assert.equal(submitUnit(staff2), 'U2');
  assert.equal(canSubmit(reviewer1), false);
  assert.equal(canSubmit(admin1), false);
  assert.equal(submitUnit(admin1), null);
  assert.deepEqual([staff1, staff2, reviewer1, admin1].map(canOverride), [false, false, true, false]);
  assert.deepEqual([staff1, staff2, reviewer1, admin1].map(canViewReport), [false, false, true, false]);
  assert.deepEqual([staff1, staff2, reviewer1, admin1].map(canViewTelemetry), [false, false, false, true]);
  assert.deepEqual([staff1, reviewer1, admin1, null].map(landingPage), ['/submit', '/results', '/telemetry', '/login']);
});
