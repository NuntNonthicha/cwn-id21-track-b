import LoginForm from './LoginForm';
import '../_components/ui.css';

export const dynamic = 'force-dynamic';

/** /login — public. `?error=1` comes from the no-JS form fallback (API answers 303 → /login?error=1). */
export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const initialError = sp.error ? 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' : null;
  return (
    <main className="if-main">
      <div className="if-card if-login">
        <div className="if-brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.png" alt="InvoiceFlow" width={64} height={64} />
          InvoiceFlow
        </div>
        <h1>เข้าสู่ระบบ</h1>
        <LoginForm initialError={initialError} />
      </div>
    </main>
  );
}
