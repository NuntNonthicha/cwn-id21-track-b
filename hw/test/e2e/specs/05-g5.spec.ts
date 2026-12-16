/** §4.5 — G5 retries (e2e) and the unit-level timeout / broken-JSON case. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { APP_DIR, attrs, LOGIN, nginxLinesSince, RESET, rowCells, SUBMIT, TAG, WAIT_FINAL } from '../helpers';

test('TC-G5-1 ล้มเหลว 3 ครั้ง → ERROR ไม่มีครั้งที่ 4', async ({ page, request }) => {
  const f = 'n10000_v700_g10700_m0_poison.jpg';
  await RESET(request);
  const t0 = Date.now() / 1000;
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, [f])).status).toBe(201);
  await WAIT_FINAL(page, [f]);
  await page.waitForTimeout(5000);
  await page.reload();
  const a = await attrs(page, f, ['status', 'original-status', 'attempts']);
  expect.soft(a).toEqual({ status: 'ERROR', 'original-status': 'ERROR', attempts: '3' });
  const c = await rowCells(page, f);
  for (const k of ['เลขที่', 'วันที่', 'ผู้ขาย', 'ผู้ซื้อ', 'ยอดก่อนภาษี', 'ภาษี', 'ยอดรวม']) expect.soft(c[k], `${k} empty`).toBe('—');
  const lines = nginxLinesSince(t0);
  const fails = lines.filter((l) => l.method === 'POST' && l.uri === '/v1/chat/completions' && l.status === '500');
  test.info().annotations.push({ type: 'nginx', description: fails.map((l) => l.line).join('\n') });
  expect.soft(fails.length, 'POST /v1/chat/completions 500 lines since t0').toBe(3);
  for (const l of lines) expect.soft(l.line.endsWith(TAG), l.line).toBe(true);
});

test('TC-G5-2 ชุดผสม: ล้มเหลว 2 แล้วสำเร็จ · poison · รายการอื่นครบ (แบบ V10)', async ({ page, request }) => {
  const files = [
    'n10000_v700_g10700_m0_ok.jpg',
    'n10000_v700_g10700_m0_fail2.jpg',
    'n10000_v700_g10700_m0_poison.jpg',
    'n10000_v700_g10702_m0_x1.jpg',
    'n10000_v700_g10700_m1_x2.jpg',
  ];
  const want = [['OK', '1'], ['OK', '3'], ['ERROR', '3'], ['ALERT', '1'], ['WARN', '1']];
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, files)).status).toBe(201);
  await WAIT_FINAL(page, files);
  for (let i = 0; i < files.length; i++) {
    const a = await attrs(page, files[i], ['status', 'attempts']);
    expect.soft([a.status, a.attempts], files[i]).toEqual(want[i]);
  }
  const all = await page.locator('[data-testid=result-row]').evaluateAll((els) => els.map((e) => Number(e.getAttribute('data-attempts'))));
  expect(Math.max(...all)).toBeLessThanOrEqual(3);
});

// ── unit level: Playwright runner calls the Dispatcher functions directly (no web) ──
test('TC-G5-3 ระดับ unit: timeout 59/60/61 วินาที และ JSON เสีย', async () => {
  const web = path.join(APP_DIR, 'web');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { callAi } = require(path.join(web, 'dispatcher', 'ai-client.ts'));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { interpretCompletion, statusAfterFailure, canAttempt } = require(path.join(web, 'dispatcher', 'g5.ts'));

  const img = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'g5-')), 'x.jpg');
  fs.writeFileSync(img, Buffer.from([0xff, 0xd8, 0xff, 0xd9]));

  const GOOD = { invoice_no: '1', invoice_date: 'd', seller: 's', client: 'c', net: '$ 100,00', vat: '$ 7,00', gross: '$ 107,00' };
  const completion = (content: string, logprobs?: unknown) =>
    JSON.stringify({ id: 'x', choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop', ...(logprobs === undefined ? {} : { logprobs }) }] });
  const goodBody = completion(JSON.stringify(GOOD), { content: [{ token: JSON.stringify(GOOD), logprob: -0.0998233 }] });
  const brokenJson = completion('{"invoice_no": "1"', { content: [{ token: '{"invoice_no": "1"', logprob: 0 }] });
  const noLogprobs = completion(JSON.stringify(GOOD));

  /**
   * Simulated clock: replaces global setTimeout/clearTimeout while callAi runs. The stub "server" answers at
   * `delayMs` simulated ms; events due at the same instant fire in scheduling order (like Node: the abort timer
   * is armed before fetch is called, so a reply at exactly the timeout races the abort and the timer goes first).
   */
  async function attempt(delayMs: number, body: string) {
    let now = 0;
    let seqNo = 0;
    const events: Array<{ at: number; seq: number; fn: () => void; id: number }> = [];
    const realSet = globalThis.setTimeout;
    const realClear = globalThis.clearTimeout;
    // only the AI timeout timer (≥ 60 s) is simulated; every other timer in the worker keeps the real clock
    (globalThis as any).setTimeout = (fn: () => void, ms: number, ...rest: unknown[]) => {
      if (!(ms >= 60_000)) return (realSet as any)(fn, ms, ...rest); // the AI timeout timer (60 s limit, armed at limit + 1 ms)
      const id = ++seqNo;
      events.push({ at: now + ms, seq: id, fn, id });
      return id;
    };
    (globalThis as any).clearTimeout = (id: unknown) => {
      if (typeof id !== 'number') return realClear(id as any);
      const i = events.findIndex((e) => e.id === id);
      if (i >= 0) events.splice(i, 1);
    };
    let fetchCalled!: () => void;
    const called = new Promise<void>((r) => (fetchCalled = r));
    const fetchImpl = (_url: string, init: { signal: AbortSignal }) =>
      new Promise<Response>((resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        events.push({ at: now + delayMs, seq: ++seqNo, id: -seqNo, fn: () => resolve(new Response(body, { status: 200, headers: { 'x-upstream': 'stub:1', 'x-request-id': 'a'.repeat(32) } })) });
        fetchCalled();
      });
    try {
      const p = callAi({ itemId: 'i', fileName: 'x.jpg', filePath: img, attempt: 1 }, { baseUrl: 'http://stub', apiKey: 'k', model: 'm', timeoutMs: 60_000, fetchImpl });
      await called;
      while (events.length) {
        events.sort((a, b) => a.at - b.at || a.seq - b.seq);
        const e = events.shift()!;
        now = e.at;
        e.fn();
        await new Promise((r) => setImmediate(r));
      }
      return await p;
    } finally {
      globalThis.setTimeout = realSet;
      globalThis.clearTimeout = realClear;
    }
  }

  /** The G5 loop: up to 3 attempts, `script[i]` = [delay ms, body] of attempt i+1. */
  async function run(script: Array<[number, string]>) {
    let attempts = 0;
    let status = 'QUEUED';
    let outcome: any = null;
    while (status === 'QUEUED' && canAttempt(attempts)) {
      attempts++;
      const [delay, body] = script[Math.min(attempts, script.length) - 1];
      const r = await attempt(delay, body);
      outcome = interpretCompletion(r.httpStatus, r.bodyText, r.transportError);
      status = outcome.ok ? outcome.status : statusAfterFailure(attempts);
    }
    return { status, attempts, answer: outcome?.ok ? outcome.answer : null, outcome };
  }

  const fast: [number, string] = [100, goodBody];
  const r59 = await run([[59_000, goodBody]]);
  expect.soft([r59.status, r59.attempts], '① 59 s → success, attempts 1').toEqual(['OK', 1]);
  const r60 = await run([[60_000, goodBody], fast]);
  expect.soft([r60.status, r60.attempts], '① 60 s → success, attempts 1').toEqual(['OK', 1]);
  const r61 = await run([[61_000, goodBody], fast]);
  expect.soft([r61.status, r61.attempts], '① 61 s → failed, retried (attempts 2)').toEqual(['OK', 2]);
  const rJson = await run([[100, brokenJson]]);
  expect.soft([rJson.status, rJson.attempts, rJson.answer], '② broken JSON ×3').toEqual(['ERROR', 3, null]);
  const rNoLp = await run([[100, noLogprobs]]);
  expect.soft([rNoLp.status, rNoLp.attempts, rNoLp.answer], '③ no logprobs ×3').toEqual(['ERROR', 3, null]);
  test.info().annotations.push({
    type: 'measured',
    description: `59s=${r59.status}/${r59.attempts} 60s=${r60.status}/${r60.attempts} 61s=${r61.status}/${r61.attempts} json=${rJson.status}/${rJson.attempts} nologprobs=${rNoLp.status}/${rNoLp.attempts}`,
  });
});
