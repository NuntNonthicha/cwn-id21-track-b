/**
 * Session auth (block B07) — shared by API routes and server components / pages.
 *
 * - Passwords are bcrypt hashes made by pgcrypto in web/db/seed.sql, so they are verified in SQL
 *   with `crypt(password, password_hash) = password_hash` (no extra npm dependency).
 * - A session is a random token in the `sessions` table, sent as the httpOnly cookie `if_session`.
 * - Role and unit always come from the DB row, never from the client (G12).
 */
import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { pool } from './db';
import type { SessionUser } from './permissions';

export const SESSION_COOKIE = 'if_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

export interface AuthUser extends SessionUser {
  id: string;
}

interface AccountRow {
  id: string;
  username: string;
  role: AuthUser['role'];
  unit: AuthUser['unit'];
}

function toUser(r: AccountRow): AuthUser {
  return { id: r.id, username: r.username, role: r.role, unit: r.unit ?? null };
}

/** Returns the account when username + password match, else null. */
export async function verifyCredentials(username: unknown, password: unknown): Promise<AuthUser | null> {
  if (typeof username !== 'string' || typeof password !== 'string') return null;
  const u = username.trim();
  if (u === '' || password === '' || u.length > 100 || password.length > 200) return null;
  const { rows } = await pool.query<AccountRow>(
    `SELECT id, username, role, unit FROM accounts
      WHERE username = $1 AND password_hash = crypt($2, password_hash)`,
    [u, password],
  );
  return rows[0] ? toUser(rows[0]) : null;
}

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('hex');
  await pool.query(`DELETE FROM sessions WHERE expires_at < now()`);
  await pool.query(
    `INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))`,
    [token, userId, SESSION_TTL_SECONDS],
  );
  return token;
}

export async function deleteSession(token: string | null | undefined): Promise<void> {
  if (!token) return;
  await pool.query(`DELETE FROM sessions WHERE token = $1`, [token]);
}

export async function getUserByToken(token: string | null | undefined): Promise<AuthUser | null> {
  if (!token || token.length > 128) return null;
  const { rows } = await pool.query<AccountRow>(
    `SELECT a.id, a.username, a.role, a.unit
       FROM sessions s JOIN accounts a ON a.id = s.user_id
      WHERE s.token = $1 AND s.expires_at > now()`,
    [token],
  );
  return rows[0] ? toUser(rows[0]) : null;
}

/** Current user from the request cookie (route handlers, server components, server actions). */
export async function getSessionUser(): Promise<AuthUser | null> {
  const store = await cookies();
  return getUserByToken(store.get(SESSION_COOKIE)?.value);
}

/** Cookie attributes for the session cookie (HTTP in mock mode, so not `secure`). */
export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return { httpOnly: true, sameSite: 'lax' as const, path: '/', secure: false, maxAge };
}
