import type { ReactNode } from 'react';
import { Logo } from '@/parts/logo';
import s from './sign-in.module.css';

export default function SignInLayout({ children }: { children: ReactNode }) {
  return (
    <div className={s.page}>
      <div className={`${s.side} lit`}>
        <Logo large />
        <p>Every supplier invoice, who has it, and what happens next.</p>
      </div>
      <main className={s.main}>
        <div className={s.form}>{children}</div>
      </main>
    </div>
  );
}
