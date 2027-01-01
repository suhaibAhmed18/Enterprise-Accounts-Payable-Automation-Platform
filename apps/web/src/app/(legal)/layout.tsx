import Link from 'next/link';
import type { ReactNode } from 'react';
import { whoReads } from '@/lib/server';
import { Logo } from '@/parts/logo';
import s from './legal.module.css';
import { Nav } from './nav';

/** Opens for everybody, so it shows nothing about the organization that runs this installation. */
export default async function LegalLayout({ children }: { children: ReactNode }) {
  const me = await whoReads();
  return (
    <div className={s.all}>
      <a className={s.skip} href="#content">
        Skip to the content
      </a>
      <header className={`${s.top} lit`}>
        <Link href="/" className={s.home} aria-label="Apex AP, start page">
          <Logo />
        </Link>
        <Link href={me ? '/' : '/sign-in'} className={s.back}>
          {me ? 'Back to your work' : 'Sign in'}
        </Link>
        <Nav />
      </header>
      <main id="content" className={s.main} tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}
