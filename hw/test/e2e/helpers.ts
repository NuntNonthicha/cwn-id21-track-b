/** Shared steps of TEST-PLAN §3 (RESET · PAUSE · RESUME · LOGIN · SUBMIT · WAIT_FINAL · ROW · COUNT · API · REPLAY · FILL200). */
import fs from 'node:fs';
import path from 'node:path';
import { expect, request as pwRequest, type APIRequestContext, type Page } from '@playwright/test';
import { makeFiles, seq, OKF } from './files';

export const BASE = process.env.BASE_URL || 'http://127.0.0.1:3430';
export const TEST_KEY = process.env.TEST_KEY || 'hw-test-key';
export const PASS = 'Hw-test-pass';
export const TAG = process.env.STUDENT_TAG || 'hw-21b-2ogiw8';
/** hw/app (compose project, logs/). In the container: /workspace/plans/invoiceflow/app */
export const APP_DIR = path.resolve(process.env.APP_DIR || path.join(__dirname, '..', '..', 'app'));
export const NGINX_LOG = path.join(APP_DIR, 'logs', 'nginx_access.log');
export const FINAL = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'];

const headers = { 'X-Test-Key': TEST_KEY };

export async function RESET(request: APIRequestContext) {
  const r = await request.post(`${BASE}/api/test/reset`, { headers });
  expect(r.status(), 'RESET').toBe(200);
}
export async function PAUSE(request: APIRequestContext) {
  const r = await request.post(`${BASE}/api/test/dispatcher`, { headers, data: { paused: true } });
  expect(r.status(), 'PAUSE').toBe(200);
}
export async function RESUME(request: APIRequestContext) {
  const r = await request.post(`${BASE}/api/test/dispatcher`, { headers, data: { paused: false } });
  expect(r.status(), 'RESUME').toBe(200);
}

const current = new WeakMap<Page, string>();

/** LOGIN(u) on the same page (one page per test → one video). Clears the previous session first. */
export async function LOGIN(page: Page, user: string) {
  if (current.get(page) === user) return;
  await page.context().clearCookies();
  await page.goto(`${BASE}/login`);
  await page.getByTestId('login-username').fill(user);
  await page.getByTestId('login-password').fill(PASS);
  await page.getByTestId('login-submit').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await expect(page.getByTestId('login-error')).toHaveCount(0);
  current.set(page, user);
}
export function forgetLogin(page: Page) {
  current.delete(page);
}

export interface SubmitResult {
  status: number;
  retryAfter: string | null;
}

/** SUBMIT(files[, urgent]) through the UI; returns the POST /api/batches status and Retry-After. */
export async function SUBMIT(page: Page, names: string[], urgent = false): Promise<SubmitResult> {
  const files = makeFiles(names);
  await page.goto(`${BASE}/submit`);
  if (files.length) await page.getByTestId('submit-files').setInputFiles(files);
  if (urgent) await page.getByTestId('submit-urgent').check();
  const respP = page.waitForResponse((r) => r.url().endsWith('/api/batches') && r.request().method() === 'POST', { timeout: 60_000 });
  await page.getByTestId('submit-send').click();
  const resp = await respP;
  const out = { status: resp.status(), retryAfter: resp.headers()['retry-after'] ?? null };
  if (out.status === 201) await expect(page.getByTestId('submit-success')).toBeVisible();
  else await expect(page.getByTestId('submit-error')).toBeVisible();
  return out;
}

export const ROW = (page: Page, f: string) => page.locator(`[data-testid=result-row][data-item="${f}"]`);

