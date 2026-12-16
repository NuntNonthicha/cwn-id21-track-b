/**
 * Read-side queries shared by the API routes (block B07). Pages (B08) may import these too:
 *   import { listResults, loadReport, loadTelemetry } from '@/app/api/_lib/queries';
 * Callers must check permissions (lib/permissions.ts) first.
 */
import { pool } from '@/lib/db';
import { bangkokDate, bangkokDayRangeUtc, buildReportRows, type ItemStatus, type ReportRow, type Unit } from '@/lib/rules';

// ───────────────────────────── /results ─────────────────────────────

export interface ResultItem {
  id: string;
  batch_id: string;
  file_name: string;
  unit: Unit;
  urgent: boolean;
  status: ItemStatus;
  original_status: string | null;
  /** dispatch_seq · null until first pickup (data-seq empty) */
  seq: number | null;
  attempts: number;
  upstream: string | null;
  request_id: string | null;
  invoice_no: string | null;
  invoice_date: string | null;
  seller: string | null;
  client: string | null;
  net_c: number | null;
  vat_c: number | null;
  gross_c: number | null;
  conf_pct: number | null;
  m: number | null;
  d: number | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
  /** Latest override (G8) or null. */
  override: { prev_status: string; new_status: string; reason: string; by: string; at: string } | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

/** All items in the given units, newest first, no paging (≥ 300 rows). */
export async function listResults(units: readonly Unit[], opts: { batchId?: string; itemId?: string } = {}): Promise<ResultItem[]> {
  if (units.length === 0) return [];
  const params: unknown[] = [units];
  let where = 'i.unit = ANY($1::text[])';
  if (opts.batchId) {
    params.push(opts.batchId);
    where += ` AND i.batch_id = $${params.length}::uuid`;
  }
  if (opts.itemId) {
    params.push(opts.itemId);
    where += ` AND i.id = $${params.length}::uuid`;
  }
  const { rows } = await pool.query(
    `SELECT i.*, o.prev_status AS o_prev, o.new_status AS o_new, o.reason AS o_reason,
            o.created_at AS o_at, a.username AS o_by
       FROM items i
       LEFT JOIN LATERAL (
         SELECT * FROM overrides WHERE item_id = i.id ORDER BY created_at DESC, id DESC LIMIT 1
       ) o ON true
       LEFT JOIN accounts a ON a.id = o.overridden_by
      WHERE ${where}
      ORDER BY i.created_at DESC, i.enqueue_order DESC`,
    params,
  );
  return rows.map((r) => ({
    id: r.id,
    batch_id: r.batch_id,
    file_name: r.file_name,
    unit: r.unit,
    urgent: r.urgent,
    status: r.status,
    original_status: r.original_status,
    seq: num(r.dispatch_seq),
    attempts: r.attempts,
    upstream: r.x_upstream,
    request_id: r.request_id,
    invoice_no: r.invoice_no,
    invoice_date: r.invoice_date,
    seller: r.seller,
    client: r.client,
    net_c: num(r.net_c),
    vat_c: num(r.vat_c),
    gross_c: num(r.gross_c),
    conf_pct: num(r.conf_pct),
    m: num(r.m_missing),
    d: num(r.d_diff),
    error_message: r.error_message,
    created_at: new Date(r.created_at).toISOString(),
    completed_at: r.completed_at ? new Date(r.completed_at).toISOString() : null,
    override: r.o_new
      ? { prev_status: r.o_prev, new_status: r.o_new, reason: r.o_reason, by: r.o_by, at: new Date(r.o_at).toISOString() }
      : null,
  }));
}

// ───────────────────────────── /report ─────────────────────────────

/** ?date=YYYY-MM-DD from the request, default today in Asia/Bangkok · invalid → null (400). */
export function reportDate(req: Request): string | null {
  const raw = new URL(req.url).searchParams.get('date');
  if (!raw) return bangkokDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`))) return null;
  return raw;
}

/** Daily report rows (U1, U2) for a Bangkok date — counts the status after overrides (G9–G11). */
export async function loadReport(date: string): Promise<ReportRow[]> {
  const { start, end } = bangkokDayRangeUtc(date);
  const { rows } = await pool.query<{ unit: Unit; status: ItemStatus; created_at: Date }>(
    `SELECT unit, status, created_at FROM items WHERE created_at >= $1 AND created_at < $2`,
    [start, end],
  );
  return buildReportRows(rows, date);
}

// ───────────────────────────── /telemetry ─────────────────────────────

export interface UpstreamRow {
  upstream: string;
  state: 'up' | 'down';
  count: number;
  last_ok: boolean | null;
  last_response_at: string | null;
}

export interface Telemetry {
  /** telemetry-pending: normal (non-urgent) items QUEUED + PROCESSING */
  pending: number;
  urgent_pending: number;
  dispatcher_paused: boolean;
  upstreams: UpstreamRow[];
}

const RECENT_MS = 30_000;

/**
 * DESIGN §3.4: one row per upstream · `down` when the last request to it failed, or it has no response in the
 * last 30 s while another upstream has · else `up`.
 * Placeholder rows that never answered are hidden once ≥ 2 upstreams have answered (seed names vs real
 * `X-Upstream` addresses).
 */
export async function loadTelemetry(): Promise<Telemetry> {
  const [q, t, s] = await Promise.all([
    pool.query<{ pending: number; urgent_pending: number }>(
      `SELECT count(*) FILTER (WHERE urgent = false)::int AS pending,
              count(*) FILTER (WHERE urgent = true)::int AS urgent_pending
         FROM items WHERE status IN ('QUEUED','PROCESSING')`,
    ),
    pool.query<{ upstream: string; response_count: number; last_ok: boolean | null; last_response_at: Date | null; now: Date }>(
      `SELECT upstream, response_count, last_ok, last_response_at, now() AS now FROM telemetry ORDER BY upstream`,
    ),
    pool.query<{ value: string }>(`SELECT value FROM system_state WHERE key = 'dispatcher_paused'`),
  ]);
  let rows = t.rows;
  const answered = rows.filter((r) => r.last_response_at !== null);
  if (answered.length >= 2) rows = answered;
  const nowMs = rows[0] ? new Date(rows[0].now).getTime() : Date.now();
  const recent = (r: (typeof rows)[number]) => r.last_response_at !== null && nowMs - new Date(r.last_response_at).getTime() <= RECENT_MS;
  const upstreams = rows.map((r) => {
    const othersRecent = rows.some((o) => o !== r && recent(o));
    const down = r.last_ok === false || (!recent(r) && othersRecent);
    return {
      upstream: r.upstream,
      state: down ? ('down' as const) : ('up' as const),
      count: r.response_count,
      last_ok: r.last_ok,
      last_response_at: r.last_response_at ? new Date(r.last_response_at).toISOString() : null,
    };
  });
  return {
    pending: q.rows[0]?.pending ?? 0,
    urgent_pending: q.rows[0]?.urgent_pending ?? 0,
    dispatcher_paused: s.rows[0]?.value === 'true',
    upstreams,
  };
}
