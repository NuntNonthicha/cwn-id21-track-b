import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'InvoiceFlow', description: 'Invoice processing workflow' };

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const stamp = [process.env.STUDENT_TAG ?? 'hw-21b-2ogiw8', process.env.AI_MODE ?? 'mock', process.env.GIT_COMMIT ?? 'unknown', new Date().toISOString()].join(' · ');
  return <html lang="th"><body>{children}<footer data-testid="build-stamp">{stamp}</footer></body></html>;
}
