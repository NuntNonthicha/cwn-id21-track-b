/** G5 — 3 attempts then ERROR (REQUIREMENTS G5 · DESIGN §2.4–2.5, §3.3) + hand-off to rules.ts. */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { statusAfterFailure, canAttempt, interpretCompletion, MAX_ATTEMPTS, AI_TIMEOUT_MS } from '../g5.ts';

function completion(content: unknown, logprobs: unknown = undefined): string {
  const choice: Record<string, unknown> = { index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' };
  if (logprobs !== undefined) choice.logprobs = logprobs;
  return JSON.stringify({ id: 'x', choices: [choice] });
}
/** Like mock-ai: whole gross value in one token with logprob ln(0.905). */
function mockLike(obj: Record<string, unknown>): string {
  const content = JSON.stringify(obj);
  const m = /"gross":(".*?"|null)/.exec(content)!;
  const start = m.index + '"gross":'.length;
  const end = start + m[1].length;
  return completion(content, {
    content: [
      { token: content.slice(0, start), logprob: 0 },
      { token: content.slice(start, end), logprob: -0.0998233 },
      { token: content.slice(end), logprob: 0 },
    ],
  });
}
const GOOD = { invoice_no: '1', invoice_date: 'd', seller: 's', client: 'c', net: '$ 100,00', vat: '$ 7,00', gross: '$ 107,00' };

describe('G5 attempt counting', () => {
  test('constants: 3 attempts, 60 s timeout', () => {
    assert.equal(MAX_ATTEMPTS, 3);
    assert.equal(AI_TIMEOUT_MS, 60_000);
  });
  test('fail #1 and #2 → back to QUEUED; fail #3 → ERROR', () => {
    assert.equal(statusAfterFailure(1), 'QUEUED');
    assert.equal(statusAfterFailure(2), 'QUEUED');
    assert.equal(statusAfterFailure(3), 'ERROR');
  });
  test('no 4th attempt', () => {
    assert.equal(canAttempt(0), true);
    assert.equal(canAttempt(2), true);
    assert.equal(canAttempt(3), false);
  });
  test('fail2 pattern: 2 failures then success → final result normal, attempts = 3', () => {
    let attempts = 0;
    let status: string = 'QUEUED';
    const responses: Array<[number, string]> = [[500, '{"error":{}}'], [500, '{"error":{}}'], [200, mockLike(GOOD)]];
    while (status === 'QUEUED' && canAttempt(attempts)) {
      attempts++;
      const [code, body] = responses[attempts - 1];
      const o = interpretCompletion(code, body);
      status = o.ok ? o.status : statusAfterFailure(attempts);
    }
    assert.equal(status, 'OK');
    assert.equal(attempts, 3);
  });
  test('poison pattern: 500 every time → ERROR after exactly 3 sends', () => {
    let attempts = 0;
    let sends = 0;
    let status: string = 'QUEUED';
    while (status === 'QUEUED' && canAttempt(attempts)) {
      attempts++;
      sends++;
      const o = interpretCompletion(500, 'boom');
      status = o.ok ? o.status : statusAfterFailure(attempts);
    }
    assert.equal(status, 'ERROR');
    assert.equal(sends, 3);
    assert.equal(attempts, 3);
  });
});

describe('G5 what counts as a failed attempt', () => {
  for (const code of [401, 500, 502, 503, 504]) {
    test(`HTTP ${code} → failed`, () => {
      const o = interpretCompletion(code, '{}');
      assert.equal(o.ok, false);
      if (!o.ok) assert.match(o.error, new RegExp(`HTTP ${code}`));
    });
  }
  test('timeout / connection error (no response) → failed', () => {
    assert.equal(interpretCompletion(null, null, 'timeout > 60 s').ok, false);
    assert.equal(interpretCompletion(null, null, 'connection failed: ECONNREFUSED').ok, false);
    assert.equal(interpretCompletion(200, mockLike(GOOD), 'timeout > 60 s').ok, false, 'body cut by timeout');
  });
  test('200 but body not JSON → failed', () => {
    assert.equal(interpretCompletion(200, '<html>').ok, false);
  });
  test('200 but content not JSON / not an object → failed', () => {
    assert.equal(interpretCompletion(200, completion('not json', { content: [{ token: 'x', logprob: 0 }] })).ok, false);
    assert.equal(interpretCompletion(200, completion('[1,2]', { content: [{ token: 'x', logprob: 0 }] })).ok, false);
    assert.equal(interpretCompletion(200, JSON.stringify({ choices: [] })).ok, false);
  });
  test('200 without logprobs → failed (A-2)', () => {
    assert.equal(interpretCompletion(200, completion(JSON.stringify(GOOD))).ok, false);
    assert.equal(interpretCompletion(200, completion(JSON.stringify(GOOD), { content: [] })).ok, false);
  });
});

describe('success hands the answer to rules.ts', () => {
  test('mock-style answer → OK, conf 90, cents parsed', () => {
    const o = interpretCompletion(200, mockLike(GOOD));
    assert.equal(o.ok, true);
    if (!o.ok) return;
    assert.equal(o.status, 'OK');
    assert.equal(o.confPct, 90);
    assert.equal(o.answer.gross_c, 10700);
    assert.equal(o.m, 0);
    assert.equal(o.d, 0);
    assert.equal(o.rawText, JSON.stringify(GOOD));
    assert.equal(o.rawLogprobs.length, 3);
  });
  test('D = 2 → ALERT (R1) · gross null → INVALID (R4) · M = 1 → WARN (R3)', () => {
    const r1 = interpretCompletion(200, mockLike({ ...GOOD, gross: '$ 107,02' }));
    assert.ok(r1.ok && r1.status === 'ALERT');
    const r4 = interpretCompletion(200, mockLike({ ...GOOD, gross: null }));
    assert.ok(r4.ok && r4.status === 'INVALID');
    const r3 = interpretCompletion(200, mockLike({ ...GOOD, seller: null }));
    assert.ok(r3.ok && r3.status === 'WARN' && r3.m === 1);
  });
});
