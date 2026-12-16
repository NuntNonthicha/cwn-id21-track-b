import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { readFileSync } from 'node:fs';

export const metadata: Metadata = { title: 'InvoiceFlow', description: 'Invoice processing workflow' };

/** Short commit for build-stamp: GIT_COMMIT if set, else read the repo's .git mounted read-only at /repo-git. */
function gitCommit(dir = process.env.GIT_DIR_IN_CONTAINER ?? '/repo-git'): string {
  if (process.env.GIT_COMMIT) return process.env.GIT_COMMIT.slice(0, 7);
  try {
    const head = readFileSync(`${dir}/HEAD`, 'utf8').trim();
    if (!head.startsWith('ref: ')) return head.slice(0, 7);
    const ref = head.slice(5);
    let sha = '';
    try { sha = readFileSync(`${dir}/${ref}`, 'utf8').trim(); } catch {
      sha = readFileSync(`${dir}/packed-refs`, 'utf8').split('\n').find((l) => l.endsWith(` ${ref}`))?.split(' ')[0] ?? '';
    }
    return sha.slice(0, 7) || 'unknown';
  } catch { return 'unknown'; }
}

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  const stamp = [process.env.STUDENT_TAG ?? 'hw-21b-2ogiw8', process.env.AI_MODE ?? 'mock', gitCommit(), process.env.VAST_INSTANCE_ID, new Date().toISOString()].filter(Boolean).join(' · ');  // Vast instance id only in GPU mode
  return <html lang="th"><body>{children}<footer data-testid="build-stamp">{stamp}</footer></body></html>;
}
