/** §4.7 — G8 override (reason ≥ 10 code points · reviewer only · original status kept). */
import { execFileSync } from 'node:child_process';
import { test, expect, type Page, type APIRequestContext, type Request } from '@playwright/test';
import { API, APP_DIR, attrs, BASE, LOGIN, RESET, rowCells, ROW, SUBMIT, WAIT_FINAL } from '../helpers';
import { WARNF } from '../files';

const O = (i: number) => `${WARNF}o${i}.jpg`;

/** Shared precondition: RESET → staff1 sends o1…o4 (all WARN) → WAIT_FINAL. */
async function setup(page: Page, request: APIRequestContext, names = [1, 2, 3, 4].map(O)) {
  await RESET(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, names)).status).toBe(201);
  await WAIT_FINAL(page, names);
}

/** Override step through the dialog. Returns the HTTP status and the captured request. */
async function override(page: Page, f: string, status: string, reason: string): Promise<{ code: number; req: Request }> {
  await LOGIN(page, 'reviewer1');
  await page.goto(`${BASE}/results`);
  await ROW(page, f).getByTestId('override-open').click();
  await page.getByTestId('override-status').selectOption(status);
  await page.getByTestId('override-reason').fill(reason);
  const respP = page.waitForResponse((r) => /\/api\/items\/[^/]+\/override$/.test(r.url()) && r.request().method() === 'POST');
  await page.getByTestId('override-submit').click();
  const resp = await respP;
  if (resp.ok()) await expect(page.getByTestId('override-dialog')).toHaveCount(0);
  else await expect(page.getByTestId('override-error')).toBeVisible();
  return { code: resp.status(), req: resp.request() };
}

test('TC-G8-1 เหตุผล 9 ตัวอักษรปฏิเสธ', async ({ page, request }) => {
  await setup(page, request);
  const r = await override(page, O(1), 'OK', ' 123456789 ');
  expect(r.code).toBe(422);
  await expect(page.getByTestId('override-error')).toBeVisible();
  await page.goto(`${BASE}/results`);
  expect(await attrs(page, O(1), ['status', 'original-status'])).toEqual({ status: 'WARN', 'original-status': 'WARN' });
});

test('TC-G8-2 เหตุผล 10 · 11 ตัวอักษร และนับเป็น code point', async ({ page, request }) => {
  await setup(page, request);
  for (const [i, reason] of [[2, ' 1234567890 '], [3, ' 12345678901 '], [4, 'ยืนยันแล้ว']] as const) {
    const r = await override(page, O(i), 'OK', reason);
    expect.soft(r.code, `o${i} "${reason}"`).toBe(200);
    await expect(page.getByTestId('override-error')).toHaveCount(0);
  }
  await page.goto(`${BASE}/results`);
  for (const i of [2, 3, 4]) expect.soft(await attrs(page, O(i), ['status', 'original-status']), `o${i}`).toEqual({ status: 'OK', 'original-status': 'WARN' });
});

test('TC-G8-3 ผู้ไม่ใช่ผู้ตรวจทานแก้ผลไม่ได้', async ({ page, request }) => {
  await setup(page, request);
  const captured = await override(page, O(1), 'OK', ' 123456789 '); // rejected 422, captured once
  const url = captured.req.url();
  const body = { ...JSON.parse(captured.req.postData() ?? '{}'), reason: 'เหตุผลยาวพอแล้วนะ' };
  await LOGIN(page, 'staff1');
  await page.goto(`${BASE}/results`);
  expect.soft(await page.getByTestId('override-open').count(), '① staff1 override-open').toBe(0);
  for (const u of ['staff1', 'admin1']) {
    const api = await API(u);
    const r = await api.post(url, { data: body });
    expect.soft(r.status(), `REPLAY(${u})`).toBe(403);
    await api.dispose();
  }
  await LOGIN(page, 'reviewer1');
  await page.goto(`${BASE}/results`);
  expect(await ROW(page, O(1)).getAttribute('data-status'), '④').toBe('WARN');
});

test('TC-G8-4 แก้ซ้ำ 2 ครั้ง สถานะเดิมยังอยู่ · ผลที่ระบบอ่านไม่ถูกเขียนทับ', async ({ page, request }) => {
  const f = O(5);
  await setup(page, request, [f]);
  await LOGIN(page, 'reviewer1');
  await page.goto(`${BASE}/results`);
  const before = await attrs(page, f, ['request-id']);
  expect((await override(page, f, 'OK', 'แก้ครั้งที่หนึ่ง ตรวจแล้ว')).code).toBe(200);
  expect((await override(page, f, 'ALERT', 'แก้ครั้งที่สอง ตรวจซ้ำ')).code).toBe(200);
  await page.goto(`${BASE}/results`);
  const a = await attrs(page, f, ['status', 'original-status', 'request-id', 'conf-pct']);
  const c = await rowCells(page, f);
  expect.soft(a.status).toBe('ALERT');
  expect.soft(a['original-status']).toBe('WARN');
  expect.soft(a['request-id'], 'request id unchanged').toBe(before['request-id']);
  expect.soft(c['เลขที่']).toBe('—');
  expect.soft(c['วันที่']).toBe('MOCK');
  expect.soft(c['ยอดรวม']).toContain('107.00');
  expect.soft(c['conf_pct']).toBe('90%');
  expect.soft(c['M']).toBe('1');
  expect.soft(c['D']).toBe('0');
  // ⑤ override history kept + stored headers equal the row attributes (NFR-10)
  const id = await ROW(page, f).getAttribute('data-id');
  expect(id).toMatch(/^[0-9a-f-]{36}$/);
  const sql = `SELECT (SELECT count(*) FROM overrides WHERE item_id = '${id}') || '|' || coalesce(request_id,'') || '|' || coalesce(x_upstream,'') FROM items WHERE id = '${id}'`;
  const out = execFileSync('docker', ['compose', 'exec', '-T', 'db', 'sh', '-c', 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tAc "$0"', sql], { cwd: APP_DIR }).toString().trim();
  test.info().annotations.push({ type: 'psql', description: out });
  const [n, reqId, ups] = out.split('|');
  const after = await attrs(page, f, ['request-id', 'upstream']);
  expect.soft(n, '⑤ overrides rows').toBe('2');
  expect.soft(reqId, '⑤ items.request_id').toBe(after['request-id']);
  expect.soft(ups, '⑤ items.x_upstream').toBe(after.upstream);
});
