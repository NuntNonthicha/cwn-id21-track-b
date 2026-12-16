import { test, expect } from '@playwright/test';
import { BASE, COUNT, LOGIN, PASS, RESET, TAG, TEST_KEY } from '../helpers';


test('TC-SYS-1 Health และ Test API ต้องมีคีย์', async ({ page, request }) => {
  await page.goto(`${BASE}/api/health`); // visible in the video
  const h = await request.get(`${BASE}/api/health`);
  expect(h.status()).toBe(200);
  expect(await h.json()).toEqual({ status: 'ok' });
  expect((await request.post(`${BASE}/api/test/reset`)).status(), '② no key').toBe(403);
  expect((await request.post(`${BASE}/api/test/reset`, { headers: { 'X-Test-Key': 'wrong' } })).status(), '③ wrong key').toBe(403);
  expect(
    (await request.post(`${BASE}/api/test/dispatcher`, { headers: { 'X-Test-Key': 'wrong' }, data: { paused: true } })).status(),
    '④ dispatcher wrong key',
  ).toBe(403);
  expect((await request.post(`${BASE}/api/test/reset`, { headers: { 'X-Test-Key': TEST_KEY } })).status(), '⑤').toBe(200);
  expect(await COUNT(page, 'reviewer1'), '⑥').toBe(0);
});

test('TC-AUTH-1 ล็อกอินครบ 4 บัญชี และ build-stamp ทุกหน้า', async ({ page }) => {
  const stamps: Record<string, string> = {};
  await page.goto(`${BASE}/login`);
  stamps['/login'] = (await page.getByTestId('build-stamp').textContent()) ?? '';
  for (const u of ['staff1', 'staff2', 'reviewer1', 'admin1']) {
    await LOGIN(page, u);
    expect(new URL(page.url()).pathname, u).not.toBe('/login');
  }
  await LOGIN(page, 'staff1');
  await page.goto(`${BASE}/submit`);
  stamps['/submit'] = (await page.getByTestId('build-stamp').textContent()) ?? '';
  await LOGIN(page, 'reviewer1');
  for (const p of ['/results', '/report']) {
    await page.goto(`${BASE}${p}`);
    stamps[p] = (await page.getByTestId('build-stamp').textContent()) ?? '';
  }
  await LOGIN(page, 'admin1');
  await page.goto(`${BASE}/telemetry`);
  stamps['/telemetry'] = (await page.getByTestId('build-stamp').textContent()) ?? '';

  for (const [p, s] of Object.entries(stamps)) {
    expect.soft(s, `${p} tag`).toContain(TAG.slice(0, 7)); // "hw-21b-"
    expect.soft(s, `${p} mode`).toContain('mock');
    expect.soft(s, `${p} commit`).toMatch(/\b[0-9a-f]{7,12}\b/);
    const m = /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z?/.exec(s);
    expect.soft(m, `${p} UTC time`).not.toBeNull();
    if (m) {
      const iso = m[0].replace(' ', 'T') + (m[0].endsWith('Z') ? '' : 'Z');
      expect.soft(Math.abs(Date.parse(iso) - Date.now()) / 1000, `${p} clock skew (s)`).toBeLessThanOrEqual(300);
    }
  }
});

test('TC-AUTH-2 รหัสผิดเข้าไม่ได้ · ไม่มี session ถูกพากลับ', async ({ page }) => {
  for (const [u, pw] of [['staff1', 'Wrong-pass'], ['nobody', PASS]]) {
    await page.goto(`${BASE}/login`);
    await page.getByTestId('login-username').fill(u);
    await page.getByTestId('login-password').fill(pw);
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('login-error'), `${u}`).toBeVisible();
    expect(new URL(page.url()).pathname).toBe('/login');
    expect(await page.context().cookies(), `${u}: no session cookie`).toEqual([]);
  }
  for (const p of ['/results', '/submit']) {
    const r = await page.goto(`${BASE}${p}`);
    expect(new URL(page.url()).pathname === '/login' || r?.status() === 403, p).toBe(true);
  }
});
