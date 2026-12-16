# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 02-rules.spec.ts >> TC-R2-2 n934579_v65421_g1000000_m0.jpg → WARN (M 0 · D 0)
- Location: specs/02-rules.spec.ts:28:3

# Error details

```
Error: data-status

expect(received).toBe(expected) // Object.is equality

Expected: "WARN"
Received: "OK"
```

```
Error: data-original-status

expect(received).toBe(expected) // Object.is equality

Expected: "WARN"
Received: "OK"
```

# Page snapshot

```yaml
- generic [active] [ref=f4e1]:
  - banner [ref=f4e2]:
    - link [ref=f4e3] [cursor=pointer]:
      - /url: /
      - img "InvoiceFlow" [ref=f4e4]
      - text: InvoiceFlow
    - navigation [ref=f4e5]:
      - link "ส่งงาน" [ref=f4e6] [cursor=pointer]:
        - /url: /submit
      - link "ผล" [ref=f4e7] [cursor=pointer]:
        - /url: ""
    - generic [ref=f4e8]:
      - generic [ref=f4e9]: staff1 · ผู้ส่งงาน · U1
      - button "ออกจากระบบ" [ref=f4e11] [cursor=pointer]
  - main [ref=f4e12]:
    - generic [ref=f4e13]:
      - heading "ผลการอ่านใบแจ้งหนี้" [level=1] [ref=f4e14]
      - paragraph [ref=f4e15]: แผนก U1 · ทั้งหมด 1 รายการ
      - table [ref=f4e17]:
        - rowgroup [ref=f4e18]:
          - row [ref=f4e19]:
            - columnheader "ไฟล์" [ref=f4e20]
            - columnheader "แผนก" [ref=f4e21]
            - columnheader "ด่วน" [ref=f4e22]
            - columnheader "สถานะ" [ref=f4e23]
            - columnheader "สถานะเดิม" [ref=f4e24]
            - columnheader "เลขที่" [ref=f4e25]
            - columnheader "วันที่" [ref=f4e26]
            - columnheader "ผู้ขาย" [ref=f4e27]
            - columnheader "ผู้ซื้อ" [ref=f4e28]
            - columnheader "ยอดก่อนภาษี" [ref=f4e29]
            - columnheader "ภาษี" [ref=f4e30]
            - columnheader "ยอดรวม" [ref=f4e31]
            - columnheader "M" [ref=f4e32]
            - columnheader "D" [ref=f4e33]
            - columnheader "conf_pct" [ref=f4e34]
            - columnheader "seq" [ref=f4e35]
            - columnheader "ครั้ง" [ref=f4e36]
            - columnheader "upstream" [ref=f4e37]
            - columnheader "request id" [ref=f4e38]
            - columnheader "ส่งเมื่อ" [ref=f4e39]
        - rowgroup [ref=f4e40]:
          - row [ref=f4e41]:
            - cell "n934579_v65421_g1000000_m0.jpg" [ref=f4e42]
            - cell "U1" [ref=f4e43]
            - cell "—" [ref=f4e44]
            - cell "OK" [ref=f4e45]
            - cell "OK" [ref=f4e47]
            - cell "MOCK" [ref=f4e48]
            - cell "MOCK" [ref=f4e49]
            - cell "MOCK" [ref=f4e50]
            - cell "MOCK" [ref=f4e51]
            - cell "$9,345.79" [ref=f4e52]
            - cell "$654.21" [ref=f4e53]
            - cell "$10,000.00" [ref=f4e54]
            - cell "0" [ref=f4e55]
            - cell "0" [ref=f4e56]
            - cell "90%" [ref=f4e57]
            - cell "1" [ref=f4e58]
            - cell "1" [ref=f4e59]
            - cell "172.19.0.3:8000" [ref=f4e60]
            - cell "2e78a648e32b3eac0a087e9a90487d95" [ref=f4e61]
            - cell "2026-12-16 14:47:50" [ref=f4e62]
  - contentinfo [ref=f4e63]: hw-21b-2ogiw8 · mock · 2e677cc · 2026-12-16T07:47:51.794Z
  - alert [ref=f4e64]
```

# Test source

