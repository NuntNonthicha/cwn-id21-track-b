#!/usr/bin/env node
/**
 * Video → GIF evidence (TEST-PLAN §2: 10 fps · 960 px wide · ≤ 3 MB · ≤ 20 s · total ≤ 90 MB).
 *   node gif.mjs [out-dir=out] [gif-dir=../../evidence/gif]
 * Reads <out>/results.json (Playwright JSON reporter). For each test (title starts with TC-…):
 *  - has a video → ffmpeg; longer than 20 s → sped up with setpts to fit 20 s.
 *  - no video or skipped (unit-level / not-run tests) → records a short visit of that test in the Playwright HTML report.
 * Palette is reduced (128 → 64 → 32 → 16 → 8 colours, dithering dropped) until the file is ≤ 3 MB. Prints a size/duration table.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const OUT = path.resolve(process.argv[2] || 'out');
const GIF_DIR = path.resolve(process.argv[3] || path.join(import.meta.dirname, '..', '..', 'evidence', 'gif'));
const MAX_BYTES = 3_000_000, MAX_SEC = 20, MAX_TOTAL = 90_000_000; // decimal MB: the stricter reading of "3 MB"
fs.mkdirSync(GIF_DIR, { recursive: true });

const report = JSON.parse(fs.readFileSync(path.join(OUT, 'results.json'), 'utf8'));
const tests = [];
(function walk(s) {
  for (const sp of s.specs ?? [])
    for (const t of sp.tests) {
      const r = t.results.at(-1) ?? {};
      const video = (r.attachments ?? []).find((a) => a.name === 'video')?.path;
      tests.push({ id: /^(TC-[A-Z0-9]+-\d+)/.exec(sp.title)?.[1], title: sp.title, testId: sp.id, video, status: r.status });
    }
  for (const c of s.suites ?? []) walk(c);
})({ suites: report.suites });

const probe = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
/** webm durations are sometimes missing from the container header → count frames instead. */
function duration(f) {
  const d = probe(f);
  if (Number.isFinite(d) && d > 0) return d;
  const out = execFileSync('ffprobe', ['-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets,r_frame_rate', '-of', 'csv=p=0', f]).toString().trim();
  const [rate, n] = out.split(',');
  const [a, b] = rate.split('/').map(Number);
  return Number(n) / (a / (b || 1));
}

function toGif(src, dst) {
  const d = duration(src);
  // dithering costs bytes on scrolling tables → later steps drop it; last resort: shorter GIF (fewer frames, faster)
  const ladder = [[19.5, 128, 'bayer:bayer_scale=3'], [19.5, 64, 'bayer:bayer_scale=3'], [19.5, 64, 'none'], [19.5, 32, 'none'], [15, 32, 'none'], [10, 32, 'none'], [10, 16, 'none']];
  let speed = 1;
  for (const [target, colors, dither] of ladder) {
    speed = d > target ? d / target : 1;
    const vf = `setpts=PTS/${speed.toFixed(4)},fps=10,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=${colors}:stats_mode=diff[p];[b][p]paletteuse=dither=${dither}:diff_mode=rectangle`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', src, '-t', String(MAX_SEC), '-vf', vf, '-loop', '0', dst]);
    if (fs.statSync(dst).size <= MAX_BYTES) return { speed, colors: `${colors}${dither === 'none' ? ' nodither' : ''}`, src: d };
  }
  return { speed, colors: '16 nodither', src: d };
}

/** Records a visit of one test in the HTML report (for tests without a page). */
async function recordReport(t, browser) {
  const dir = fs.mkdtempSync(path.join(OUT, 'rep-'));
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 }, recordVideo: { dir, size: { width: 960, height: 600 } } });
  const page = await ctx.newPage();
  const index = `file://${path.join(OUT, 'playwright-report', 'index.html')}`;
  await page.goto(`${index}#?q=${encodeURIComponent(t.id)}`);
  await page.waitForTimeout(1500);
  await page.goto(`${index}#?testId=${t.testId}`);
  await page.waitForTimeout(2500);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(2000);
  await ctx.close();
  return path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.webm')));
}

const rows = [];
let browser;
for (const t of tests.filter((x) => x.id)) {
  let src = t.video;
  if (!src || !fs.existsSync(src) || t.status === 'skipped') {
    browser ??= await chromium.launch();
    src = await recordReport(t, browser);
  }
  const dst = path.join(GIF_DIR, `${t.id}.gif`);
  const info = toGif(src, dst);
  const gifDur = duration(dst);
  rows.push({ id: t.id, status: t.status, bytes: fs.statSync(dst).size, gifSec: gifDur, srcSec: info.src, speed: info.speed, colors: info.colors, fromReport: src !== t.video });
}
await browser?.close();

const total = rows.reduce((s, r) => s + r.bytes, 0);
for (const r of rows)
  console.log(`${r.id.padEnd(11)} ${r.status?.padEnd(8)} ${(r.bytes / 1024).toFixed(0).padStart(6)} KB ${r.gifSec.toFixed(1).padStart(5)} s (src ${r.srcSec.toFixed(1)} s ×${r.speed.toFixed(2)} · ${r.colors} col${r.fromReport ? ' · HTML report' : ''})`);
const maxB = Math.max(...rows.map((r) => r.bytes)), maxS = Math.max(...rows.map((r) => r.gifSec));
console.log(`GIF count ${rows.length} · max ${(maxB / 1024 / 1024).toFixed(2)} MB · max ${maxS.toFixed(1)} s · total ${(total / 1024 / 1024).toFixed(2)} MB`);
fs.writeFileSync(path.join(OUT, 'gif-stats.json'), JSON.stringify({ rows, total, maxB, maxS }, null, 1));
const bad = rows.filter((r) => r.bytes > MAX_BYTES || r.gifSec > MAX_SEC);
if (bad.length || total > MAX_TOTAL) {
  console.error('LIMIT EXCEEDED:', bad.map((r) => r.id).join(' '), total > MAX_TOTAL ? 'total' : '');
  process.exit(1);
}
