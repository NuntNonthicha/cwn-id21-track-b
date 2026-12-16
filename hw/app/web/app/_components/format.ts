/** Display helpers (block B08). Money is stored in cents (bigint) and shown in dollars. */
export function dollars(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '—';
  const neg = cents < 0;
  const abs = Math.abs(Math.trunc(cents));
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const frac = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}$${whole}.${frac}`;
}

export function text(v: string | number | null | undefined): string {
  return v === null || v === undefined || v === '' ? '—' : String(v);
}

/** ISO → "YYYY-MM-DD HH:MM:SS" in Asia/Bangkok (UTC+7, no DST). */
export function bkkTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  return new Date(t + 7 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19);
}
