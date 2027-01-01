'use client';
import { ApiError } from '@/lib/api';
import { Button } from '@/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import s from './page.module.css';

interface PageProps {
  title: string;
  /** One sentence about what this page is for, or what it counts. */
  intro?: ReactNode;
  /** The page above this one. */
  up?: { href: string; label: string };
  actions?: ReactNode;
  children: ReactNode;
}

export function Page({ title, intro, up, actions, children }: PageProps) {
  return (
    <div className={s.page}>
      <title>{`${title}, Apex AP`}</title>
      <div className={s.head}>
        <div>
          {up && (
            <Link href={up.href} className={s.up}>
              {up.label}
            </Link>
          )}
          <h1>{title}</h1>
          {intro && <div className={s.intro}>{intro}</div>}
        </div>
        {actions && <div className={s.actions}>{actions}</div>}
      </div>
      {children}
    </div>
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={s.section}>
      <div className={s.sectionHead}>
        <h2>{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Label and value, side by side. Empty values are left out. */
export function Facts({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className={s.facts}>
      {items
        .filter(([, v]) => v !== null && v !== undefined && v !== false && v !== '')
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Nothing here yet, and the first step. */
export const Empty = ({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) => (
  <div className={s.empty}>
    <h2>{title}</h2>
    {children && <p>{children}</p>}
    {action}
  </div>
);

export const Loading = ({ what }: { what: string }) => (
  <p className={s.loading} role="status">
    Loading {what}
  </p>
);

export function Failed({ error, again }: { error: unknown; again?: () => void }) {
  return (
    <div className={s.failed} role="alert">
      <p>{error instanceof ApiError ? error.message : 'This part could not be loaded.'}</p>
      {again && <Button onClick={again}>Try again</Button>}
    </div>
  );
}

/** A short word about a state. `tone` carries the meaning of the three panel colors. */
export const Flag = ({ tone, children }: { tone?: 'sun' | 'coral' | 'sky' | 'done' | 'off'; children: ReactNode }) => <span className={`${s.flag} ${tone ? s[tone] : ''}`}>{children}</span>;
