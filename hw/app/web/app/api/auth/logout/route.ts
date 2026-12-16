import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { deleteSession, SESSION_COOKIE, sessionCookieOptions } from '@/lib/auth';
import { isHtmlFormPost, json } from '../../_lib/http';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** POST /api/auth/logout → deletes the session and clears the cookie. */
export async function POST(req: Request) {
  const store = await cookies();
  await deleteSession(store.get(SESSION_COOKIE)?.value);
  const res = isHtmlFormPost(req) ? NextResponse.redirect(new URL('/login', req.url), 303) : json({ ok: true, redirect: '/login' });
  res.cookies.set(SESSION_COOKIE, '', sessionCookieOptions(0));
  return res;
}
