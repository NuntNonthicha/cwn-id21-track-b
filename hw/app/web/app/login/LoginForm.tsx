'use client';
import { useState, type FormEvent } from 'react';

/**
 * Login form. With JS: fetch JSON → 200 {redirect} → navigate · 401 → `login-error`.
 * Without JS the same form posts to /api/auth/login (303 redirect).
 */
export default function LoginForm({ initialError }: { initialError: string | null }) {
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username: fd.get('username'), password: fd.get('password') }),
        credentials: 'same-origin',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
        setBusy(false);
        return;
      }
      window.location.assign(typeof data.redirect === 'string' ? data.redirect : '/');
    } catch {
      setError('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง');
      setBusy(false);
    }
  }

  return (
    <form className="if-form" action="/api/auth/login" method="post" onSubmit={onSubmit}>
      <label>
        ชื่อผู้ใช้
        <input type="text" name="username" autoComplete="username" data-testid="login-username" />
      </label>
      <label>
        รหัสผ่าน
        <input type="password" name="password" autoComplete="current-password" data-testid="login-password" />
      </label>
      {error && (
        <div className="if-error" role="alert" data-testid="login-error">
          {error}
        </div>
      )}
      <button type="submit" disabled={busy} data-testid="login-submit">
        {busy ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ'}
      </button>
    </form>
  );
}
