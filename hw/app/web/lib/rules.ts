/**
 * InvoiceFlow business rules (block B04) — pure functions, no DB / no I/O.
 *
 * Spec: hw/docs/REQUIREMENTS.md §2 (G1–G12, R1–R4) · TEST-DATA.md · BUGS-SECRET.md · DESIGN.md §2.4, §3.1
 *
 * Principles (README lines 377–379):
 *  - Boundaries are compared as integers: money in cents, ok_rate as tenths (799 vs 800).
 *  - Character counts are Unicode code points after trimming.
 *  - conf_pct is computed from logprobs of the `gross` value tokens, never printed by the model.
 *
 * BUG_MODE=1 changes exactly 3 rules at the "equal to the line" point (BUGS-SECRET.md):
 *  - BUG-01 R1: D >= 1 → ALERT        (correct: D > 1)
 *  - BUG-02 R2: gross_c > 1,000,000    (correct: gross_c >= 1,000,000)
 *  - BUG-03 G6: accept when P + n < 200 (correct: P + n <= 200)
 *
 * Only erasable TypeScript syntax is used so `node --test` can run the unit tests with type stripping.
 */

// ───────────────────────────── Types ─────────────────────────────

export type FinalStatus = 'OK' | 'WARN' | 'ALERT' | 'INVALID' | 'ERROR';
export type ItemStatus = 'QUEUED' | 'PROCESSING' | FinalStatus;
export type ClassifiedStatus = 'OK' | 'WARN' | 'ALERT' | 'INVALID';
export type Unit = 'U1' | 'U2';
export type Role = 'staff' | 'reviewer' | 'admin';

export const UNITS: readonly Unit[] = ['U1', 'U2'];
export const FINAL_STATUSES: readonly FinalStatus[] = ['OK', 'WARN', 'ALERT', 'INVALID', 'ERROR'];
/** Statuses a reviewer may choose in the override dialog (DESIGN.md §4 part 4). */
export const OVERRIDE_STATUSES: readonly ClassifiedStatus[] = ['OK', 'WARN', 'ALERT', 'INVALID'];

/** The 7 fields read by the model, already normalised (text trimmed / null, money in cents). */
export interface Answer {
  invoice_no: string | null;
  invoice_date: string | null;
  seller: string | null;
  client: string | null;
  net_c: number | null;
  vat_c: number | null;
  gross_c: number | null;
}

export interface RuleOptions {
  /** Override BUG_MODE (tests). Default: process.env.BUG_MODE === '1'. */
  bugMode?: boolean;
}

export function isBugMode(opts?: RuleOptions): boolean {
  if (opts && typeof opts.bugMode === 'boolean') return opts.bugMode;
  return typeof process !== 'undefined' && process.env.BUG_MODE === '1';
}

// ───────────────────────────── Constants ─────────────────────────────

export const G1_MIN_FILES = 1;
export const G1_MAX_FILES = 30;
export const G2_MAX_BYTES = 5 * 1024 * 1024; // 5,242,880
export const G3_MAX_URGENT_FILES = 5;
export const G6_CAPACITY = 200;
export const G6_DRAIN_PER_MINUTE = 8;
export const G6_MIN_RETRY_AFTER = 60;
export const G8_MIN_REASON_CHARS = 10;
export const G10_RED_BELOW_TENTHS = 800; // 80.0
export const R1_MAX_D = 1; // D = 1 still OK
export const R2_HIGH_GROSS_C = 1_000_000; // $10,000.00
export const R3_ALERT_M = 2;
export const G5_MAX_ATTEMPTS = 3;
export const G5_TIMEOUT_MS = 60_000;

const STATUS_RANK: Record<ClassifiedStatus, number> = { OK: 0, WARN: 1, ALERT: 2, INVALID: 3 };

// ───────────────────────────── Text / money normalisation (DESIGN §2.4) ─────────────────────────────

/** Number of Unicode code points (not UTF-16 units). */
export function codePointLength(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

/** Header text field: trim; empty → null; non-string scalars are stringified. */
export function normalizeText(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') {
    const t = v.trim();
    return t === '' ? null : t;
  }
  if (typeof v === 'number' || typeof v === 'boolean') return normalizeText(String(v));
  return null;
}

