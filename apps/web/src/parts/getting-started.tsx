'use client';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import s from './getting-started.module.css';

interface Start { companies: number; people: number; controllers: number; connected: boolean; mailboxes: number; rules: boolean; invoices: number }

/** For administrators until everything runs: five steps, and which one is next. It disappears by itself. */
export function GettingStarted() {
  const { can } = useSession();
  const on = can('settings.edit', null);
  const { data: d } = useQuery({ queryKey: ['start'], queryFn: () => api.get<Start>('start'), enabled: on });
  if (!on || !d) return null;
  const steps = [
    { name: 'Add your companies', why: 'With the sales tax rate, and the amount above which an order is needed.', done: d.companies > 0, href: '/companies' },
    { name: 'Invite the people', why: 'You need two finance controllers, because nobody publishes rules they wrote themselves.', done: d.people > 1 && d.controllers > 1, href: '/people' },
    { name: 'Say who approves what', why: 'One finance controller writes the rules, the other publishes them.', done: d.rules, href: '/rules' },
    { name: 'Connect your ERP', why: 'Suppliers, accounts and orders then arrive by themselves.', done: d.connected, href: '/connections' },
    { name: 'Let invoices in', why: 'Give suppliers the address of a mailbox, or upload the first invoice.', done: d.mailboxes > 0 || d.invoices > 0, href: '/connections' },
  ];
  const done = steps.filter((x) => x.done).length;
  if (done === steps.length) return null;
  const next = steps.find((x) => !x.done)!;
  return (
    <section className={s.start} aria-labelledby="start">
      <div className={s.head}>
        <h2 id="start">{done === 0 ? 'Five steps to the first invoice' : `${steps.length - done} ${steps.length - done === 1 ? 'step' : 'steps'} to go`}</h2>
        <p className={s.bar} role="img" aria-label={`${done} of ${steps.length} steps are done`}>{steps.map((x) => <i key={x.name} data-done={x.done} />)}</p>
      </div>
      <ol>
        {steps.map((x) => (
          <li key={x.name} data-is={x.done ? 'done' : x === next ? 'next' : 'later'}>
            <span aria-hidden="true">{x.done && <Check size={18} strokeWidth={4} />}</span>
            <div>
              {x.done ? <b>{x.name}</b> : <Link href={x.href}>{x.name}</Link>}
              {x === next && <p>{x.why}</p>}
              {x.done && <span className="hidden-text">, done</span>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
