import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth';
import { landingPage } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

/** `/` → the user's landing page (staff /submit · reviewer /results · admin /telemetry) or /login. */
export default async function Home() {
  const user = await getSessionUser();
  redirect(landingPage(user));
}