/**
 * Money string → integer cents (problem file line 166):
 * remove `$` and every whitespace char → `,` becomes the decimal point → × 100 rounded (half up).
 * "$ 192,81" → 19281 · "$ 8 825,67" → 882567 · unparseable → null.
 * Done with integer/string arithmetic so there is no binary floating-point error.
 */
export function parseMoneyToCents(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    return parseMoneyToCents(String(v).replace('.', ','));
  }
  if (typeof v !== 'string') return null;
  const s = v.replace(/\$/g, '').replace(/\s+/gu, '').replace(/,/g, '.');
  const m = /^([+-]?)(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m) return null;
  const sign = m[1] === '-' ? -1 : 1;
  const intPart = m[2] ?? '';
  const fracPart = m[3] ?? '';
  if (intPart === '' && fracPart === '') return null; // "", ".", "$"
  const frac3 = (fracPart + '000').slice(0, 3);
  let cents = Number(intPart || '0') * 100 + Number(frac3.slice(0, 2));
  if (Number(frac3[2]) >= 5) cents += 1; // round half up (on magnitude)
  if (!Number.isSafeInteger(cents)) return null;
  return cents === 0 ? 0 : sign * cents;
}

/** Raw model JSON object → normalised Answer. */
export function toAnswer(obj: Record<string, unknown>): Answer {
  return {
    invoice_no: normalizeText(obj.invoice_no),
    invoice_date: normalizeText(obj.invoice_date),
    seller: normalizeText(obj.seller),
    client: normalizeText(obj.client),
    net_c: parseMoneyToCents(obj.net),
    vat_c: parseMoneyToCents(obj.vat),
    gross_c: parseMoneyToCents(obj.gross),
  };
}

/**
 * Parse `choices[0].message.content`. Returns null when it is not valid JSON or not a plain object
 * (→ the attempt counts as failed under G5 / assumption A-2).
 */
export function parseModelContent(content: unknown): Answer | null {
  if (typeof content !== 'string') return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(content.trim());
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  return toAnswer(parsed as Record<string, unknown>);
}

// ───────────────────────────── conf_pct (DESIGN §2.4 step 4) ─────────────────────────────

export interface LogprobToken {
  token: string;
  logprob: number;
}

const GROSS_RE = /"gross"\s*:\s*("([^"]*)"|null)/;

/**
 * conf_pct = floor(exp(Σ logprob of tokens overlapping the `gross` value) × 100), clamped 0–100.
 * The span excludes the quotes; for `null` the span is the 4 chars `null` (assumption A-4).
 * Returns null when there are no logprobs or the gross key cannot be located (→ failed attempt).
 */
export function computeConfPct(tokens: readonly LogprobToken[] | null | undefined): number | null {
  if (!Array.isArray(tokens) || tokens.length === 0) return null;
  let text = '';
  const starts: number[] = [];
  for (const t of tokens) {
    if (!t || typeof t.token !== 'string' || typeof t.logprob !== 'number' || Number.isNaN(t.logprob)) return null;
    starts.push(text.length);
    text += t.token;
  }
  const m = GROSS_RE.exec(text);
  if (!m) return null;
  const valueStart = m.index + m[0].length - m[1].length;
  let spanStart: number;
  let spanEnd: number;
  if (m[1] === 'null') {
    spanStart = valueStart;
    spanEnd = valueStart + 4;
  } else {
    spanStart = valueStart + 1; // skip opening quote
    spanEnd = spanStart + (m[2] ?? '').length;
  }
  let sum = 0;
  let hit = 0;
  for (let i = 0; i < tokens.length; i++) {
    const a = starts[i];
    const b = a + tokens[i].token.length;
    const overlaps = spanEnd > spanStart ? a < spanEnd && b > spanStart : a <= spanStart && b > spanStart;
    if (overlaps) {
      sum += tokens[i].logprob;
      hit++;
    }
  }
  if (hit === 0) return null;
  const pct = Math.floor(Math.exp(sum) * 100);
  return Math.max(0, Math.min(100, pct));
}

