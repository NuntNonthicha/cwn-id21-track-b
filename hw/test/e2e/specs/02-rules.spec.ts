/** §4.2 — shared steps S-R: RESET → LOGIN(staff1) → SUBMIT([f]) = 201 → WAIT_FINAL(60) → check ROW(f). */
import { test, expect } from '@playwright/test';
import { attrs, LOGIN, RESET, rowCells, SUBMIT, WAIT_FINAL } from '../helpers';


// [id, file, status, M, D ('—' = null), extra amounts check]
const CASES: Array<[string, string, string, string, string, string?]> = [
  ['TC-R1-1', 'n10000_v700_g10700_m0.jpg', 'OK', '0', '0'],
  ['TC-R1-2', 'n10000_v700_g10701_m0.jpg', 'OK', '0', '1'],
  ['TC-R1-3', 'n10000_v700_g10702_m0.jpg', 'ALERT', '0', '2'],
  ['TC-R1-4', 'n10000_v700_g10698_m0.jpg', 'ALERT', '0', '2'],
  ['TC-R2-1', 'n934579_v65420_g999999_m0.jpg', 'OK', '0', '0'],
  ['TC-R2-2', 'n934579_v65421_g1000000_m0.jpg', 'WARN', '0', '0'],
  ['TC-R2-3', 'n934579_v65422_g1000001_m0.jpg', 'WARN', '0', '0'],
  ['TC-R3-1', 'n10000_v700_g10700_m0.jpg', 'OK', '0', '0'],
  ['TC-R3-2', 'n10000_v700_g10700_m1.jpg', 'WARN', '1', '0'],
  ['TC-R3-3', 'n10000_v700_g10700_m2.jpg', 'ALERT', '2', '0'],
  ['TC-R4-1', 'n0_v0_g0_m0.jpg', 'INVALID', '0', '—'],
  ['TC-R4-2', 'n1_v0_g1_m0.jpg', 'OK', '0', '0'],
  ['TC-R4-3', 'n2_v0_g2_m0.jpg', 'OK', '0', '0'],
  ['TC-PRI-1', 'n934579_v65421_g1000000_m2.jpg', 'ALERT', '2', '0'],
  ['TC-PRI-2', 'n10000_v700_g0_m2.jpg', 'INVALID', '2', '—'],
  ['TC-MOCK-1', 'scan.jpg', 'OK', '0', '0', 'amounts'],
  ['TC-MOCK-2', 'n10000_v700_g10702_m0_a.jpg', 'ALERT', '0', '2'],
];

for (const [id, f, status, m, d, extra] of CASES) {
  test(`${id} ${f} → ${status} (M ${m} · D ${d})`, async ({ page, request }) => {
    await RESET(request);
    await LOGIN(page, 'staff1');
    expect((await SUBMIT(page, [f])).status).toBe(201);
    await WAIT_FINAL(page, [f], 60);
    const a = await attrs(page, f, ['status', 'original-status', 'attempts', 'conf-pct']);
    const c = await rowCells(page, f);
    expect.soft(a.status, 'data-status').toBe(status);
    expect.soft(a['original-status'], 'data-original-status').toBe(status);
    expect.soft(a.attempts, 'data-attempts').toBe('1');
    expect.soft(c['M'], 'M column').toBe(m);
    expect.soft(c['D'], 'D column').toBe(d);
    expect.soft(c['conf_pct'], 'conf_pct column').toBe('90%');
    if (extra === 'amounts') {
      expect.soft(c['ยอดก่อนภาษี']).toContain('100.00');
      expect.soft(c['ภาษี']).toContain('7.00');
      expect.soft(c['ยอดรวม']).toContain('107.00');
    }
    await ROW_HIGHLIGHT(page, f);
  });
}

/** Scroll the checked row into view so the video/GIF shows it. */
async function ROW_HIGHLIGHT(page: import('@playwright/test').Page, f: string) {
  const row = page.locator(`[data-testid=result-row][data-item="${f}"]`);
  await row.scrollIntoViewIfNeeded();
  await row.evaluate((e) => ((e as HTMLElement).style.outline = '3px solid #e91e63'));
  await page.waitForTimeout(800);
}

test('TC-READ-1 ช่องที่อ่านได้ 7 ช่อง · conf_pct · header ถูกเก็บ', async ({ page, request }) => {
  const f = 'n10000_v700_g10700_m1_r1.jpg';
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, [f])).status).toBe(201);
  await WAIT_FINAL(page, [f]);
  const c = await rowCells(page, f);
  const a = await attrs(page, f, ['status', 'unit', 'urgent', 'seq', 'attempts', 'request-id', 'upstream']);
  expect.soft(c['เลขที่'], 'invoice_no null').toBe('—');
  expect.soft(c['วันที่']).toBe('MOCK');
  expect.soft(c['ผู้ขาย']).toBe('MOCK');
  expect.soft(c['ผู้ซื้อ']).toBe('MOCK');
  expect.soft(c['ยอดก่อนภาษี']).toContain('100.00');
  expect.soft(c['ภาษี']).toContain('7.00');
  expect.soft(c['ยอดรวม']).toContain('107.00');
  expect.soft(c['conf_pct']).toBe('90%');
  expect.soft(c['M']).toBe('1');
  expect.soft(c['D']).toBe('0');
  expect.soft(a.status).toBe('WARN');
  expect.soft(a.unit).toBe('U1');
  expect.soft(a.urgent).toBe('false');
  expect.soft(a.seq).toBe('1');
  expect.soft(a.attempts).toBe('1');
  expect.soft(a['request-id']).toMatch(/^[0-9a-f]{32}$/);
  expect.soft(a.upstream).toMatch(/^\S+:\d+$/);
  await ROW_HIGHLIGHT(page, f);
});
