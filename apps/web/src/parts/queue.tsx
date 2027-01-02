'use client';
import { Check, ListChecks } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { ApiError } from '@/lib/api';
import { Button, Press } from '@/ui';
import s from './queue.module.css';

interface ItemProps { id: string; href: string; open: boolean; tone?: string; name: ReactNode; value: ReactNode; left: ReactNode; right: ReactNode; picks?: Picks }
/** One row of a list of work. Pressed, it opens. While several are being chosen, it is ticked instead. */
export function Item({ id, href, open, tone, name, value, left, right, picks }: ItemProps) {
  const style = tone ? ({ '--tone': `var(--${tone})` } as CSSProperties) : undefined;
  const inside = (
    <>
      {picks?.on && <span className={s.tick} data-on={picks.has(id)} aria-hidden="true"><Check size={16} strokeWidth={4} /></span>}
      <b>{name}</b>
      <span className={s.end}>{value}</span>
      <small>{left}</small>
      <small className={s.end}>{right}</small>
    </>
  );
  return (
    <li data-id={id}>
      {picks?.on ? (
        <Press className={`${s.item} ${s.ticked}`} style={style} role="checkbox" aria-checked={picks.has(id)} onClick={() => picks.flip(id)}>{inside}</Press>
      ) : (
        <Link className={s.item} href={href} scroll={false} aria-current={open ? 'true' : undefined} style={style}>{inside}</Link>
      )}
    </li>
  );
}

export interface Picks { on: boolean; count: number; has: (id: string) => boolean; flip: (id: string) => void; start: () => void; stop: () => void; all: () => void; chosen: string[] }
/** Which rows somebody has ticked. Rows that left the list in the meantime do not count any more. */
export function usePicks(ids: string[]): Picks {
  const [on, setOn] = useState(false);
  const [set, setSet] = useState<ReadonlySet<string>>(new Set());
  const chosen = ids.filter((id) => set.has(id));
  return {
    on, chosen, count: chosen.length,
    has: (id) => set.has(id),
    flip: (id) => setSet((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; }),
    start: () => { setSet(new Set()); setOn(true); },
    stop: () => setOn(false),
    all: () => setSet(chosen.length === ids.length ? new Set() : new Set(ids)),
  };
}
export const PickButton = ({ picks }: { picks: Picks }) => (picks.on ? null : <Press className={s.pick} onClick={picks.start}><ListChecks size={19} aria-hidden="true" /> Select</Press>);

/** Stands at the end of the list, and on a phone at the thumb, while rows are being ticked. */
export function PickBar({ picks, total, children }: { picks: Picks; total?: string; children: ReactNode }) {
  if (!picks.on) return null;
  return (
    <div className={s.bar}>
      <p role="status"><b>{picks.count} chosen</b>{total && picks.count > 0 && `, ${total}`}</p>
      <div className={s.barActs}>
        {children}
        <Button look="quiet" onClick={picks.all}>All</Button>
        <Button look="quiet" onClick={picks.stop}>Done</Button>
      </div>
    </div>
  );
}

/** Does the same for each, three at a time. Each one is checked by the server on its own, so one that fails does not stop the others. */
export async function forEach<T>(items: T[], go: (item: T) => Promise<unknown>): Promise<{ done: T[]; failed: { item: T; why: string }[] }> {
  const waiting = [...items];
  const done: T[] = [];
  const failed: { item: T; why: string }[] = [];
  const one = async () => {
    for (let item = waiting.shift(); item !== undefined; item = waiting.shift()) {
      try { await go(item); done.push(item); } catch (err) { failed.push({ item, why: err instanceof ApiError ? err.message : 'It did not work. Try again.' }); }
    }
  };
  await Promise.all([one(), one(), one()]);
  return { done, failed };
}
