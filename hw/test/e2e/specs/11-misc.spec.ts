/** §4.11 — /results with 300 rows · BUG_MODE (D5) · training-pipeline files (M/C). */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { APP_DIR, BASE, LOGIN, RESET, SUBMIT, WAIT_FINAL } from '../helpers';
import { OKF, seq } from '../files';

test('TC-RES-1 /results 300 แถวในหน้าเดียว ใหม่อยู่บน', async ({ page, request }) => {
  const p = seq(`${OKF}p`, 1, 300, 3);
  await RESET(request);
  await LOGIN(page, 'staff1');
  // Plan correction (TEST-REPORT): the plan sends 10 × 30 back-to-back, which can push P + n over 200 and get a
  // correct G6 429 (seen in the dev run at batch 9). Each batch is therefore drained before the next one is sent.
  for (let k = 0; k < 10; k++) {
    const batch = p.slice(k * 30, k * 30 + 30);
    expect((await SUBMIT(page, batch)).status, `batch ${k + 1}`).toBe(201);
    await WAIT_FINAL(page, batch, 60);
  }
  await LOGIN(page, 'reviewer1');
  await WAIT_FINAL(page, p, 120);
  const items = await page.locator('[data-testid=result-row]').evaluateAll((els) => els.map((e) => e.getAttribute('data-item') ?? ''));
  expect.soft(items.length, 'result-row').toBe(300);
  const n = (f: string) => Number(/_p(\d{3})\.jpg$/.exec(f)?.[1]);
  expect.soft(n(items[0]), 'first row from batch 10').toBeGreaterThanOrEqual(271);
  expect.soft(n(items[items.length - 1]), 'last row from batch 1').toBeLessThanOrEqual(30);
  const pager = page.locator('a[href*="page="], button:has-text("ถัดไป"), a:has-text("ถัดไป"), [aria-label*="pagination" i], a:has-text("Next")');
  expect(await pager.count(), 'no paging control').toBe(0);
  await page.mouse.wheel(0, 100_000);
  await page.waitForTimeout(800);
});

/**
 * TC-BUG-1 runs only in phase D5 (bug hunt): RUN_BUGHUNT=1 npx playwright test --grep TC-BUG-1
 * ① BUG_MODE=1 in hw/app/.env → compose up -d web → health ② run the rule subset → test/evidence/bughunt/
 * ③ BUG_MODE=0 → same subset must have 0 failures. .env is always restored to BUG_MODE=0.
 */
test('TC-BUG-1 BUG_MODE=1 ทำให้ไม่ผ่าน ≥ 3 กติกา · BUG_MODE=0 ผ่านครบ', async ({ page }) => {
  test.skip(process.env.RUN_BUGHUNT !== '1', 'run in D5 (bug hunt): RUN_BUGHUNT=1');
  test.setTimeout(3_600_000);
  const envFile = path.join(APP_DIR, '.env');
  const outDir = path.resolve(__dirname, '..', '..', 'evidence', 'bughunt');
  fs.mkdirSync(outDir, { recursive: true });
  const setBug = async (v: '0' | '1') => {
    const text = fs.readFileSync(envFile, 'utf8');
    fs.writeFileSync(envFile, /^BUG_MODE=.*$/m.test(text) ? text.replace(/^BUG_MODE=.*$/m, `BUG_MODE=${v}`) : `${text}\nBUG_MODE=${v}\n`);
    execFileSync('docker', ['compose', 'up', '-d', 'web'], { cwd: APP_DIR, stdio: 'pipe' });
    for (let i = 0; i < 600; i++) {
      try {
        if ((await page.request.get(`${BASE}/api/health`)).status() === 200) return;
      } catch { /* starting */ }
      await page.waitForTimeout(1000);
    }
    throw new Error('health did not return 200');
  };
  const subset = (round: string) => {
    const out = path.join(outDir, `${round}.json`);
    spawnSync('npx', ['playwright', 'test', '--grep', 'TC-(R[1-4]|PRI|G[3-6])-', '--reporter=json'], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...process.env, RUN_BUGHUNT: '0', E2E_OUT: path.join(outDir, round) },
      stdio: ['ignore', fs.openSync(out, 'w'), 'inherit'],
    });
    const rep = JSON.parse(fs.readFileSync(out, 'utf8'));
    const failed: string[] = [];
    const walk = (s: any) => {
      for (const sp of s.specs ?? []) if (!sp.ok) failed.push(sp.title.split(' ')[0]);
      for (const c of s.suites ?? []) walk(c);
    };
    rep.suites.forEach(walk);
    const ran: string[] = [];
    const walkAll = (s: any) => {
      for (const sp of s.specs ?? []) ran.push(sp.title.split(' ')[0]);
      for (const c of s.suites ?? []) walkAll(c);
    };
    rep.suites.forEach(walkAll);
    test.info().annotations.push({ type: `${round} ran (${ran.length})`, description: ran.join(' ') });
    return failed;
  };
  try {
    await setBug('1');
    const bugFails = subset('bug_mode_1');
    const rules = new Set(bugFails.map((id) => (/^TC-PRI/.test(id) ? 'G7' : id.replace(/^TC-([A-Z]\d).*/, '$1'))));
    test.info().annotations.push({ type: 'BUG_MODE=1 failures', description: bugFails.join(' ') });
    expect.soft(rules.size, 'distinct rules failing with BUG_MODE=1').toBeGreaterThanOrEqual(3);
  } finally {
    await setBug('0');
  }
  const cleanFails = subset('bug_mode_0');
  expect(cleanFails, 'BUG_MODE=0 failures').toEqual([]);
});