// ───────────────────────────── M · D · R1–R4 · G7 ─────────────────────────────

/** M = number of null header fields (invoice_no, invoice_date, seller, client). */
export function computeM(a: Answer): number {
  return [a.invoice_no, a.invoice_date, a.seller, a.client].filter((v) => v === null).length;
}

/** D = |net_c + vat_c − gross_c| when all three are non-null, else null. */
export function computeD(a: Answer): number | null {
  if (a.net_c === null || a.vat_c === null || a.gross_c === null) return null;
  return Math.abs(a.net_c + a.vat_c - a.gross_c);
}

export interface Classification {
  status: ClassifiedStatus;
  m: number;
  d: number | null;
  /** Rule ids that fired, e.g. ['R1', 'R3'] (for display / debugging). */
  rules: string[];
}

/** G7: most severe wins — INVALID > ALERT > WARN > OK. */
export function worstStatus(...statuses: ClassifiedStatus[]): ClassifiedStatus {
  let worst: ClassifiedStatus = 'OK';
  for (const s of statuses) if (STATUS_RANK[s] > STATUS_RANK[worst]) worst = s;
  return worst;
}

export function classify(a: Answer, opts?: RuleOptions): Classification {
  const bug = isBugMode(opts);
  const m = computeM(a);
  const d = computeD(a);
  const hits: Array<[string, ClassifiedStatus]> = [];

  // R4 — gross unreadable or ≤ 0 → INVALID
  if (a.gross_c === null || a.gross_c <= 0) hits.push(['R4', 'INVALID']);

  // R1 — D > 1 → ALERT   (BUG-01: D >= 1)
  if (d !== null && (bug ? d >= R1_MAX_D : d > R1_MAX_D)) hits.push(['R1', 'ALERT']);

  // R2 — gross_c >= 1,000,000 → at least WARN   (BUG-02: gross_c > 1,000,000)
  if (a.gross_c !== null && (bug ? a.gross_c > R2_HIGH_GROSS_C : a.gross_c >= R2_HIGH_GROSS_C)) {
    hits.push(['R2', 'WARN']);
  }

  // R3 — M = 1 → WARN · M >= 2 → ALERT
  if (m >= R3_ALERT_M) hits.push(['R3', 'ALERT']);
  else if (m === 1) hits.push(['R3', 'WARN']);

  return { status: worstStatus(...hits.map((h) => h[1])), m, d, rules: hits.map((h) => h[0]) };
}

/** Final status for a dispatched item: answer null (G5 exhausted) → ERROR, else classify. */
export function finalStatus(a: Answer | null, opts?: RuleOptions): FinalStatus {
  return a === null ? 'ERROR' : classify(a, opts).status;
}

// ───────────────────────────── G1 · G2 · G3 (submit validation, DESIGN §3.1 step 1) ─────────────────────────────

export type RuleResult = { ok: true } | { ok: false; rule: string; message: string };
const OK: RuleResult = { ok: true };

/** G1: a batch has 1–30 items. */
export function checkBatchSize(n: number): RuleResult {
  if (!Number.isInteger(n) || n < G1_MIN_FILES) {
    return { ok: false, rule: 'G1', message: `ต้องเลือกไฟล์อย่างน้อย ${G1_MIN_FILES} ไฟล์` };
  }
  if (n > G1_MAX_FILES) {
    return { ok: false, rule: 'G1', message: `ส่งได้ไม่เกิน ${G1_MAX_FILES} ไฟล์ต่อชุด (ส่งมา ${n})` };
  }
  return OK;
}

export type ImageKind = 'jpg' | 'png';

/** G2: detect the real image type from magic bytes (not the extension). */
export function detectImageType(bytes: Uint8Array): ImageKind | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= png.length && png.every((b, i) => bytes[i] === b)) return 'png';
  return null;
}

/** G2 size part: ≤ 5,242,880 bytes (and not empty). */
export function checkFileSize(size: number): RuleResult {
  if (!Number.isInteger(size) || size <= 0) return { ok: false, rule: 'G2', message: 'ไฟล์ว่าง' };
  if (size > G2_MAX_BYTES) {
    return { ok: false, rule: 'G2', message: `ไฟล์ใหญ่เกิน 5 MB (${size} ไบต์ · สูงสุด ${G2_MAX_BYTES})` };
  }
  return OK;
}

