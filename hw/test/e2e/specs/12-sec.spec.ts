/** TC-SEC-1 (NFR-08) — NGINX API key · published ports · no secrets in the repository. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test, expect } from '@playwright/test';
import { APP_DIR } from '../helpers';

const NGINX = process.env.NGINX_URL || 'http://127.0.0.1:8080';
/** Git checkout of the track-b repository (default: three levels above hw/test/e2e). */
const REPO = path.resolve(process.env.REPO_DIR || path.join(__dirname, '..', '..', '..'));

/**
 * Key patterns with a body, not the bare prefixes: the bare strings (`sk-`, `hf_` …) also occur in ordinary words
 * ("task-", "disk-") and in TEST-PLAN.md itself, so a literal search could never reach 0 (plan correction, see TEST-REPORT).
 */
const KEY_PATTERNS: Array<[string, RegExp]> = [
  ['sk-', /\bsk-[A-Za-z0-9_-]{20,}/],
  ['ghp_', /\bghp_[A-Za-z0-9]{30,}/],
  ['github_pat_', /\bgithub_pat_[A-Za-z0-9_]{30,}/],
  ['hf_', /\bhf_[A-Za-z0-9]{30,}/],
  ['AKIA', /\bAKIA[0-9A-Z]{16}\b/],
];

test('TC-SEC-1 NGINX ตรวจ API key · เปิดออกเฉพาะ 8080 · ไม่มีความลับใน repo', async ({ page, request }) => {
  const body = { model: 'invoiceflow-vlm', messages: [{ role: 'user', content: 'x' }] };
  const r1 = await request.post(`${NGINX}/v1/chat/completions`, { data: body });
  expect.soft(r1.status(), '① no Authorization').toBe(401);
  const r2 = await request.post(`${NGINX}/v1/chat/completions`, { data: body, headers: { Authorization: 'Bearer wrong' } });
  expect.soft(r2.status(), '② Bearer wrong').toBe(401);

  // ③ published ports
  const ps = execFileSync('docker', ['compose', 'ps', '--format', 'json'], { cwd: APP_DIR }).toString().trim();
  const services: any[] = ps.startsWith('[') ? JSON.parse(ps) : ps.split('\n').filter(Boolean).map((l) => JSON.parse(l));
  const published: Record<string, string[]> = {};
  for (const s of services) {
    const pubs = (s.Publishers ?? []).filter((p: any) => p.PublishedPort > 0).map((p: any) => `${p.URL || '*'}:${p.PublishedPort}->${p.TargetPort}`);
    published[s.Service] = [...new Set<string>(pubs)];
  }
  test.info().annotations.push({ type: 'published', description: JSON.stringify(published) });
  for (const svc of ['db', 'mock-ai-0', 'mock-ai-1']) expect.soft(published[svc] ?? [], `${svc} publishes nothing`).toEqual([]);
  expect.soft((published['nginx'] ?? []).every((p) => /:8080->/.test(p)) && (published['nginx'] ?? []).length > 0, `nginx only 8080: ${published['nginx']}`).toBe(true);
  expect.soft((published['web'] ?? []).every((p) => p.startsWith('127.0.0.1:3430->')), `web only 127.0.0.1:3430: ${published['web']}`).toBe(true);
  expect.soft(Object.keys(published).filter((k) => !['nginx', 'web', 'db', 'mock-ai-0', 'mock-ai-1'].includes(k) && published[k].length), 'other publishing services').toEqual([]);

  // ④ tracked files
  const files = execFileSync('git', ['-c', 'safe.directory=*', '-C', REPO, 'ls-files'], { maxBuffer: 64 << 20 }).toString().split('\n').filter(Boolean);
  expect(files.length, 'git ls-files').toBeGreaterThan(0);
  const trackedEnv = files.filter((f) => /(^|\/)\.env($|\.)/.test(f) && !f.endsWith('.env.example'));
  expect.soft(trackedEnv, 'tracked .env files').toEqual([]);
  const hits: string[] = []; // file:line + pattern name only — the matched text is never printed
  for (const f of files) {
    const p = path.join(REPO, f);
    if (!fs.existsSync(p) || fs.statSync(p).size > 20 << 20) continue;
    const lines = fs.readFileSync(p, 'latin1').split('\n');
    lines.forEach((line, i) => {
      for (const [name, re] of KEY_PATTERNS) if (re.test(line)) hits.push(`${f}:${i + 1} (${name})`);
    });
  }
  test.info().annotations.push({ type: 'key scan', description: `${files.length} tracked files · ${hits.length} hits ${hits.join(' ')}` });
  expect.soft(hits, 'key patterns in tracked files').toEqual([]);

  // ⑤ .gitignore + results/quality
  const gi = fs.readFileSync(path.join(REPO, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());
  expect.soft(gi.some((l) => l === '.env' || l === '*.env'), '.gitignore has .env').toBe(true);
  expect.soft(gi.some((l) => /hidden_eval/.test(l) && !l.startsWith('!')), '.gitignore has hidden_eval input folder').toBe(true);
  const quality = files.filter((f) => f.startsWith('hw/results/quality/')).map((f) => f.slice('hw/results/quality/'.length));
  expect.soft(quality, 'tracked hw/results/quality/').toEqual(['manifest.csv']);

  // something to see in the video
  await page.setContent(`<pre style="font:14px monospace;padding:16px">TC-SEC-1
① no key → ${r1.status()}   ② wrong key → ${r2.status()}
③ published: ${JSON.stringify(published, null, 1)}
④ tracked files ${files.length} · tracked .env ${trackedEnv.length} · key hits ${hits.length}
⑤ .gitignore .env / hidden_eval · results/quality = ${quality.join(', ')}</pre>`);
  await page.waitForTimeout(2500);
});
