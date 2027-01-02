'use client';
import { ApiError } from '@/lib/api';
import { cx } from '@/lib/cx';
import { Button } from '@/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Art, type Scene } from './art';
import { Mini } from './mini';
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
          <Mini title={title} />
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
export const Empty = ({ title, children, action, scene = 'nothing' }: { title: string; children?: ReactNode; action?: ReactNode; scene?: Scene }) => (
  <div className={s.empty}>
    <Art scene={scene} />
    <h2>{title}</h2>
    {children && <p>{children}</p>}
    {action}
  </div>
);

/** Shows the shape of what is coming, so that nothing jumps when it arrives. */
export const Loading = ({ what, rows = 3 }: { what: string; rows?: number }) => (
  <div className={s.loading} role="status">
    <span className="hidden-text">Loading {what}</span>
    {Array.from({ length: rows }, (_, i) => (
      <i key={i} />
    ))}
  </div>
);

export function Failed({ error, again }: { error: unknown; again?: () => void }) {
  // Trying again does not help somebody who may not see it.
  const may = !(error instanceof ApiError && error.code === 'forbidden');
  return (
    <div className={s.failed} role="alert">
      <p>{may ? (error instanceof ApiError ? error.message : 'This part could not be loaded.') : 'Your role does not include this page. Somebody who administers Apex AP can change that.'}</p>
      {again && may && <Button onClick={again}>Try again</Button>}
    </div>
  );
}

/** A short word about a state. Only the three colors of trouble make a block of it, and those stay bright in the dark. */
export const Flag = ({ tone, children }: { tone?: 'sun' | 'coral' | 'sky' | 'done' | 'off'; children: ReactNode }) => <span className={cx(s.flag, tone && tone !== 'done' && s[tone], tone && tone !== 'done' && tone !== 'off' && 'lit')}>{children}</span>;
