/**
 * BUG_MODE=1 changes exactly the 3 rules in BUGS-SECRET.md, only at the "equal" point.
 * Uses explicit { bugMode } so this file passes in both BUG_MODE=0 and BUG_MODE=1 runs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, checkCapacity, checkBatchSize, checkFileSize, checkUrgent, checkOverrideReason, okRateTenths, isRed, type Answer } from '../rules.ts';

const a = (net_c: number, vat_c: number, gross_c: number | null, m = 0): Answer => ({
  invoice_no: m >= 1 ? null : 'X', invoice_date: m >= 2 ? null : 'X', seller: m >= 3 ? null : 'X', client: m >= 4 ? null : 'X',
  net_c, vat_c, gross_c,
});
const both = (f: (bugMode: boolean) => unknown) => [f(false), f(true)];

test('BUG-01 R1: only D = 1 changes (OK → ALERT)', () => {
  assert.deepEqual(both((b) => classify(a(10000, 700, 10700), { bugMode: b }).status), ['OK', 'OK']);
  assert.deepEqual(both((b) => classify(a(10000, 700, 10701), { bugMode: b }).status), ['OK', 'ALERT']);
  assert.deepEqual(both((b) => classify(a(10000, 700, 10702), { bugMode: b }).status), ['ALERT', 'ALERT']);
});

test('BUG-02 R2: only gross_c = 1,000,000 changes (WARN → OK)', () => {
  assert.deepEqual(both((b) => classify(a(934579, 65420, 999999), { bugMode: b }).status), ['OK', 'OK']);
  assert.deepEqual(both((b) => classify(a(934579, 65421, 1000000), { bugMode: b }).status), ['WARN', 'OK']);
  assert.deepEqual(both((b) => classify(a(934579, 65422, 1000001), { bugMode: b }).status), ['WARN', 'WARN']);
  // TC-PRI-1 still ALERT via R3
  assert.deepEqual(both((b) => classify(a(934579, 65421, 1000000, 2), { bugMode: b }).status), ['ALERT', 'ALERT']);
});

test('BUG-03 G6: only P + n = 200 changes (accept → 429 Retry-After 60)', () => {
  assert.deepEqual(both((b) => checkCapacity(198, 1, false, { bugMode: b })), [{ ok: true }, { ok: true }]);
  const [ok200, bug200] = both((b) => checkCapacity(199, 1, false, { bugMode: b })) as ReturnType<typeof checkCapacity>[];
  assert.deepEqual(ok200, { ok: true });
  assert.equal(!bug200.ok && bug200.retryAfter, 60);
  for (const b of [false, true]) {
    const r = checkCapacity(200, 1, false, { bugMode: b });
    assert.equal(!r.ok && r.retryAfter, 60);
    assert.deepEqual(checkCapacity(200, 5, true, { bugMode: b }), { ok: true });
  }
});

test('BUG_MODE=1 leaves R3, R4, G1–G3, G8–G10 untouched', () => {
  for (const b of [false, true]) {
    assert.deepEqual([0, 1, 2].map((m) => classify(a(10000, 700, 10700, m), { bugMode: b }).status), ['OK', 'WARN', 'ALERT']);
    assert.deepEqual([null, 1, 2].map((g) => classify(a(g ?? 0, 0, g), { bugMode: b }).status), ['INVALID', 'OK', 'OK']);
    assert.equal(classify(a(0, 0, 0), { bugMode: b }).status, 'INVALID');
  }
  // rules without a bugMode switch at all
  assert.deepEqual([0, 30, 31].map((n) => checkBatchSize(n).ok), [false, true, false]);
  assert.deepEqual([5_242_879, 5_242_880, 5_242_881].map((s) => checkFileSize(s).ok), [true, true, false]);
  assert.deepEqual([4, 5, 6].map((n) => checkUrgent(n, true).ok), [true, true, false]);
  assert.deepEqual(['123456789', '1234567890'].map((r) => checkOverrideReason(r).ok), [false, true]);
  assert.deepEqual([okRateTenths(107, 27, 0), okRateTenths(4, 1, 0)].map(isRed), [true, false]);
});
