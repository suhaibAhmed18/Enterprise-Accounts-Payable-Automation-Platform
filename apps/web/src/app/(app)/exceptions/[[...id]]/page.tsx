'use client';
import { GROUPS, type ProblemGroup, showMoney } from '@apex/shared';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type CSSProperties, useRef, useState } from 'react';
import { useAddress } from '@/lib/address';
import { api, query } from '@/lib/api';
import { cx } from '@/lib/cx';
import { useSession } from '@/lib/session';
import { sayAge } from '@/lib/time';
import { GiveMany } from '@/parts/invoice/many';
import type { Problem } from '@/parts/invoice/types';
import { InvoiceWork } from '@/parts/invoice/work';
import { Art, Finished } from '@/parts/art';
import { Mini } from '@/parts/mini';
import { Roll } from '@/parts/roll';
import { Failed, Loading } from '@/parts/page';
import { forEach, Item, PickBar, PickButton, usePicks } from '@/parts/queue';
import q from '@/parts/queue.module.css';
import { Button, Press, Switch, useGlide, useMessages } from '@/ui';

interface Stuck {
  rows: { id: string; number: string | null; total: string | null; currency: string; companyId: string; supplierName: string | null; fileName: string | null; since: string; more: number; problem: Problem }[];
  total: number;
  totalUsd: string;
  groups: Record<ProblemGroup, number>;
}

/** What stands in the block. The list below says it in full. */
const SHORT: Record<ProblemGroup, string> = { amount: 'Amounts', missing: 'Missing', fraud: 'Fraud check', waiting: 'Held up' };

export default function Exceptions() {
  const { id } = useParams<{ id?: string[] }>();
  const [kind, setKind] = useAddress('kind', '');
  const group = kind in GROUPS ? (kind as ProblemGroup) : null;
  const setGroup = (g: ProblemGroup | null) => setKind(g ?? '');
  const [own, setOwn] = useAddress('mine', '');
  const mine = own === 'yes';
  const setMine = (on: boolean) => setOwn(on ? 'yes' : '');
  const { can } = useSession();
  const mayPass = can('invoices.edit') || can('invoices.settle') || can('invoices.answer');
  const list = useQuery({ queryKey: ['stuck', group, mine], queryFn: () => api.get<Stuck>(`invoices/stuck${query({ group, mine: mine || null, size: 100 })}`), placeholderData: keepPreviousData, refetchInterval: 60_000 });
  const rows = list.data?.rows ?? [];
  const open = id?.[0] ?? null;
  const glide = useRef<HTMLOListElement>(null);
  useGlide(glide);
  const picks = usePicks(rows.map((r) => r.id));
  const chosen = rows.filter((r) => picks.has(r.id));
  const [giving, setGiving] = useState(false);
  const [reminding, setReminding] = useState(false);
  const messages = useMessages();
  const client = useQueryClient();
  const remind = async () => {
    setReminding(true);
    const { done, failed } = await forEach(chosen, (r) => api.post(`invoices/${r.id}/problems/${r.problem.id}/remind`));
    setReminding(false);
    if (done.length) messages.done(`${done.length} ${done.length === 1 ? 'reminder' : 'reminders'} sent`);
    if (failed.length) messages.failed(`${failed.length} could not be sent`, failed[0]!.why);
    picks.stop();
    void client.invalidateQueries({ queryKey: ['stuck'] });
  };
  // On a wide screen the longest wait is open already. Once settled, an invoice stays on the screen until another is chosen.
  const shown = open ?? rows[0]?.id ?? null;
  const all = Object.values(list.data?.groups ?? {}).reduce((a, b) => a + b, 0);
  // Somebody worked on this list until it was empty. That deserves more than an empty list.
  const [had, setHad] = useState(false);
  if (rows.length > 0 && !had) setHad(true);
  const tone = (g: ProblemGroup) => ({ '--tone': `var(--${GROUPS[g].tone})` }) as CSSProperties;
  return (
    <div className={q.desk} data-open={Boolean(open)}>
      <title>Exceptions, Apex AP</title>
      <section className={q.list} aria-labelledby="stuck">
        <div className={q.head}>
          <h1 id="stuck">Stuck invoices</h1>
          <Mini title="Stuck invoices" />
          <p>{list.data ? <Roll>{`${list.data.total} ${list.data.total === 1 ? 'invoice' : 'invoices'}, ${showMoney(list.data.totalUsd)}`}</Roll> : 'Counting'}{group && <Press className={q.every} onClick={() => setGroup(null)}>Show all</Press>}</p>
          <div className={q.tiles} role="group" aria-label="Kind of trouble">
            {(Object.keys(GROUPS) as ProblemGroup[]).map((g) => (
              <Press key={g} className={cx(q.tile, group && group !== g ? q.resting : 'lit')} style={tone(g)} aria-pressed={group === g} onClick={() => setGroup(group === g ? null : g)}>
                <b>{list.data?.groups[g] ?? ''}</b> {SHORT[g]}
              </Press>
            ))}
          </div>
          <div className={q.line}><Switch label="Only what I have" checked={mine} onChange={setMine} />{rows.length > 1 && mayPass && <PickButton picks={picks} />}</div>
        </div>
        {list.isError ? <Failed error={list.error} again={() => void list.refetch()} /> : !list.data ? <div className={q.wait}><Loading what="invoices" rows={8} /></div> : rows.length === 0 ? (
          had && !group ? <Finished title={mine ? 'You are done.' : 'Nothing is stuck.'}>{mine ? 'Nothing waits for you any more. You get an email when something new does.' : 'Every invoice is on its way.'}</Finished> : <div className={q.note}><Art scene="clear" /><p>{mine ? 'Nothing is waiting for you.' : group ? 'Nothing of this kind is stuck.' : all === 0 ? 'Nothing is stuck. Every invoice is on its way.' : ''}</p></div>
        ) : (
          <ol ref={glide}>
            {rows.map((r) => (
              <Item key={r.id} id={r.id} href={`/exceptions/${r.id}`} open={r.id === shown} tone={r.problem.tone} picks={picks} name={<>{r.problem.name}{r.more > 0 && ` and ${r.more} more`}</>} value={r.total ? showMoney(r.total, r.currency) : ''} left={r.supplierName ?? r.fileName ?? 'Unknown supplier'} right={`${r.problem.owner.name === 'You' ? 'You, ' : ''}${sayAge(r.since)}`} />
            ))}
          </ol>
        )}
        <PickBar picks={picks}>
          <Button look="main" disabled={!picks.count} onClick={() => setGiving(true)}>Pass on</Button>
          <Button disabled={!picks.count} busy={reminding} onClick={() => void remind()}>Remind</Button>
        </PickBar>
      </section>
      {giving && <GiveMany rows={chosen.map((r) => ({ id: r.id, companyId: r.companyId, problemId: r.problem.id }))} onClose={() => { setGiving(false); picks.stop(); }} />}
      <div className={q.right}>
        <h1 className={q.title}>Stuck invoice</h1>
        <Link className={q.back} href="/exceptions"><ChevronLeft size={22} aria-hidden="true" /> Stuck invoices</Link>
        {shown ? <InvoiceWork key={shown} id={shown} /> : <p className={q.nothing}>Nothing is stuck. New trouble appears here by itself.</p>}
      </div>
    </div>
  );
}
