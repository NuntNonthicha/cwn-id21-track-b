/** §4.8 — G9 ok_rate · G10 red · G11 CSV */
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, type Page, type APIRequestContext } from '@playwright/test';
import { APP_DIR, bangkokToday, BASE, LOGIN, RESET, ROW, SUBMIT, WAIT_FINAL } from '../helpers';
import { OKF, WARNF, seq } from '../files';

async function report(page: Page, unit = 'U1') {
  await LOGIN(page, 'reviewer1');
  await page.goto(`${BASE}/report`);
  const row = page.locator(`[data-testid=report-row][data-unit="${unit}"]`);
  const g = async (n: string) => row.getAttribute(`data-${n}`);
  return {
    rate: await g('ok-rate'), alert: await g('alert'), total: await g('total'),
    ok: await g('n-ok'), warn: await g('n-warn'), alertN: await g('n-alert'), invalid: await g('n-invalid'), error: await g('n-error'),
  };
}

async function sendAll(page: Page, names: string[]) {
  await LOGIN(page, 'staff1');
  for (let i = 0; i < names.length; i += 30) expect((await SUBMIT(page, names.slice(i, i + 30))).status).toBe(201);
  await WAIT_FINAL(page, names, 120);
}

test('TC-G9-1 NA → 100.0 → 50.0 · ไม่นับ INVALID ERROR · เปิดเป็นวันนี้', async ({ page, request }) => {
  await RESET(request);
  await sendAll(page, ['n0_v0_g0_m0_s1.jpg', `${OKF}poison.jpg`]);
  const r1 = await report(page);
  expect.soft(await page.getByTestId('report-date').inputValue(), 'report-date').toBe(bangkokToday());
  expect.soft(await page.getByTestId('report-row').count(), 'report rows').toBe(2);
  expect.soft([r1.rate, r1.alert, r1.total, r1.invalid, r1.error], '①').toEqual(['NA', 'none', '2', '1', '1']);
  await sendAll(page, [`${OKF}s2.jpg`]);
  const r2 = await report(page);
  expect.soft([r2.rate, r2.alert, r2.total], '②').toEqual(['100.0', 'none', '3']);
  await sendAll(page, [`${WARNF}s3.jpg`]);
  const r3 = await report(page);
  expect.soft([r3.rate, r3.alert, r3.total], '③').toEqual(['50.0', 'red', '4']);
  const u2 = await report(page, 'U2');
  expect.soft([u2.rate, u2.alert, u2.total], 'U2').toEqual(['NA', 'none', '0']);
});

test('TC-G9-2 ระดับ unit: ปัดครึ่งขึ้นที่ 79.94 · 79.95 · 79.96', async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { okRateText } = require(path.join(APP_DIR, 'web', 'lib', 'rules.ts'));
  const got = [[7994, 2006, 0], [7995, 2005, 0], [7996, 2004, 0], [0, 0, 0]].map(([o, w, a]) => okRateText(o, w, a));
  test.info().annotations.push({ type: 'measured', description: JSON.stringify(got) });
  expect(got).toEqual(['79.9', '80.0', '80.0', 'NA']);
});

async function rateCase(page: Page, request: APIRequestContext, ok: number, warn: number) {
  await RESET(request);
  await sendAll(page, [...seq(`${OKF}k`, 1, ok, 3), ...seq(`${WARNF}w`, 1, warn, 2)]);
  return report(page);
}

test('TC-G10-1 79.9 (ต่ำกว่าเกณฑ์ 0.1) → แดง', async ({ page, request }) => {
  const r = await rateCase(page, request, 107, 27);
  expect([r.rate, r.alert, r.total, r.ok, r.warn]).toEqual(['79.9', 'red', '134', '107', '27']);
});

test('TC-G10-2 80.0 → ไม่แดง · แก้ผลแล้วเปลี่ยนเป็น 60.0 แดง', async ({ page, request }) => {
  const r1 = await rateCase(page, request, 4, 1);
  expect.soft([r1.rate, r1.alert, r1.total], '①').toEqual(['80.0', 'none', '5']);
  await page.goto(`${BASE}/results`);
  await ROW(page, `${OKF}k001.jpg`).getByTestId('override-open').click();
  await page.getByTestId('override-status').selectOption('WARN');
  await page.getByTestId('override-reason').fill('ตรวจต้นฉบับแล้ว ยอดผิด');
  await page.getByTestId('override-submit').click();
  await expect(page.getByTestId('override-dialog')).toHaveCount(0);
  const r3 = await report(page);
  expect([r3.rate, r3.alert, r3.total, r3.ok, r3.warn], '③').toEqual(['60.0', 'red', '5', '3', '2']);
});

test('TC-G10-3 80.1 → ไม่แดง', async ({ page, request }) => {
  const r = await rateCase(page, request, 109, 27);
  expect([r.rate, r.alert, r.total]).toEqual(['80.1', 'none', '136']);
});

test('TC-G11-1 CSV คอลัมน์ตามลำดับ และตัวเลขตรง report-row', async ({ page, request }) => {
  await RESET(request);
  const u1 = [`${OKF}c1.jpg`, `${WARNF}c2.jpg`, 'n0_v0_g0_m0_c3.jpg'];
  const u2 = [`${OKF}c4.jpg`, `${OKF}c5.jpg`, `${OKF}poison_c6.jpg`];
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, u1)).status).toBe(201);
  await LOGIN(page, 'staff2');
  expect((await SUBMIT(page, u2)).status).toBe(201);
  await LOGIN(page, 'reviewer1');
  await WAIT_FINAL(page, [...u1, ...u2]);
  await page.goto(`${BASE}/report`);
  const dlP = page.waitForEvent('download');
  await page.getByTestId('report-export-csv').click();
  const dl = await dlP;
  const csv = fs.readFileSync((await dl.path())!, 'utf8').replace(/^﻿/, '');
  const lines = csv.split(/\r?\n/).filter(Boolean);
  test.info().annotations.push({ type: 'csv', description: lines.join(' / ') });
  const today = bangkokToday();
  expect.soft(lines[0]).toBe('date,unit,total,ok,warn,alert,invalid,error,ok_rate');
  expect.soft(lines).toContain(`${today},U1,3,1,1,0,1,0,50.0`);
  expect.soft(lines).toContain(`${today},U2,3,2,0,0,0,1,100.0`);
  for (const unit of ['U1', 'U2']) {
    const r = await report(page, unit);
    expect.soft(lines, `${unit} matches report-row`).toContain([today, unit, r.total, r.ok, r.warn, r.alertN, r.invalid, r.error, r.rate].join(','));
  }
});
