'use client';
import { INVOICE_STATES, type InvoiceState, showMoney } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { isSmall } from '@/lib/phone';
import { sayAge } from '@/lib/time';
import { ApproveMany, sumOf } from '@/parts/invoice/many';
import { InvoiceWork } from '@/parts/invoice/work';
import { Art, Finished } from '@/parts/art';
import { Mini } from '@/parts/mini';
import { Failed, Loading } from '@/parts/page';
import { Item, PickBar, PickButton, type Picks, usePicks } from '@/parts/queue';
import q from '@/parts/queue.module.css';
import { Button, Press, useGlide } from '@/ui';

interface Row { id: string; number: string; total: string; currency: string; supplierName: string; companyName: string }
interface Approvals {
  waiting: (Row & { dueDate: string | null; step: string; since: string; insteadOf: string | null; version: number })[];
  decided: (Row & { invoiceState: InvoiceState; state: 'approved' | 'rejected'; decidedAt: string })[];
}

export default function Approvals() {
  const { id } = useParams<{ id?: string[] }>();
  const [view, setView] = useState<'waiting' | 'decided'>('waiting');
  const list = useQuery({ queryKey: ['approvals'], queryFn: () => api.get<Approvals>('approvals'), refetchInterval: 60_000 });
  const open = id?.[0] ?? null;
  const router = useRouter();
  // On a phone the list comes back by itself after a decision, with what still waits.
  const here = Boolean(open && list.data?.waiting.some((w) => w.id === open));
  const was = useRef(here);
  useEffect(() => {
    if (was.current && !here && open && isSmall()) router.replace('/approvals');
    was.current = here;
  }, [here, open, router]);
  const shown = open ?? (view === 'waiting' ? list.data?.waiting[0]?.id : list.data?.decided[0]?.id) ?? null;
  const item = (r: Row, left: string, right: string, picks?: Picks) => <Item key={r.id} id={r.id} href={`/approvals/${r.id}`} open={r.id === shown} name={r.supplierName} value={showMoney(r.total, r.currency)} left={left} right={right} picks={picks} />;
  const waiting = list.data?.waiting ?? [];
  const decided = list.data?.decided ?? [];
  const today = decided.filter((r) => new Date(r.decidedAt).toDateString() === new Date().toDateString());
  const glide = useRef<HTMLOListElement>(null);
  useGlide(glide);
  const picks = usePicks(view === 'waiting' ? waiting.map((r) => r.id) : []);
  const chosen = waiting.filter((r) => picks.has(r.id));
  const [approving, setApproving] = useState(false);
  return (
    <div className={q.desk} data-open={Boolean(open)}>
      <title>Approvals, Apex AP</title>
      <section className={q.list} aria-labelledby="approvals">
        <div className={q.head}>
          <h1 id="approvals">Approvals</h1>
          <Mini title="Approvals" />
          <p>{list.data ? (waiting.length ? `${waiting.length} ${waiting.length === 1 ? 'invoice waits' : 'invoices wait'} for you` : 'Nothing waits for you') : 'Counting'}</p>
          <div className={q.line}>
            <div className={q.pair} role="group" aria-label="Show">
              <Press className={q.group} aria-pressed={view === 'waiting'} onClick={() => setView('waiting')}>Waiting {waiting.length}</Press>
              <Press className={q.group} aria-pressed={view === 'decided'} onClick={() => setView('decided')}>Decided</Press>
            </div>
            {view === 'waiting' && waiting.length > 1 && <PickButton picks={picks} />}
          </div>
        </div>
        {list.isError ? <Failed error={list.error} again={() => void list.refetch()} /> : !list.data ? <div className={q.wait}><Loading what="approvals" rows={8} /></div> : (
          <>
            <ol ref={glide}>{view === 'waiting' ? waiting.map((r) => item(r, r.dueDate ? `Due ${sayDay(r.dueDate)}` : r.companyName, sayAge(r.since), picks)) : decided.map((r) => item(r, INVOICE_STATES[r.invoiceState], r.state === 'approved' ? 'Approved' : 'Rejected'))}</ol>
            {view === 'waiting' && !waiting.length && (today.length ? <Finished title="All decided.">You decided {today.length} {today.length === 1 ? 'invoice' : 'invoices'} today, {sumOf(today)}. You get an email when the next one needs you.</Finished> : <div className={q.note}><Art scene="clear" /><p>You get an email as soon as an invoice needs your decision.</p></div>)}
            {view === 'decided' && !decided.length && <div className={q.note}><Art scene="nothing" /><p>You have not decided anything yet.</p></div>}
          </>
        )}
        <PickBar picks={picks} total={sumOf(chosen)}>
          <Button look="main" disabled={!picks.count} onClick={() => setApproving(true)}>Approve</Button>
        </PickBar>
      </section>
      {approving && <ApproveMany rows={chosen} onClose={() => { setApproving(false); picks.stop(); }} />}
      <div className={q.right}>
        <h1 className={q.title}>Approval</h1>
        <Link className={q.back} href="/approvals"><ChevronLeft size={22} aria-hidden="true" /> Approvals</Link>
        {shown ? <InvoiceWork key={shown} id={shown} /> : <p className={q.nothing}>Invoices that wait for your decision open here.</p>}
      </div>
    </div>
  );
}
