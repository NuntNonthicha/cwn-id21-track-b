# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: 06-g6.spec.ts >> TC-G6-1 P + n = 199 และ 200 รับ · P นับทั้ง U1 และ U2
- Location: specs/06-g6.spec.ts:12:1

# Error details

```
Error: staff2 batch 4 (P+n=200)

expect(received).toBe(expected) // Object.is equality

Expected: 201
Received: 429
```

# Page snapshot

```yaml
- generic [active] [ref=f11e1]:
  - banner [ref=f11e2]:
    - link [ref=f11e3] [cursor=pointer]:
      - /url: /
      - img "InvoiceFlow" [ref=f11e4]
      - text: InvoiceFlow
    - navigation [ref=f11e5]:
      - link "ส่งงาน" [ref=f11e6] [cursor=pointer]:
        - /url: ""
      - link "ผล" [ref=f11e7] [cursor=pointer]:
        - /url: /results
    - generic [ref=f11e8]:
      - generic [ref=f11e9]: staff2 · ผู้ส่งงาน · U2
      - button "ออกจากระบบ" [ref=f11e11] [cursor=pointer]
  - main [ref=f11e12]:
    - generic [ref=f11e13]:
      - heading "ส่งใบแจ้งหนี้" [level=1] [ref=f11e14]
      - paragraph [ref=f11e15]: แผนก U2 · ชุดละ 1–30 ไฟล์ · JPG หรือ PNG ไม่เกิน 5 MB ต่อไฟล์ · ชุดด่วนได้ไม่เกิน 5 ไฟล์
      - generic [ref=f11e16]:
        - generic [ref=f11e17]:
          - text: ไฟล์ภาพใบแจ้งหนี้
          - button "ไฟล์ภาพใบแจ้งหนี้" [ref=f11e18]
        - generic [ref=f11e19]:
          - checkbox "งานด่วน (ไม่เกิน 5 ไฟล์)" [ref=f11e20]
          - text: งานด่วน (ไม่เกิน 5 ไฟล์)
        - alert [ref=f11e21]: "[G6] คิวงานปกติเต็ม (ค้าง 199 + ส่ง 1 > 200) ลองใหม่ใน 60 วินาที · ลองใหม่ใน 60 วินาที"
        - button "ส่งงาน" [ref=f11e23] [cursor=pointer]
  - contentinfo [ref=f11e24]: hw-21b-2ogiw8 · mock · 2e677cc · 2026-12-16T07:48:58.715Z
  - alert [ref=f11e25]
```

# Test source

