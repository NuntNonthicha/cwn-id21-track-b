import { NextResponse } from 'next/server';
import { createSession, SESSION_COOKIE, sessionCookieOptions, verifyCredentials } from '@/lib/auth';
import { landingPage } from '@/lib/permissions';
import { error, isHtmlFormPost, json, readBody } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/auth/login  body {username, password} (JSON or form)
 * 200 {user, redirect} + session cookie · wrong credentials → 401 (V1: wrong password cannot log in).
 * A classic HTML form post gets a 303 redirect instead (landing page, or /login?error=1).
 */
export async function POST(req: Request) {
  const htmlForm = isHtmlFormPost(req);
  const body = await readBody(req);
  const user = await verifyCredentials(body.username, body.password);
  if (!user) {
    if (htmlForm) return NextResponse.redirect(new URL('/login?error=1', req.url), 303);
    return error(401, 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
  }
  const token = await createSession(user.id);
  const redirect = landingPage(user);
  const res = htmlForm
    ? NextResponse.redirect(new URL(redirect, req.url), 303)
    : json({ user: { username: user.username, role: user.role, unit: user.unit }, redirect });
  res.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return res;
}
