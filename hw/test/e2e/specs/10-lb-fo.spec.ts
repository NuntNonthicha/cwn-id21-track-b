/** §4.10 — load balance and failover in mock mode. */
import { execFileSync } from 'node:child_process';
import { test, expect, type Page } from '@playwright/test';
import { APP_DIR, BASE, LOGIN, nginxLinesSince, RESET, SUBMIT, TAG, WAIT_FINAL } from '../helpers';
import { OKF, seq } from '../files';

async function upstreams(page: Page) {
  await LOGIN(page, 'admin1');
  await page.goto(`${BASE}/telemetry`);
  return page.locator('[data-testid=upstream-row]').evaluateAll((els) =>
    els.map((e) => ({ upstream: e.getAttribute('data-upstream'), state: e.getAttribute('data-state'), count: Number(e.getAttribute('data-count')) })),
  );
}

test('TC-LB-1 30 รายการกระจาย 2 upstream (แบบ V15)', async ({ page, request }) => {
  const files = seq(`${OKF}lb`, 1, 30, 2);
  await RESET(request);
  const t0 = Date.now() / 1000;
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, files)).status).toBe(201);
  await WAIT_FINAL(page, files, 60);
  const up = await upstreams(page);
  test.info().annotations.push({ type: 'telemetry', description: JSON.stringify(up) });
  expect.soft(up.length, 'upstream-row').toBe(2);
  for (const u of up) {
    expect.soft(u.count, `${u.upstream} count`).toBeGreaterThan(0);
    expect.soft(u.state, `${u.upstream} state`).toBe('up');
  }
  expect.soft(up.reduce((s, u) => s + u.count, 0), 'sum data-count').toBe(30);
  const lines = nginxLinesSince(t0);
  const addrs = new Set(lines.filter((l) => l.uri === '/v1/chat/completions').map((l) => l.upstream));
  test.info().annotations.push({ type: 'nginx upstream_addr', description: [...addrs].join(' · ') });
  expect.soft(addrs.size, 'distinct $upstream_addr').toBe(2);
  for (const l of lines) expect.soft(l.line.endsWith(TAG), l.line).toBe(true);
});

test('TC-FO-1 หยุด mock-ai-1 แล้วส่ง 20 ไม่มี ERROR (แบบ V16)', async ({ page, request }) => {
  const files = seq(`${OKF}fo`, 1, 20, 2);
  const compose = (...args: string[]) => execFileSync('docker', ['compose', ...args], { cwd: APP_DIR, stdio: 'pipe' }).toString();
  await RESET(request);
  try {
    compose('stop', 'mock-ai-1');
    await page.goto(`${BASE}/login`);
    await page.waitForTimeout(10_000);
    await LOGIN(page, 'staff1');
    expect((await SUBMIT(page, files)).status).toBe(201);
    try {
      await WAIT_FINAL(page, files, 60);
    } catch (e) {
      // record the failure, then keep watching up to 180 s more to see the eventual statuses (diagnostic only)
      expect.soft(String(e), 'WAIT_FINAL(60)').toBe('');
      await WAIT_FINAL(page, files, 180).catch(() => {});
    }
    const st = await page.locator('[data-testid=result-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-status')));
    const at = await page.locator('[data-testid=result-row]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-item')?.slice(-8)}:${e.getAttribute('data-status')}/${e.getAttribute('data-attempts')}`));
    test.info().annotations.push({ type: 'rows', description: at.join(' ') });
    expect.soft(st, '20 rows OK').toEqual(Array(20).fill('OK'));
    const up = await upstreams(page);
    test.info().annotations.push({ type: 'telemetry', description: JSON.stringify(up) });
    expect.soft(up.filter((u) => u.state === 'down').length, 'down rows').toBe(1);
    expect.soft(up.filter((u) => u.state === 'up').length, 'up rows').toBe(1);
  } finally {
    compose('start', 'mock-ai-1'); // teardown always restarts the upstream
  }
});
