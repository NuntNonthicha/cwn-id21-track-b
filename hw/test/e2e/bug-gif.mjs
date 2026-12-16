import { chromium } from "@playwright/test";
import fs from "node:fs";
const dir = "/workspace/plans/invoiceflow/evidence/bughunt";
const rows = (f) => { const d = JSON.parse(fs.readFileSync(`${dir}/${f}`, "utf8")); const out = [];
  const walk = (s) => { for (const sp of s.specs ?? []) { const r = sp.tests.flatMap((t) => t.results); out.push([sp.title.split(" ")[0], r.at(-1)?.status ?? "none"]); } (s.suites ?? []).forEach(walk); };
  d.suites.forEach(walk); return out; };
const a = rows("bug_mode_1.json"), b = rows("bug_mode_0.json");
const cell = (s) => `<td style="color:${s === "passed" ? "#1a7f37" : "#cf222e"};font-weight:${s === "passed" ? 400 : 700}">${s === "passed" ? "ผ่าน" : "ไม่ผ่าน"}</td>`;
const html = `<html><body style="font:14px sans-serif;margin:16px"><h2>TC-BUG-1 · hw-21b-2ogiw8 · รอบ ② BUG_MODE=1 · รอบ ③ BUG_MODE=0</h2>
<p>คำสั่ง: npx playwright test --grep "TC-(R[1-4]|PRI|G[3-6])-" · รัน ${a.length} / ${b.length} ข้อ · ไม่ผ่าน ${a.filter((x) => x[1] !== "passed").length} / ${b.filter((x) => x[1] !== "passed").length}</p>
<table border=1 cellpadding=3 style="border-collapse:collapse"><tr><th>Test Case</th><th>BUG_MODE=1</th><th>BUG_MODE=0</th></tr>
${a.map(([id, s], i) => `<tr><td>${id}</td>${cell(s)}${cell(b[i][1])}</tr>`).join("")}</table></body></html>`;
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 960, height: 600 }, recordVideo: { dir: "/tmp/bugvid", size: { width: 960, height: 600 } } });
const page = await ctx.newPage(); await page.setContent(html); await page.waitForTimeout(2500);
for (let y = 0; y < 900; y += 150) { await page.mouse.wheel(0, 150); await page.waitForTimeout(700); }
await page.waitForTimeout(1500); const v = await page.video().path(); await ctx.close(); await browser.close(); console.log(v);
