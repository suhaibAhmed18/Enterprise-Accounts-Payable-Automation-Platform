'use client';
import { INVOICE_STATES, type InvoiceState, showMoney } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { sayAge } from '@/lib/time';
import { InvoiceWork } from '@/parts/invoice/work';
import { Failed, Loading } from '@/parts/page';
import q from '@/parts/queue.module.css';
import { Press } from '@/ui';

interface Row { id: string; number: string; total: string; currency: string; supplierName: string; companyName: string }
interface Approvals {
  waiting: (Row & { dueDate: string | null; step: string; since: string; insteadOf: string | null })[];
  decided: (Row & { invoiceState: InvoiceState; state: 'approved' | 'rejected'; decidedAt: string })[];
}

export default function Approvals() {
  const { id } = useParams<{ id?: string[] }>();
  const [view, setView] = useState<'waiting' | 'decided'>('waiting');
  const list = useQuery({ queryKey: ['approvals'], queryFn: () => api.get<Approvals>('approvals'), refetchInterval: 60_000 });
  const open = id?.[0] ?? null;
  const shown = open ?? (view === 'waiting' ? list.data?.waiting[0]?.id : list.data?.decided[0]?.id) ?? null;
  const item = (r: Row, left: string, right: string) => (
    <li key={r.id}>
      <Link className={q.item} href={`/approvals/${r.id}`} scroll={false} aria-current={r.id === shown ? 'true' : undefined}>
        <span className={q.square} aria-hidden="true" />
        <b>{r.supplierName}</b><span>{showMoney(r.total, r.currency)}</span>
        <small>{left}</small><small>{right}</small>
      </Link>
    </li>
  );
  const waiting = list.data?.waiting ?? [];
  const decided = list.data?.decided ?? [];
  return (
    <div className={q.desk} data-open={Boolean(open)}>
      <title>Approvals, Apex AP</title>
      <section className={q.list} aria-labelledby="approvals">
        <div className={q.head}>
          <h1 id="approvals">Approvals</h1>
          <p>{list.data ? (waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'invoice waits' : 'invoices wait'} for you` : 'Nothing waits for you') : 'Counting'}</p>
          <div className={q.groups} role="group" aria-label="Show">
            <Press className={q.group} aria-pressed={view === 'waiting'} onClick={() => setView('waiting')}>Waiting {waiting.length}</Press>
            <Press className={q.group} aria-pressed={view === 'decided'} onClick={() => setView('decided')}>Decided by you</Press>
          </div>
        </div>
        {list.isError ? <Failed error={list.error} again={() => void list.refetch()} /> : !list.data ? <div className={q.note}><Loading what="approvals" /></div> : (
          <>
            <ol>{view === 'waiting' ? waiting.map((r) => item(r, r.dueDate ? `Due ${sayDay(r.dueDate)}` : r.companyName, sayAge(r.since))) : decided.map((r) => item(r, INVOICE_STATES[r.invoiceState], r.state === 'approved' ? 'Approved' : 'Rejected'))}</ol>
            {view === 'waiting' && !waiting.length && <p className={q.note}>You get an email as soon as an invoice needs your decision.</p>}
            {view === 'decided' && !decided.length && <p className={q.note}>You have not decided anything yet.</p>}
          </>
        )}
      </section>
      <div className={q.right}>
        <h1 className={q.title}>Approval</h1>
        <Link className={q.back} href="/approvals">Back to the list</Link>
        {shown ? <InvoiceWork key={shown} id={shown} /> : <p className={q.nothing}>Invoices that wait for your decision open here.</p>}
      </div>
    </div>
  );
}
