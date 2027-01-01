'use client';
import { GROUPS, type ProblemGroup, showMoney } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type CSSProperties, useState } from 'react';
import { api, query } from '@/lib/api';
import { sayAge } from '@/lib/time';
import type { Problem } from '@/parts/invoice/types';
import { InvoiceWork } from '@/parts/invoice/work';
import { Art } from '@/parts/art';
import { Failed, Loading } from '@/parts/page';
import q from '@/parts/queue.module.css';
import { Press, Switch } from '@/ui';

interface Stuck {
  rows: { id: string; number: string | null; total: string | null; currency: string; supplierName: string | null; fileName: string | null; since: string; more: number; problem: Problem }[];
  total: number;
  totalUsd: string;
  groups: Record<ProblemGroup, number>;
}

export default function Exceptions() {
  const { id } = useParams<{ id?: string[] }>();
  const [group, setGroup] = useState<ProblemGroup | null>(null);
  const [mine, setMine] = useState(false);
  const list = useQuery({ queryKey: ['stuck', group, mine], queryFn: () => api.get<Stuck>(`invoices/stuck${query({ group, mine: mine || null, size: 100 })}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const rows = list.data?.rows ?? [];
  const open = id?.[0] ?? null;
  // On a wide screen the longest wait is open already. Once settled, an invoice stays on the screen until another is chosen.
  const shown = open ?? rows[0]?.id ?? null;
  const all = Object.values(list.data?.groups ?? {}).reduce((a, b) => a + b, 0);
  const tone = (g: ProblemGroup) => ({ '--tone': `var(--${GROUPS[g].tone})` }) as CSSProperties;
  return (
    <div className={q.desk} data-open={Boolean(open)}>
      <title>Exceptions, Apex AP</title>
      <section className={q.list} aria-labelledby="stuck">
        <div className={q.head}>
          <h1 id="stuck">Stuck invoices</h1>
          <p>{list.data ? `${list.data.total} ${list.data.total === 1 ? 'invoice' : 'invoices'}, ${showMoney(list.data.totalUsd)}` : 'Counting'}</p>
          <div className={q.groups} role="group" aria-label="Kind of trouble">
            <Press className={q.group} aria-pressed={group === null} onClick={() => setGroup(null)}>All</Press>
            {(Object.keys(GROUPS) as ProblemGroup[]).map((g) => (
              <Press key={g} className={q.group} aria-pressed={group === g} onClick={() => setGroup(g)}>
                <span className={q.square} style={tone(g)} aria-hidden="true" /> {GROUPS[g].name} {list.data?.groups[g] ?? ''}
              </Press>
            ))}
          </div>
          <div className={q.groups}><Switch label="Only what I have" checked={mine} onChange={setMine} /></div>
        </div>
        {list.isError ? <Failed error={list.error} again={() => void list.refetch()} /> : !list.data ? <div className={q.wait}><Loading what="invoices" rows={8} /></div> : rows.length === 0 ? (
          <div className={q.note}><Art scene="clear" /><p>{mine ? 'Nothing is waiting for you.' : group ? 'Nothing of this kind is stuck.' : all === 0 ? 'Nothing is stuck. Every invoice is on its way.' : ''}</p></div>
        ) : (
          <ol>
            {rows.map((r) => (
              <li key={r.id}>
                <Link className={q.item} href={`/exceptions/${r.id}`} scroll={false} aria-current={r.id === shown ? 'true' : undefined} style={{ '--tone': `var(--${r.problem.tone})` } as CSSProperties}>
                  <span className={q.square} aria-hidden="true" />
                  <b>{r.problem.name}{r.more > 0 && ` and ${r.more} more`}</b>
                  <span>{r.total ? showMoney(r.total, r.currency) : ''}</span>
                  <small>{r.supplierName ?? r.fileName ?? 'Unknown supplier'}</small>
                  <small>{r.problem.owner.name === 'You' ? 'You, ' : ''}{sayAge(r.since)}</small>
                </Link>
              </li>
            ))}
          </ol>
        )}
      </section>
      <div className={q.right}>
        <h1 className={q.title}>Stuck invoice</h1>
        <Link className={q.back} href="/exceptions"><ChevronLeft size={22} aria-hidden="true" /> Stuck invoices</Link>
        {shown ? <InvoiceWork key={shown} id={shown} /> : <p className={q.nothing}>Nothing is stuck. New trouble appears here by itself.</p>}
      </div>
    </div>
  );
}
