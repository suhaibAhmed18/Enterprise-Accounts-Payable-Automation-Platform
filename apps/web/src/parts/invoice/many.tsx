'use client';
import { dec, showMoney } from '@apex/shared';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { FormDialog } from '@/parts/form';
import { Button, Dialog, HoldButton, SearchSelect, Slide, TextArea, useMessages } from '@/ui';
import { forEach } from '../queue';
import s from './invoice.module.css';
import type { Choices } from './types';

const refresh = ['invoice', 'invoices', 'stuck', 'approvals'];
/** "$1,240.00 and EUR 300.00": amounts in different currencies are never added up. */
export const sumOf = (rows: { total: string; currency: string }[]): string =>
  [...new Set(rows.map((r) => r.currency))].map((currency) => showMoney(rows.filter((r) => r.currency === currency).reduce((n, r) => n.plus(r.total), dec(0)).toFixed(2), currency)).join(' and ');

interface Waiting { id: string; number: string; supplierName: string; total: string; currency: string; version: number }
/** Several approvals in one go. Each is checked and written down on its own, exactly as if it had been opened. */
export function ApproveMany({ rows, onClose }: { rows: Waiting[]; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [finger] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [all] = useState(rows);
  const messages = useMessages();
  const client = useQueryClient();
  const go = async () => {
    setBusy(true);
    const { done, failed } = await forEach(all, (r) => api.post(`invoices/${r.id}/approve`, { comment: null, version: r.version }));
    await Promise.all(refresh.map((key) => client.invalidateQueries({ queryKey: [key] })));
    if (done.length) messages.done(`Approved ${done.length} ${done.length === 1 ? 'invoice' : 'invoices'}, ${sumOf(done)}`);
    if (failed.length) messages.failed(`${failed.length} ${failed.length === 1 ? 'was' : 'were'} not approved`, `${failed[0]!.item.supplierName} ${failed[0]!.item.number}: ${failed[0]!.why}`);
    onClose();
  };
  const words = `Approve ${all.length} ${all.length === 1 ? 'invoice' : 'invoices'}`;
  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()} title={`${words}, ${sumOf(all)}?`} actions={finger ? <Slide busy={busy} onDone={() => void go()}>{`Slide to approve ${all.length}`}</Slide> : <>{busy ? <Button look="main" busy>{words}</Button> : <HoldButton calm onDone={() => void go()}>{`Hold to approve ${all.length}`}</HoldButton>}<Button onClick={onClose}>Cancel</Button></>}>
      <p>Your name stands behind each of them, as if you had opened it.</p>
      <ul className={s.many}>{all.map((r) => <li key={r.id}><span>{r.supplierName} {r.number}</span><b>{showMoney(r.total, r.currency)}</b></li>)}</ul>
    </Dialog>
  );
}

/** Several problems for one colleague, for example before a holiday. */
export function GiveMany({ rows, onClose }: { rows: { id: string; companyId: string; problemId: string }[]; onClose: () => void }) {
  const { me } = useSession();
  const [all] = useState(rows);
  const companies = [...new Set(all.map((r) => r.companyId))];
  const lists = useQueries({ queries: companies.map((id) => ({ queryKey: ['choices', id], queryFn: () => api.get<Choices>(`companies/${id}/choices`), staleTime: 60_000 })) });
  // Only people who may work in every company that these invoices belong to.
  const people = lists.every((l) => l.data) ? (lists[0]?.data?.workers ?? []).filter((p) => lists.every((l) => l.data!.workers.some((w) => w.id === p.id))) : [];
  const [to, setTo] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const messages = useMessages();
  const client = useQueryClient();
  const go = async () => {
    if (!to) return setMissing(true);
    setBusy(true);
    const { done, failed } = await forEach(all, (r) => api.post(`invoices/${r.id}/problems/${r.problemId}/give`, { userId: to, note: note || null }));
    await Promise.all(refresh.map((key) => client.invalidateQueries({ queryKey: [key] })));
    if (done.length) messages.done(`${done.length} passed to ${to === me.id ? 'you' : people.find((p) => p.id === to)?.name}`);
    if (failed.length) messages.failed(`${failed.length} could not be passed on`, failed[0]!.why);
    onClose();
  };
  return (
    <FormDialog title={`Who takes over these ${all.length}?`} main="Pass them on" busy={busy} onSend={() => void go()} onClose={onClose}>
      <SearchSelect label="Person" value={to} onChange={(v) => { setTo(v); setMissing(false); }} options={people.map((p) => ({ value: p.id, label: p.id === me.id ? `${p.name} (you)` : p.name, note: p.title ?? undefined }))} error={missing ? 'Choose somebody.' : undefined} nothing={lists.some((l) => l.isPending) ? 'Loading people' : 'Nobody with this name can do this in all of these companies.'} />
      <TextArea label="Note" optional value={note} onChange={setNote} hint="They get it by email, once for each invoice." />
    </FormDialog>
  );
}
