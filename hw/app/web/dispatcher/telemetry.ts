/**
 * Telemetry helpers (DESIGN.md §3.3 last bullet, §3.4). Pure parts + SQL text; the table is `telemetry`
 * (schema.sql · = UPSTREAM_STATS in the ER diagram), keyed by the exact X-Upstream value.
 */

export const DOWN_SILENCE_MS = 30_000;

/**
 * Split an NGINX `$upstream_addr` value. Servers tried in turn are separated by ", ", internal redirects by " : ".
 * The last address is the one that produced the response; earlier ones failed (proxy_next_upstream).
 * "" / "-" / null → [].
 */
export function parseUpstreamAddr(v: string | null | undefined): string[] {
  if (!v) return [];
  return v
    .split(/\s*,\s*|\s+:\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== '' && s !== '-');
}

export interface UpstreamRow {
  upstream: string;
  response_count: number;
  last_ok: boolean | null;
  last_response_at: Date | string | null;
}

export type UpstreamState = 'up' | 'down';

/**
 * §3.4: `down` when the last request to that upstream failed, or it has not answered in the last 30 s while another
 * upstream has. Otherwise `up`.
 */
export function upstreamStates(rows: readonly UpstreamRow[], now: number = Date.now()): Array<UpstreamRow & { state: UpstreamState }> {
  const recent = (r: UpstreamRow) =>
    r.last_response_at !== null && now - new Date(r.last_response_at).getTime() <= DOWN_SILENCE_MS;
  return rows.map((r) => {
    const othersRecent = rows.some((o) => o.upstream !== r.upstream && recent(o));
    const down = r.last_ok === false || (!recent(r) && othersRecent);
    return { ...r, state: down ? 'down' : 'up' };
  });
}

/** One response received from `upstream` (counts it, sets last_ok). Params: $1 upstream, $2 ok. */
export const SQL_RECORD_RESPONSE = `
INSERT INTO telemetry (upstream, response_count, last_ok, last_response_at)
VALUES ($1, 1, $2, now())
ON CONFLICT (upstream) DO UPDATE
   SET response_count = telemetry.response_count + 1,
       last_ok = EXCLUDED.last_ok,
       last_response_at = now()`;

/** An upstream NGINX tried first but that failed (no response from it). Param: $1 upstream. */
export const SQL_RECORD_SKIPPED = `
INSERT INTO telemetry (upstream, response_count, last_ok, last_response_at)
VALUES ($1, 0, false, NULL)
ON CONFLICT (upstream) DO UPDATE SET last_ok = false`;

/**
 * Upstream keys exactly as NGINX reports them in X-Upstream ($upstream_addr = IP:port), so the seeded
 * /telemetry rows are the same rows the Dispatcher counts. Host names are resolved to IPv4; a name that
 * does not resolve is kept as written.
 */
export async function upstreamKeys(spec = process.env.TELEMETRY_UPSTREAMS || 'mock-ai-0:8000,mock-ai-1:8000'): Promise<string[]> {
  const { lookup } = await import('node:dns/promises');
  return Promise.all(spec.split(',').map((s) => s.trim()).filter(Boolean).map(async (hp) => {
    const i = hp.lastIndexOf(':');
    try { return `${(await lookup(hp.slice(0, i), { family: 4 })).address}${hp.slice(i)}`; } catch { return hp; }
  }));
}

/** Keep one telemetry row per configured upstream and drop stale rows (reset also zeroes the counters). */
export async function syncTelemetryRows(q: { query: (sql: string, args: unknown[]) => Promise<unknown> }, resetCounts: boolean): Promise<void> {
  const keys = await upstreamKeys();
  await q.query('DELETE FROM telemetry WHERE NOT (upstream = ANY($1::text[]))', [keys]);
  await q.query(`INSERT INTO telemetry (upstream) SELECT unnest($1::text[]) ON CONFLICT (upstream) DO ${
    resetCounts ? 'UPDATE SET response_count = 0, last_ok = NULL, last_response_at = NULL' : 'NOTHING'}`, [keys]);
}