export interface UploadedFile {
  name: string;
  /** Total size in bytes. */
  size: number;
  /** At least the first 8 bytes of the file (the whole buffer is fine). */
  head: Uint8Array;
}

/** G2 for one file: real JPG/PNG and ≤ 5 MB. */
export function checkFile(f: UploadedFile): RuleResult {
  const size = checkFileSize(f.size);
  if (!size.ok) return { ...size, message: `${f.name}: ${size.message}` };
  if (detectImageType(f.head) === null) {
    return { ok: false, rule: 'G2', message: `${f.name}: ไม่ใช่ไฟล์ JPG หรือ PNG จริง` };
  }
  return OK;
}

/** G3: an urgent batch has at most 5 items. */
export function checkUrgent(n: number, urgent: boolean): RuleResult {
  if (urgent && n > G3_MAX_URGENT_FILES) {
    return { ok: false, rule: 'G3', message: `ชุดด่วนส่งได้ไม่เกิน ${G3_MAX_URGENT_FILES} รายการ (ส่งมา ${n})` };
  }
  return OK;
}

/** G1 + G2 + G3 — atomic: the first violation rejects the whole batch (HTTP 422). */
export function validateBatch(files: readonly UploadedFile[], urgent: boolean): RuleResult {
  const g1 = checkBatchSize(files.length);
  if (!g1.ok) return g1;
  for (const f of files) {
    const g2 = checkFile(f);
    if (!g2.ok) return g2;
  }
  return checkUrgent(files.length, urgent);
}

// ───────────────────────────── G6 (capacity / 429) ─────────────────────────────

export type CapacityResult = { ok: true } | { ok: false; status: 429; retryAfter: number; message: string };

/** Retry-After = max(60, ceil((P + n − 200) / 8) × 60) seconds. */
export function retryAfterSeconds(p: number, n: number): number {
  const over = p + n - G6_CAPACITY;
  return Math.max(G6_MIN_RETRY_AFTER, Math.ceil(over / G6_DRAIN_PER_MINUTE) * 60);
}

/**
 * G6: P = normal (non-urgent) items QUEUED + PROCESSING across U1 and U2.
 * A normal batch of n is accepted when P + n ≤ 200 (BUG-03: P + n < 200). Urgent batches are never limited.
 */
export function checkCapacity(p: number, n: number, urgent: boolean, opts?: RuleOptions): CapacityResult {
  if (urgent) return { ok: true };
  const total = p + n;
  const accept = isBugMode(opts) ? total < G6_CAPACITY : total <= G6_CAPACITY;
  if (accept) return { ok: true };
  const retryAfter = retryAfterSeconds(p, n);
  return {
    ok: false,
    status: 429,
    retryAfter,
    message: `คิวงานปกติเต็ม (ค้าง ${p} + ส่ง ${n} > ${G6_CAPACITY}) ลองใหม่ใน ${retryAfter} วินาที`,
  };
}

// ───────────────────────────── G8 (override) ─────────────────────────────

export function checkOverrideReason(reason: unknown): RuleResult {
  const len = typeof reason === 'string' ? codePointLength(reason.trim()) : 0;
  if (len < G8_MIN_REASON_CHARS) {
    return { ok: false, rule: 'G8', message: `เหตุผลต้องมีอย่างน้อย ${G8_MIN_REASON_CHARS} ตัวอักษร (มี ${len})` };
  }
  return OK;
}

/** G8 (+G12): only a reviewer, a valid target status, and a reason of ≥ 10 code points. */
export function validateOverride(role: Role | null | undefined, newStatus: unknown, reason: unknown): RuleResult {
  if (role !== 'reviewer') return { ok: false, rule: 'G12', message: 'เฉพาะผู้ตรวจทานเท่านั้นที่แก้ผลได้' };
  if (typeof newStatus !== 'string' || !(OVERRIDE_STATUSES as readonly string[]).includes(newStatus)) {
    return { ok: false, rule: 'G8', message: 'สถานะใหม่ต้องเป็น OK WARN ALERT หรือ INVALID' };
  }
  return checkOverrideReason(reason);
}

