/** §4.6 — G6 queue ceiling (429 + Retry-After) and /telemetry pending count. */
import { test, expect, type Page } from '@playwright/test';
import { BASE, COUNT, FILL200, LOGIN, RESET, RESUME, SUBMIT, WAIT_FINAL } from '../helpers';
import { OKF, seq } from '../files';

async function pending(page: Page): Promise<string> {
  await LOGIN(page, 'admin1');
  await page.goto(`${BASE}/telemetry`);
  return ((await page.getByTestId('telemetry-pending').textContent()) ?? '').trim();
}

test('TC-G6-1 P + n = 199 และ 200 รับ · P นับทั้ง U1 และ U2', async ({ page, request }) => {
  await RESET(request);
  await FILL200(page, request); // asserts every batch = 201, incl. P+n = 199 and 200
  expect(await pending(page)).toBe('200');
  expect(await COUNT(page, 'reviewer1')).toBe(200);
});

test('TC-G6-2 P + n = 201 · 208 · 209 → 429 + Retry-After', async ({ page, request }) => {
  await RESET(request);
  await FILL200(page, request);
  await LOGIN(page, 'staff1');
  const r1 = await SUBMIT(page, [`${OKF}r201.jpg`]);
  expect.soft([r1.status, r1.retryAfter], '① P+n=201').toEqual([429, '60']);
  await expect(page.getByTestId('submit-error')).toBeVisible();
  const r2 = await SUBMIT(page, seq(`${OKF}s`, 1, 8, 2));
  expect.soft([r2.status, r2.retryAfter], '② P+n=208').toEqual([429, '60']);
  const r3 = await SUBMIT(page, seq(`${OKF}t`, 1, 9, 2));
  expect.soft([r3.status, r3.retryAfter], '③ P+n=209').toEqual([429, '120']);
  expect(await COUNT(page, 'reviewer1'), '④').toBe(200);
});

test('TC-G6-3 ชุดด่วนไม่ถูกนับและไม่ถูกปฏิเสธที่ P = 200', async ({ page, request }) => {
  await RESET(request);
  await FILL200(page, request);
  await LOGIN(page, 'staff1');
  const u = seq(`${OKF}u`, 1, 5, 2);
  expect((await SUBMIT(page, u, true)).status, '① urgent 5 at P=200').toBe(201);
  await page.goto(`${BASE}/results`);
  for (const f of u) expect.soft(await page.locator(`[data-testid=result-row][data-item="${f}"]`).getAttribute('data-urgent'), f).toBe('true');
  expect(await pending(page), '② pending excludes urgent').toBe('200');
  await RESUME(request);
  await LOGIN(page, 'reviewer1');
  const all = [...seq(`${OKF}p`, 1, 120, 3), ...seq(`${OKF}q`, 1, 80, 3), ...u];
  await WAIT_FINAL(page, all, 120);
  expect(await pending(page), '③ pending after drain').toBe('0');
});