```ts
  28  |   expect(r.status(), 'RESUME').toBe(200);
  29  | }
  30  | 
  31  | const current = new WeakMap<Page, string>();
  32  | 
  33  | /** LOGIN(u) on the same page (one page per test → one video). Clears the previous session first. */
  34  | export async function LOGIN(page: Page, user: string) {
  35  |   if (current.get(page) === user) return;
  36  |   await page.context().clearCookies();
  37  |   await page.goto(`${BASE}/login`);
  38  |   await page.getByTestId('login-username').fill(user);
  39  |   await page.getByTestId('login-password').fill(PASS);
  40  |   await page.getByTestId('login-submit').click();
  41  |   await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  42  |   await expect(page.getByTestId('login-error')).toHaveCount(0);
  43  |   current.set(page, user);
  44  | }
  45  | export function forgetLogin(page: Page) {
  46  |   current.delete(page);
  47  | }
  48  | 
  49  | export interface SubmitResult {
  50  |   status: number;
  51  |   retryAfter: string | null;
  52  | }
  53  | 
  54  | /** SUBMIT(files[, urgent]) through the UI; returns the POST /api/batches status and Retry-After. */
  55  | export async function SUBMIT(page: Page, names: string[], urgent = false): Promise<SubmitResult> {
  56  |   const files = makeFiles(names);
  57  |   await page.goto(`${BASE}/submit`);
  58  |   if (files.length) await page.getByTestId('submit-files').setInputFiles(files);
  59  |   if (urgent) await page.getByTestId('submit-urgent').check();
  60  |   const respP = page.waitForResponse((r) => r.url().endsWith('/api/batches') && r.request().method() === 'POST', { timeout: 60_000 });
  61  |   await page.getByTestId('submit-send').click();
  62  |   const resp = await respP;
  63  |   const out = { status: resp.status(), retryAfter: resp.headers()['retry-after'] ?? null };
  64  |   if (out.status === 201) await expect(page.getByTestId('submit-success')).toBeVisible();
  65  |   else await expect(page.getByTestId('submit-error')).toBeVisible();
  66  |   return out;
  67  | }
  68  | 
  69  | export const ROW = (page: Page, f: string) => page.locator(`[data-testid=result-row][data-item="${f}"]`);
  70  | 
  71  | /** WAIT_FINAL(t): reload /results every 1 s until every row of `names` has a final data-status. */
  72  | export async function WAIT_FINAL(page: Page, names: string[], t = 60) {
  73  |   const deadline = Date.now() + t * 1000;
  74  |   const want = new Set(names);
  75  |   for (;;) {
  76  |     await page.goto(`${BASE}/results`);
  77  |     const rows = await page.locator('[data-testid=result-row]').evaluateAll((els) =>
  78  |       els.map((e) => [e.getAttribute('data-item'), e.getAttribute('data-status')] as const),
  79  |     );
  80  |     const done = rows.filter(([f, s]) => want.has(f ?? '') && FINAL.includes(s ?? '')).length;
  81  |     const seen = rows.filter(([f]) => want.has(f ?? '')).length;
  82  |     if (seen >= want.size && done >= want.size) return;
  83  |     if (Date.now() > deadline) throw new Error(`WAIT_FINAL(${t}): ${done}/${want.size} final (${seen} rows seen)`);
  84  |     await page.waitForTimeout(1000);
  85  |   }
  86  | }
  87  | 
  88  | /** COUNT(u): LOGIN(u) → /results → number of result-row. */
  89  | export async function COUNT(page: Page, user: string): Promise<number> {
  90  |   await LOGIN(page, user);
  91  |   await page.goto(`${BASE}/results`);
  92  |   return page.locator('[data-testid=result-row]').count();
  93  | }
  94  | 
  95  | /** API(u): a request context holding u's session cookie (logged in through the same login endpoint the form uses). */
  96  | export async function API(user: string): Promise<APIRequestContext> {
  97  |   const ctx = await pwRequest.newContext({ baseURL: BASE });
  98  |   const r = await ctx.post('/api/auth/login', { data: { username: user, password: PASS }, headers: { Accept: 'application/json' } });
  99  |   expect(r.status(), `API(${user}) login`).toBe(200);
  100 |   return ctx;
  101 | }
  102 | 
  103 | /** Text of the result-row cells keyed by the table header. */
  104 | export async function rowCells(page: Page, f: string): Promise<Record<string, string>> {
  105 |   const heads = (await page.locator('[data-testid=result-table] thead th').allTextContents()).map((s) => s.trim());
  106 |   const cells = (await ROW(page, f).locator('td').allTextContents()).map((s) => s.trim());
  107 |   return Object.fromEntries(heads.map((h, i) => [h, cells[i] ?? '']));
  108 | }
  109 | 
  110 | export async function attrs(page: Page, f: string, names: string[]): Promise<Record<string, string | null>> {
  111 |   const row = ROW(page, f);
  112 |   const out: Record<string, string | null> = {};
  113 |   for (const n of names) out[n] = await row.getAttribute(`data-${n}`);
  114 |   return out;
  115 | }
  116 | 
  117 | /** FILL200: PAUSE → staff1 4 × 30 (_p001…_p120) → staff2 30 + 30 + 19 (_q001…_q079) → staff2 1 (_q080). All must be 201. */
  118 | export async function FILL200(page: Page, request: APIRequestContext) {
  119 |   await PAUSE(request);
  120 |   await LOGIN(page, 'staff1');
  121 |   const p = seq(`${OKF}p`, 1, 120, 3);
  122 |   for (let i = 0; i < 4; i++) expect((await SUBMIT(page, p.slice(i * 30, i * 30 + 30))).status, `staff1 batch ${i + 1}`).toBe(201);
  123 |   await LOGIN(page, 'staff2');
  124 |   const q = seq(`${OKF}q`, 1, 80, 3);
  125 |   expect((await SUBMIT(page, q.slice(0, 30))).status, 'staff2 batch 1').toBe(201);
  126 |   expect((await SUBMIT(page, q.slice(30, 60))).status, 'staff2 batch 2').toBe(201);
  127 |   expect((await SUBMIT(page, q.slice(60, 79))).status, 'staff2 batch 3 (P+n=199)').toBe(201);
> 128 |   expect((await SUBMIT(page, q.slice(79, 80))).status, 'staff2 batch 4 (P+n=200)').toBe(201);
      |                                                                                    ^ Error: staff2 batch 4 (P+n=200)
  129 | }
  130 | 
  131 | /** NGINX `log_format hw`: request_id|msec|upstream_addr|upstream_response_time|request_time|status|method|uri|tag */
  132 | export function nginxLinesSince(t0: number) {
  133 |   const text = fs.readFileSync(NGINX_LOG, 'utf8');
  134 |   return text
  135 |     .split('\n')
  136 |     .filter(Boolean)
  137 |     .map((line) => {
  138 |       const f = line.split('|');
  139 |       return { line, msec: Number(f[1]), upstream: f[2], status: f[5], method: f[6], uri: f[7] };
  140 |     })
  141 |     .filter((l) => l.msec >= t0);
  142 | }
  143 | 
  144 | /** Today in Asia/Bangkok (UTC+7, no DST) as YYYY-MM-DD. */
  145 | export function bangkokToday(): string {
  146 |   return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  147 | }
  148 | 
  149 | /** Final URL is /login or the response was 403 (G12 "no permission"). */
  150 | export async function expectDenied(page: Page, urlPath: string) {
  151 |   const resp = await page.goto(`${BASE}${urlPath}`);
  152 |   const denied = new URL(page.url()).pathname === '/login' || resp?.status() === 403;
  153 |   expect(denied, `${urlPath} → ${page.url()} (${resp?.status()})`).toBe(true);
  154 | }
  155 | 
```