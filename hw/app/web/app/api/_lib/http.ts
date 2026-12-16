/**
 * Shared helpers for the API route handlers (block B07). `_lib` is a private folder, so it is not a route.
 */
import { NextResponse } from 'next/server';
import { getSessionUser, type AuthUser } from '@/lib/auth';

export function json(data: unknown, status = 200, headers?: Record<string, string>): NextResponse {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
}

export function error(status: number, message: string, extra?: Record<string, unknown>, headers?: Record<string, string>) {
  return json({ error: message, ...extra }, status, headers);
}

export type Guard<T> = { ok: true; value: T } | { ok: false; response: NextResponse };

/**
 * Logged-in user that passes `allowed` (G12).
 * No session → 401 · logged in but not allowed → 403.
 */
export async function requireUser(allowed: (u: AuthUser) => boolean = () => true): Promise<Guard<AuthUser>> {
  const user = await getSessionUser();
  if (!user) return { ok: false, response: error(401, 'ต้องเข้าสู่ระบบก่อน') };
  if (!allowed(user)) return { ok: false, response: error(403, 'ไม่มีสิทธิ์', { rule: 'G12' }) };
  return { ok: true, value: user };
}

/** Test API guard: ENABLE_TEST_API=1 and `X-Test-Key` equal to TEST_KEY, else 403. */
export function testApiAllowed(req: Request): boolean {
  if (process.env.ENABLE_TEST_API !== '1') return false;
  const expected = process.env.TEST_KEY || 'hw-test-key';
  return req.headers.get('x-test-key') === expected;
}

/** Parse a JSON body or (for plain HTML forms) form data into a flat object. */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const type = req.headers.get('content-type') ?? '';
  try {
    if (type.includes('application/json')) {
      const v = await req.json();
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
    }
    if (type.includes('form')) {
      const fd = await req.formData();
      const out: Record<string, unknown> = {};
      for (const [k, v] of fd.entries()) if (typeof v === 'string') out[k] = v;
      return out;
    }
    const text = await req.text();
    if (!text.trim()) return {};
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** true for checkbox / query style truthy values. */
export function truthy(v: unknown): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v !== 'string') return false;
  return ['1', 'true', 'on', 'yes'].includes(v.trim().toLowerCase());
}

/** True when the request came from a classic HTML form post (not fetch with JSON). */
export function isHtmlFormPost(req: Request): boolean {
  const type = req.headers.get('content-type') ?? '';
  const accept = req.headers.get('accept') ?? '';
  return type.includes('application/x-www-form-urlencoded') && accept.includes('text/html');
}
