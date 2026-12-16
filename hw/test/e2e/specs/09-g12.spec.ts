/** §4.9 — G12 permissions */
import { test, expect } from '@playwright/test';
import { API, BASE, COUNT, expectDenied, LOGIN, RESET, SUBMIT, WAIT_FINAL } from '../helpers';
import { makeFiles, OKF } from '../files';
import fs from 'node:fs';

test('TC-G12-1 ผู้ส่งงานเห็นเฉพาะแผนกตน · ผู้ตรวจทานเห็นทุกแผนก', async ({ page, request }) => {
  const a1 = `${OKF}a1.jpg`, b2 = `${OKF}b2.jpg`;
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, [a1])).status).toBe(201);
  await LOGIN(page, 'staff2');
  expect((await SUBMIT(page, [b2])).status).toBe(201);
  await LOGIN(page, 'reviewer1');
  await WAIT_FINAL(page, [a1, b2]);
  const view = async () =>
    page.locator('[data-testid=result-row]').evaluateAll((els) => els.map((e) => `${e.getAttribute('data-item')}|${e.getAttribute('data-unit')}`).sort());
  expect.soft(await COUNT(page, 'staff2'), 'staff2 rows').toBe(1);
  expect.soft(await view(), 'staff2').toEqual([`${b2}|U2`]);
  expect.soft(await COUNT(page, 'staff1'), 'staff1 rows').toBe(1);
  expect.soft(await view(), 'staff1').toEqual([`${a1}|U1`]);
  expect.soft(await COUNT(page, 'reviewer1'), 'reviewer1 rows').toBe(2);
  expect.soft(await view(), 'reviewer1').toEqual([`${a1}|U1`, `${b2}|U2`]);
  expect(await page.getByTestId('override-open').count(), 'override-open').toBe(2);
});

test('TC-G12-2 ผู้ส่งงานเปิด /report และ /telemetry ไม่ได้', async ({ page }) => {
  for (const u of ['staff1', 'staff2']) {
    await LOGIN(page, u);
    for (const p of ['/report', '/telemetry']) {
      await expectDenied(page, p);
      expect.soft(await page.getByTestId('report-row').count(), `${u} ${p} report-row`).toBe(0);
      expect.soft(await page.getByTestId('telemetry-pending').count(), `${u} ${p} telemetry-pending`).toBe(0);
    }
  }
});

test('TC-G12-3 ผู้ดูแลระบบดู /telemetry อย่างเดียว · ผู้ตรวจทานส่งงานไม่ได้', async ({ page, request }) => {
  await RESET(request);
  await LOGIN(page, 'admin1');
  const r = await page.goto(`${BASE}/telemetry`);
  expect.soft(r?.status(), '① /telemetry').toBe(200);
  await expect(page.getByTestId('telemetry-pending')).toBeVisible();
  expect.soft(await page.getByTestId('upstream-row').count(), '① upstream-row').toBe(2);
  for (const p of ['/submit', '/results', '/report']) await expectDenied(page, p);
  const [file] = makeFiles([`${OKF}ad.jpg`]);
  for (const u of ['admin1', 'reviewer1']) {
    const api = await API(u);
    const res = await api.post('/api/batches', {
      multipart: { files: { name: `${OKF}ad.jpg`, mimeType: 'image/jpeg', buffer: fs.readFileSync(file) }, urgent: 'false' },
    });
    expect.soft(res.status(), `API(${u}) POST /api/batches`).toBe(403);
    await api.dispose();
  }
  expect(await COUNT(page, 'reviewer1'), '⑤').toBe(0);
});