/** WAIT_FINAL(t): reload /results every 1 s until every row of `names` has a final data-status. */
export async function WAIT_FINAL(page: Page, names: string[], t = 60) {
  const deadline = Date.now() + t * 1000;
  const want = new Set(names);
  for (;;) {
    await page.goto(`${BASE}/results`);
    const rows = await page.locator('[data-testid=result-row]').evaluateAll((els) =>
      els.map((e) => [e.getAttribute('data-item'), e.getAttribute('data-status')] as const),
    );
    const done = rows.filter(([f, s]) => want.has(f ?? '') && FINAL.includes(s ?? '')).length;
    const seen = rows.filter(([f]) => want.has(f ?? '')).length;
    if (seen >= want.size && done >= want.size) return;
    if (Date.now() > deadline) throw new Error(`WAIT_FINAL(${t}): ${done}/${want.size} final (${seen} rows seen)`);
    await page.waitForTimeout(1000);
  }
}

/** COUNT(u): LOGIN(u) → /results → number of result-row. */
export async function COUNT(page: Page, user: string): Promise<number> {
  await LOGIN(page, user);
  await page.goto(`${BASE}/results`);
  return page.locator('[data-testid=result-row]').count();
}

/** API(u): a request context holding u's session cookie (logged in through the same login endpoint the form uses). */
export async function API(user: string): Promise<APIRequestContext> {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  const r = await ctx.post('/api/auth/login', { data: { username: user, password: PASS }, headers: { Accept: 'application/json' } });
  expect(r.status(), `API(${user}) login`).toBe(200);
  return ctx;
}

/** Text of the result-row cells keyed by the table header. */
export async function rowCells(page: Page, f: string): Promise<Record<string, string>> {
  const heads = (await page.locator('[data-testid=result-table] thead th').allTextContents()).map((s) => s.trim());
  const cells = (await ROW(page, f).locator('td').allTextContents()).map((s) => s.trim());
  return Object.fromEntries(heads.map((h, i) => [h, cells[i] ?? '']));
}

export async function attrs(page: Page, f: string, names: string[]): Promise<Record<string, string | null>> {
  const row = ROW(page, f);
  const out: Record<string, string | null> = {};
  for (const n of names) out[n] = await row.getAttribute(`data-${n}`);
  return out;
}

/** FILL200: PAUSE → staff1 4 × 30 (_p001…_p120) → staff2 30 + 30 + 19 (_q001…_q079) → staff2 1 (_q080). All must be 201. */
export async function FILL200(page: Page, request: APIRequestContext) {
  await PAUSE(request);
  await LOGIN(page, 'staff1');
  const p = seq(`${OKF}p`, 1, 120, 3);
  for (let i = 0; i < 4; i++) expect((await SUBMIT(page, p.slice(i * 30, i * 30 + 30))).status, `staff1 batch ${i + 1}`).toBe(201);
  await LOGIN(page, 'staff2');
  const q = seq(`${OKF}q`, 1, 80, 3);
  expect((await SUBMIT(page, q.slice(0, 30))).status, 'staff2 batch 1').toBe(201);
  expect((await SUBMIT(page, q.slice(30, 60))).status, 'staff2 batch 2').toBe(201);
  expect((await SUBMIT(page, q.slice(60, 79))).status, 'staff2 batch 3 (P+n=199)').toBe(201);
  expect((await SUBMIT(page, q.slice(79, 80))).status, 'staff2 batch 4 (P+n=200)').toBe(201);
}

/** NGINX `log_format hw`: request_id|msec|upstream_addr|upstream_response_time|request_time|status|method|uri|tag */
export function nginxLinesSince(t0: number) {
  const text = fs.readFileSync(NGINX_LOG, 'utf8');
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const f = line.split('|');
      return { line, msec: Number(f[1]), upstream: f[2], status: f[5], method: f[6], uri: f[7] };
    })
    .filter((l) => l.msec >= t0);
}

/** Today in Asia/Bangkok (UTC+7, no DST) as YYYY-MM-DD. */
export function bangkokToday(): string {
  return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
}

/** Final URL is /login or the response was 403 (G12 "no permission"). */
export async function expectDenied(page: Page, urlPath: string) {
  const resp = await page.goto(`${BASE}${urlPath}`);
  const denied = new URL(page.url()).pathname === '/login' || resp?.status() === 403;
  expect(denied, `${urlPath} → ${page.url()} (${resp?.status()})`).toBe(true);
}