test('TC-ML-1 ไฟล์ผลของไปป์ไลน์เทรนสอดคล้องกติกา', async () => {
  const hw = path.resolve(process.env.HW_DIR || path.join(__dirname, '..', '..', '..'));
  const f = (p: string) => path.join(hw, 'results', p);
  const files = ['train/split.json', 'train/model-card.json', 'train/train-config.json', 'serving/summary.json'];
  const missing = files.filter((p) => !fs.existsSync(f(p)));
  test.skip(missing.length > 0 && process.env.ML_RESULTS !== '1', `not run — waits for phases M/C (missing: ${missing.join(', ')})`);
  const read = (p: string) => JSON.parse(fs.readFileSync(f(p), 'utf8'));
  const split = read('train/split.json');
  expect.soft(split.train.length, 'train').toBe(425);
  expect.soft(split.val.length, 'val').toBe(50);
  const sha = (xs: any[]) => new Set(xs.map((x) => (typeof x === 'string' ? x : x.sha256)));
  const tr = sha(split.train);
  expect.soft([...sha(split.val)].filter((s) => tr.has(s)), 'sha256 overlap').toEqual([]);
  expect.soft(read('train/model-card.json').train_seconds).toBeLessThanOrEqual(3600);
  expect.soft(read('train/train-config.json')).toHaveProperty('image_size');
  const card = read('train/model-card.json');
  // schema of model-card.json / summary.json as written by train_lora.py and loadgen.py on the GPU box
  const v = card.validation ?? {};
  expect.soft(v.trained_acc_all, 'acc_all (validation)').toBeGreaterThanOrEqual(80.0);
  expect.soft(v.trained_acc_all - v.baseline_acc_all, 'acc_all − baseline').toBeGreaterThanOrEqual(5.0);
  const sum = read('serving/summary.json');
  for (const k of ['c1', 'c2', 'c3', 'failover']) expect.soft(sum, k).toHaveProperty(k);
  for (const k of ['c1', 'c2', 'c3']) {
    const levels = sum[k]?.levels ?? [];
    expect.soft(levels.length, `${k} levels measured`).toBeGreaterThan(0);
    expect.soft(sum[k]?.capacity, `${k} capacity`).toBeGreaterThanOrEqual(1);
    for (const st of levels.filter((x: any) => x.pass === true)) {
      expect.soft(st.ttft_p95_ms, `${k} N=${st.n} p95 ttft_ms`).toBeLessThanOrEqual(3000);
      expect.soft(st.speed_p5_tps, `${k} N=${st.n} p5 speed_tps`).toBeGreaterThanOrEqual(15.0);
      expect.soft(st.error_rate_pct, `${k} N=${st.n} error rate %`).toBeLessThan(1);
    }
  }
  expect.soft(sum.failover?.errors_40_90, 'failover errors in [40, 90)').toBe(0);
});
