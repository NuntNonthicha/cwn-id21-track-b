/** §4.3 — G1 · G2 · G3 (atomic batch) */
import { test, expect } from '@playwright/test';
import { API, BASE, COUNT, LOGIN, PAUSE, RESET, SUBMIT, WAIT_FINAL } from '../helpers';
import { OKF, seq } from '../files';

test('TC-G1-1 ชุด 30 รายการรับ และเสร็จใน 60 วินาที', async ({ page, request }) => {
  const files = seq(`${OKF}g`, 1, 30, 3);
  await RESET(request);
  await LOGIN(page, 'staff1');
  const t0 = Date.now();
  expect((await SUBMIT(page, files)).status).toBe(201);
  await WAIT_FINAL(page, files, 60);
  const secs = (Date.now() - t0) / 1000;
  test.info().annotations.push({ type: 'measured', description: `30 items final in ${secs.toFixed(1)} s` });
  expect(secs).toBeLessThanOrEqual(60);
  const rows = page.locator('[data-testid=result-row]');
  await expect(rows).toHaveCount(30);
  expect(await rows.evaluateAll((els) => els.filter((e) => e.getAttribute('data-status') === 'OK').length)).toBe(30);
});

test('TC-G1-2 ชุด 31 รายการปฏิเสธทั้งชุด', async ({ page, request }) => {
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, seq(`${OKF}g`, 1, 31, 3))).status).toBe(422);
  await expect(page.getByTestId('submit-error')).toBeVisible();
  expect(await COUNT(page, 'reviewer1')).toBe(0);
});

test('TC-G1-3 ชุด 0 รายการปฏิเสธ', async ({ page, request }) => {
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, [])).status, 'UI submit with no file').toBe(422);
  await expect(page.getByTestId('submit-error')).toBeVisible();
  const api = await API('staff1');
  const r = await api.post('/api/batches', { multipart: { urgent: 'false' } });
  expect(r.status(), 'API multipart without files').toBe(422);
  await api.dispose();
  expect(await COUNT(page, 'reviewer1')).toBe(0);
});

test('TC-G2-1 ไฟล์ 5,242,879 และ 5,242,880 ไบต์รับ', async ({ page, request }) => {
  const a = [`${OKF}s5242879.png`, `${OKF}x.jpg`];
  const b = [`${OKF}s5242880.png`, `${OKF}y.jpg`];
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, a)).status, 'batch A (5,242,879 B)').toBe(201);
  expect((await SUBMIT(page, b)).status, 'batch B (5,242,880 B)').toBe(201);
  await WAIT_FINAL(page, [...a, ...b]);
  const rows = page.locator('[data-testid=result-row]');
  await expect(rows).toHaveCount(4);
  expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute('data-status')))).toEqual(['OK', 'OK', 'OK', 'OK']);
});

test('TC-G2-2 ไฟล์ 5,242,881 ไบต์ (เกิน 1 ไบต์) ปฏิเสธทั้งชุด', async ({ page, request }) => {
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, [`${OKF}s5242881.png`, `${OKF}z.jpg`])).status).toBe(422);
  await expect(page.getByTestId('submit-error')).toBeVisible();
  expect(await COUNT(page, 'reviewer1')).toBe(0);
});

test('TC-G2-3 ตรวจ magic bytes ไม่ดูแค่นามสกุล', async ({ page, request }) => {
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, [`${OKF}fake.jpg`, `${OKF}x.jpg`])).status, '① fake.jpg').toBe(422);
  await expect(page.getByTestId('submit-error')).toBeVisible();
  expect((await SUBMIT(page, [`${OKF}doc.pdf`, `${OKF}x.jpg`])).status, '② real PDF').toBe(422);
  await expect(page.getByTestId('submit-error')).toBeVisible();
  expect(await COUNT(page, 'reviewer1')).toBe(0);
});

test('TC-G3-1 ด่วน 4 และ 5 รายการรับ · data-urgent ถูก', async ({ page, request }) => {
  await RESET(request);
  await PAUSE(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, seq(`${OKF}u`, 1, 4, 1), true)).status, 'urgent 4').toBe(201);
  expect((await SUBMIT(page, seq(`${OKF}v`, 1, 5, 1), true)).status, 'urgent 5').toBe(201);
  await page.goto(`${BASE}/results`);
  const rows = page.locator('[data-testid=result-row]');
  await expect(rows).toHaveCount(9);
  const got = await rows.evaluateAll((els) => els.map((e) => [e.getAttribute('data-urgent'), e.getAttribute('data-status'), e.getAttribute('data-seq')].join('|')));
  expect(got).toEqual(Array(9).fill('true|QUEUED|'));
});

test('TC-G3-2 ด่วน 6 รายการปฏิเสธทั้งชุด', async ({ page, request }) => {
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, seq(`${OKF}u`, 1, 6, 1), true)).status).toBe(422);
  await expect(page.getByTestId('submit-error')).toBeVisible();
  expect(await COUNT(page, 'reviewer1')).toBe(0);
});