```ts
  1  | /** §4.2 — shared steps S-R: RESET → LOGIN(staff1) → SUBMIT([f]) = 201 → WAIT_FINAL(60) → check ROW(f). */
  2  | import { test, expect } from '@playwright/test';
  3  | import { attrs, LOGIN, RESET, rowCells, SUBMIT, WAIT_FINAL } from '../helpers';
  4  | 
  5  | 
  6  | // [id, file, status, M, D ('—' = null), extra amounts check]
  7  | const CASES: Array<[string, string, string, string, string, string?]> = [
  8  |   ['TC-R1-1', 'n10000_v700_g10700_m0.jpg', 'OK', '0', '0'],
  9  |   ['TC-R1-2', 'n10000_v700_g10701_m0.jpg', 'OK', '0', '1'],
  10 |   ['TC-R1-3', 'n10000_v700_g10702_m0.jpg', 'ALERT', '0', '2'],
  11 |   ['TC-R1-4', 'n10000_v700_g10698_m0.jpg', 'ALERT', '0', '2'],
  12 |   ['TC-R2-1', 'n934579_v65420_g999999_m0.jpg', 'OK', '0', '0'],
  13 |   ['TC-R2-2', 'n934579_v65421_g1000000_m0.jpg', 'WARN', '0', '0'],
  14 |   ['TC-R2-3', 'n934579_v65422_g1000001_m0.jpg', 'WARN', '0', '0'],
  15 |   ['TC-R3-1', 'n10000_v700_g10700_m0.jpg', 'OK', '0', '0'],
  16 |   ['TC-R3-2', 'n10000_v700_g10700_m1.jpg', 'WARN', '1', '0'],
  17 |   ['TC-R3-3', 'n10000_v700_g10700_m2.jpg', 'ALERT', '2', '0'],
  18 |   ['TC-R4-1', 'n0_v0_g0_m0.jpg', 'INVALID', '0', '—'],
  19 |   ['TC-R4-2', 'n1_v0_g1_m0.jpg', 'OK', '0', '0'],
  20 |   ['TC-R4-3', 'n2_v0_g2_m0.jpg', 'OK', '0', '0'],
  21 |   ['TC-PRI-1', 'n934579_v65421_g1000000_m2.jpg', 'ALERT', '2', '0'],
  22 |   ['TC-PRI-2', 'n10000_v700_g0_m2.jpg', 'INVALID', '2', '—'],
  23 |   ['TC-MOCK-1', 'scan.jpg', 'OK', '0', '0', 'amounts'],
  24 |   ['TC-MOCK-2', 'n10000_v700_g10702_m0_a.jpg', 'ALERT', '0', '2'],
  25 | ];
  26 | 
  27 | for (const [id, f, status, m, d, extra] of CASES) {
  28 |   test(`${id} ${f} → ${status} (M ${m} · D ${d})`, async ({ page, request }) => {
  29 |     await RESET(request);
  30 |     await LOGIN(page, 'staff1');
  31 |     expect((await SUBMIT(page, [f])).status).toBe(201);
  32 |     await WAIT_FINAL(page, [f], 60);
  33 |     const a = await attrs(page, f, ['status', 'original-status', 'attempts', 'conf-pct']);
  34 |     const c = await rowCells(page, f);
  35 |     expect.soft(a.status, 'data-status').toBe(status);
> 36 |     expect.soft(a['original-status'], 'data-original-status').toBe(status);
     |                                                               ^ Error: data-original-status
  37 |     expect.soft(a.attempts, 'data-attempts').toBe('1');
  38 |     expect.soft(c['M'], 'M column').toBe(m);
  39 |     expect.soft(c['D'], 'D column').toBe(d);
  40 |     expect.soft(c['conf_pct'], 'conf_pct column').toBe('90%');
  41 |     if (extra === 'amounts') {
  42 |       expect.soft(c['ยอดก่อนภาษี']).toContain('100.00');
  43 |       expect.soft(c['ภาษี']).toContain('7.00');
  44 |       expect.soft(c['ยอดรวม']).toContain('107.00');
  45 |     }
  46 |     await ROW_HIGHLIGHT(page, f);
  47 |   });
  48 | }
  49 | 
  50 | /** Scroll the checked row into view so the video/GIF shows it. */
  51 | async function ROW_HIGHLIGHT(page: import('@playwright/test').Page, f: string) {
  52 |   const row = page.locator(`[data-testid=result-row][data-item="${f}"]`);
  53 |   await row.scrollIntoViewIfNeeded();
  54 |   await row.evaluate((e) => ((e as HTMLElement).style.outline = '3px solid #e91e63'));
  55 |   await page.waitForTimeout(800);
  56 | }
  57 | 
  58 | test('TC-READ-1 ช่องที่อ่านได้ 7 ช่อง · conf_pct · header ถูกเก็บ', async ({ page, request }) => {
  59 |   const f = 'n10000_v700_g10700_m1_r1.jpg';
  60 |   await RESET(request);
  61 |   await LOGIN(page, 'staff1');
  62 |   expect((await SUBMIT(page, [f])).status).toBe(201);
  63 |   await WAIT_FINAL(page, [f]);
  64 |   const c = await rowCells(page, f);
  65 |   const a = await attrs(page, f, ['status', 'unit', 'urgent', 'seq', 'attempts', 'request-id', 'upstream']);
  66 |   expect.soft(c['เลขที่'], 'invoice_no null').toBe('—');
  67 |   expect.soft(c['วันที่']).toBe('MOCK');
  68 |   expect.soft(c['ผู้ขาย']).toBe('MOCK');
  69 |   expect.soft(c['ผู้ซื้อ']).toBe('MOCK');
  70 |   expect.soft(c['ยอดก่อนภาษี']).toContain('100.00');
  71 |   expect.soft(c['ภาษี']).toContain('7.00');
  72 |   expect.soft(c['ยอดรวม']).toContain('107.00');
  73 |   expect.soft(c['conf_pct']).toBe('90%');
  74 |   expect.soft(c['M']).toBe('1');
  75 |   expect.soft(c['D']).toBe('0');
  76 |   expect.soft(a.status).toBe('WARN');
  77 |   expect.soft(a.unit).toBe('U1');
  78 |   expect.soft(a.urgent).toBe('false');
  79 |   expect.soft(a.seq).toBe('1');
  80 |   expect.soft(a.attempts).toBe('1');
  81 |   expect.soft(a['request-id']).toMatch(/^[0-9a-f]{32}$/);
  82 |   expect.soft(a.upstream).toMatch(/^\S+:\d+$/);
  83 |   await ROW_HIGHLIGHT(page, f);
  84 | });
  85 | 
```