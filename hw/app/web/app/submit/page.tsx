import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { canSubmit, submitUnit } from '@/lib/permissions';
import { G1_MAX_FILES, G2_MAX_BYTES, G3_MAX_URGENT_FILES } from '@/lib/rules';
import AppShell from '../_components/AppShell';
import SubmitForm from './SubmitForm';

export const dynamic = 'force-dynamic';

/** /submit — staff1 / staff2 only (G12). The unit always comes from the session. */
export default async function SubmitPage() {
  const user = await getSessionUser();
  if (!user || !canSubmit(user)) redirect('/login');
  return (
    <AppShell user={user}>
      <section className="if-card">
        <h1>ส่งใบแจ้งหนี้</h1>
        <p className="if-muted">
          แผนก <b data-testid="submit-unit">{submitUnit(user)}</b> · ชุดละ 1–{G1_MAX_FILES} ไฟล์ · JPG หรือ PNG ไม่เกิน{' '}
          {(G2_MAX_BYTES / 1024 / 1024).toFixed(0)} MB ต่อไฟล์ · ชุดด่วนได้ไม่เกิน {G3_MAX_URGENT_FILES} ไฟล์
        </p>
        <SubmitForm />
      </section>
    </AppShell>
  );
}
