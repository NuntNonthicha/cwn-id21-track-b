/** §4.4 — G4 pick order (4 urgent : 1 normal) checked by data-seq. */
import { test, expect, type Page } from '@playwright/test';
import { BASE, LOGIN, PAUSE, RESET, RESUME, SUBMIT, WAIT_FINAL } from '../helpers';
import { OKF, seq } from '../files';

/** Short tag (n01, u05 …) of each row ordered by data-seq. */
async function bySeq(page: Page): Promise<{ order: string[]; attempts: string[] }> {
  await page.goto(`${BASE}/results`);
  const rows = await page.locator('[data-testid=result-row]').evaluateAll((els) =>
    els.map((e) => ({ item: e.getAttribute('data-item') ?? '', seq: Number(e.getAttribute('data-seq')), attempts: e.getAttribute('data-attempts') ?? '' })),
  );
  rows.sort((a, b) => a.seq - b.seq);
  const tag = (f: string) => /_([nu]\d+)\.jpg$/.exec(f)?.[1] ?? f;
  return { order: rows.map((r) => tag(r.item)), attempts: rows.map((r) => r.attempts) };
}

test('TC-G4-1 ปกติ 10 + ด่วน 5 + 5 (แบบ V9)', async ({ page, request }) => {
  const n = seq(`${OKF}n`, 1, 10, 2);
  const u = seq(`${OKF}u`, 1, 10, 2);
  await RESET(request);
  await PAUSE(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, n)).status).toBe(201);
  expect((await SUBMIT(page, u.slice(0, 5), true)).status).toBe(201);
  expect((await SUBMIT(page, u.slice(5), true)).status).toBe(201);
  await RESUME(request);
  await WAIT_FINAL(page, [...n, ...u]);
  const { order } = await bySeq(page);
  const tags = (p: string, a: number, b: number) => seq(p, a, b, 2, '');
  expect(order).toEqual([
    ...tags('u', 1, 4), 'n01', ...tags('u', 5, 8), 'n02', ...tags('u', 9, 10), ...tags('n', 3, 10),
  ]);
});

test('TC-G4-2 ด่วนติดกัน 3 → ถัดไปด่วนได้ · ติดกัน 4 → ถัดไปต้องปกติ', async ({ page, request }) => {
  const n = seq(`${OKF}n`, 1, 3, 2);
  const u = seq(`${OKF}u`, 1, 5, 2);
  await RESET(request);
  await PAUSE(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, n)).status).toBe(201);
  expect((await SUBMIT(page, u, true)).status).toBe(201);
  await RESUME(request);
  await WAIT_FINAL(page, [...n, ...u]);
  const { order } = await bySeq(page);
  expect(order).toEqual(['u01', 'u02', 'u03', 'u04', 'n01', 'u05', 'n02', 'n03']);
});

test('TC-G4-3 ไม่มีปกติรอ → ด่วนติดกันได้ไม่จำกัด · FIFO · seq เริ่ม 1', async ({ page, request }) => {
  const u = seq(`${OKF}u`, 1, 6, 2);
  await RESET(request);
  await PAUSE(request);
  await LOGIN(page, 'staff1');
  expect((await SUBMIT(page, u.slice(0, 5), true)).status).toBe(201);
  expect((await SUBMIT(page, u.slice(5), true)).status).toBe(201);
  await page.goto(`${BASE}/results`);
  const paused = await page.locator('[data-testid=result-row]').evaluateAll((els) =>
    els.map((e) => [e.getAttribute('data-status'), e.getAttribute('data-seq'), e.getAttribute('data-attempts')].join('|')),
  );
  expect(paused, 'while paused').toEqual(Array(6).fill('QUEUED||0'));
  await RESUME(request);
  await WAIT_FINAL(page, u);
  const { order, attempts } = await bySeq(page);
  expect(order).toEqual(['u01', 'u02', 'u03', 'u04', 'u05', 'u06']);
  expect(attempts).toEqual(Array(6).fill('1'));
});
