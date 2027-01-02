import type { ReactNode } from 'react';
import { LegalLinks } from '@/parts/legal-links';
import { Logo } from '@/parts/logo';
import { WelcomeArt } from '@/parts/welcome-art';
import s from './sign-in.module.css';

export default function SignInLayout({ children }: { children: ReactNode }) {
  return (
    <div className={s.page}>
      <header className={`${s.side} lit`}>
        <Logo large />
        <WelcomeArt />
        <p>Every supplier invoice, who has it, and what happens next.</p>
      </header>
      <main className={s.main}>
        <div className={s.form}>{children}</div>
      </main>
      <footer className={s.foot}>
        <LegalLinks />
      </footer>
    </div>
  );
}