// ───────────────────────────── G9 · G10 · G11 (daily report) ─────────────────────────────

/**
 * G9 in integer tenths: round_half_up(OK / (OK + WARN + ALERT) × 1000). Denominator 0 → null (NA).
 * floor((2000·ok + den) / (2·den)) is exact half-up rounding for non-negative integers.
 */
export function okRateTenths(ok: number, warn: number, alert: number): number | null {
  const den = ok + warn + alert;
  if (den <= 0) return null;
  return Math.floor((2000 * ok + den) / (2 * den));
}

/** 799 → "79.9" · 1000 → "100.0" · null → "NA". */
export function formatOkRate(tenths: number | null): string {
  if (tenths === null) return 'NA';
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

export function okRateText(ok: number, warn: number, alert: number): string {
  return formatOkRate(okRateTenths(ok, warn, alert));
}

/** G10: red when ok_rate < 80.0 (compared as tenths); NA is never red. */
export function isRed(tenths: number | null): boolean {
  return tenths !== null && tenths < G10_RED_BELOW_TENTHS;
}

export function alertFlag(tenths: number | null): 'red' | 'none' {
  return isRed(tenths) ? 'red' : 'none';
}

const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000; // Asia/Bangkok is UTC+7 with no DST

/** Calendar date (YYYY-MM-DD) of an instant in Asia/Bangkok. */
export function bangkokDate(at: Date | string | number = new Date()): string {
  const t = new Date(at).getTime();
  return new Date(t + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** UTC half-open range [start, end) covering a Bangkok calendar day (for SQL WHERE created_at …). */
export function bangkokDayRangeUtc(date: string): { start: Date; end: Date } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`invalid date ${date}`);
  const start = new Date(Date.parse(`${date}T00:00:00Z`) - BANGKOK_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 24 * 60 * 60 * 1000) };
}

export interface ReportItem {
  unit: Unit;
  /** Current status (after overrides). */
  status: ItemStatus;
  /** Submission time (created_at). */
  created_at: Date | string | number;
}

export interface ReportRow {
  date: string;
  unit: Unit;
  total: number;
  ok: number;
  warn: number;
  alert: number;
  invalid: number;
  error: number;
  /** "80.0" or "NA" */
  ok_rate: string;
  ok_rate_tenths: number | null;
  /** G10 */
  alert_flag: 'red' | 'none';
}

/**
 * Daily report: one row per unit (always U1, U2 unless `units` given). Counts the status after overrides.
 * total = OK + WARN + ALERT + INVALID + ERROR (items still QUEUED/PROCESSING are not counted).
 */
export function buildReportRows(items: readonly ReportItem[], date: string, units: readonly Unit[] = UNITS): ReportRow[] {
  return units.map((unit) => {
    const c = { OK: 0, WARN: 0, ALERT: 0, INVALID: 0, ERROR: 0 };
    for (const it of items) {
      if (it.unit !== unit || bangkokDate(it.created_at) !== date) continue;
      if (it.status in c) c[it.status as FinalStatus]++;
    }
    const tenths = okRateTenths(c.OK, c.WARN, c.ALERT);
    return {
      date,
      unit,
      total: c.OK + c.WARN + c.ALERT + c.INVALID + c.ERROR,
      ok: c.OK,
      warn: c.WARN,
      alert: c.ALERT,
      invalid: c.INVALID,
      error: c.ERROR,
      ok_rate: formatOkRate(tenths),
      ok_rate_tenths: tenths,
      alert_flag: alertFlag(tenths),
    };
  });
}

/** G11 column order. */
export const CSV_COLUMNS = ['date', 'unit', 'total', 'ok', 'warn', 'alert', 'invalid', 'error', 'ok_rate'] as const;

export function reportToCsv(rows: readonly ReportRow[]): string {
  const lines = [CSV_COLUMNS.join(',')];
  for (const r of rows) lines.push(CSV_COLUMNS.map((k) => String(r[k])).join(','));
  return lines.join('\n') + '\n';
}
