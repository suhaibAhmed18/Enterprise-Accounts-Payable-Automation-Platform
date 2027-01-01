import type { ReactNode } from 'react';
import { whoIsIt } from '@/lib/server';
import { SessionProvider } from '@/lib/session';
import { Shell } from '@/parts/shell';

export default async function AppLayout({ children }: { children: ReactNode }) {
  const me = await whoIsIt();
  return (
    <SessionProvider me={me}>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}
