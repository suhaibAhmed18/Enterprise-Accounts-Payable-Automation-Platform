'use client';
import { type Page as Rows, showMoney } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, query } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { FormDialog } from '@/parts/form';
import { useSuppliers } from '@/parts/suppliers';
import { DateField, Dialog, SearchSelect, Slide, TextArea, TextField, type Tone } from '@/ui';
import { formOf } from './form';
import type { Choices, Invoice, Problem } from './types';

interface Base { v: Invoice; onClose: () => void; tone?: Tone }

const refresh = ['invoice', 'invoices', 'stuck', 'approvals', 'suppliers', 'home'];
export const useChoices = (companyId: string) => useQuery({ queryKey: ['choices', companyId], queryFn: () => api.get<Choices>(`companies/${companyId}/choices`), staleTime: 60_000 });

export function Accept({ v, problem: p, onClose, tone }: Base & { problem: Problem }) {
  const [reason, setReason] = useState('');
  const words = { order_missing: ['No order is needed here?', 'No order needed'], duplicate: ['Keep both invoices?', 'Keep both'] }[p.kind as string] ?? ['Accept this difference?', 'Accept the difference'];
  const { save, busy, fields } = useSave(() => api.post(`invoices/${v.id}/problems/${p.id}/accept`, { reason }), { done: words[1] === 'Accept the difference' ? 'Difference accepted' : words[1]!, then: onClose, refresh });
  return (
    <FormDialog title={words[0]!} tone={tone} main={words[1]!} busy={busy} onSend={() => void save()} onClose={onClose}>
      <p>{p.words.head} If you accept it, the invoice goes on to approval.</p>
      <TextArea label="Reason" value={reason} onChange={setReason} error={fields.reason} hint="Approvers and auditors see it." />
    </FormDialog>
  );
}

export function Reason({ v, onClose, tone, what }: Base & { what: 'reject' | 'refuse' | 'reopen' }) {
  const [reason, setReason] = useState('');
  const { save, busy, fields } = useSave(() => api.post(`invoices/${v.id}/${what}`, { reason, version: v.version }), { done: what === 'reopen' ? 'Opened again' : 'Invoice rejected', then: onClose, refresh });
  const again = what === 'reopen';
  return (
    <FormDialog title={again ? 'Open this invoice again?' : 'Reject this invoice?'} tone={tone} main={again ? 'Open again' : 'Reject invoice'} danger={!again} busy={busy} onSend={() => void save()} onClose={onClose}>
      <p>{again ? 'It is checked from the start and needs every approval again.' : 'It will not be paid or posted. The AP lead can open it again later.'}</p>
      <TextArea label="Reason" value={reason} onChange={setReason} error={fields.reason} hint={again ? undefined : 'The AP team sees it, and can pass it on to the supplier.'} />
    </FormDialog>
  );
}

/** A finger slides, so that no amount is approved by a tap in the pocket. A mouse clicks. */
export function Approve({ v, onClose }: Base) {
  const [comment, setComment] = useState('');
  const [finger] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const amount = showMoney(v.total!, v.currency);
  const { save, busy } = useSave(() => api.post(`invoices/${v.id}/approve`, { comment, version: v.version }), { done: `Approved ${v.supplierName}, ${amount}`, then: onClose, refresh });
  const inside = (
    <>
      <p>{v.supplierName}, invoice {v.number}, for {v.companyName}.</p>
      <TextArea label="Comment" optional value={comment} onChange={setComment} hint="Everybody who may see this invoice can read it." />
    </>
  );
  if (finger)
    return (
      <Dialog open onOpenChange={(next) => !next && onClose()} title={`Approve ${amount}?`} actions={<Slide busy={busy} onDone={() => void save()}>Slide to approve</Slide>}>
        {inside}
      </Dialog>
    );
  return (
    <FormDialog title={`Approve ${amount}?`} main="Approve" busy={busy} onSend={() => void save()} onClose={onClose}>
      {inside}
    </FormDialog>
  );
}

/** Gives a problem to a colleague, or the decision to another approver. */
export function Give({ v, problem, from, onClose, tone }: Base & { problem?: Problem; from?: string }) {
  const { me } = useSession();
  const choices = useChoices(v.companyId);
  const [to, setTo] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const people = (problem && problem.kind !== 'approver' ? choices.data?.workers : choices.data?.approvers) ?? [];
  const name = people.find((p) => p.id === to)?.name;
  const { save, busy, fields } = useSave(() => (from ? api.post(`invoices/${v.id}/pass`, { from, to, note }) : api.post(`invoices/${v.id}/problems/${problem!.id}/give`, { userId: to, note })), { done: to === me.id ? 'This is yours now' : `Passed to ${name}`, then: onClose, refresh });
  return (
    <FormDialog title={from ? 'Who decides instead?' : 'Who takes this over?'} tone={tone} main="Pass it on" busy={busy} onSend={() => void save()} onClose={onClose}>
      <SearchSelect label="Person" value={to} onChange={setTo} options={people.filter((p) => p.id !== (from ?? problem?.owner.id) && (!from || p.id !== me.id)).map((p) => ({ value: p.id, label: p.id === me.id ? `${p.name} (you)` : p.name, note: p.title ?? undefined }))} error={fields.userId ?? fields.to} nothing="Nobody with this name can do this here." />
      <TextArea label="Note" optional value={note} onChange={setNote} hint="They get it by email." />
    </FormDialog>
  );
}

const SUBJECT: Record<string, string> = { price: 'Price on invoice', quantity: 'Quantity on invoice', tax: 'Sales tax on invoice', sum: 'Amounts on invoice', not_ordered: 'Question about invoice', order_missing: 'Order number for invoice', order_unknown: 'Order number on invoice', currency: 'Currency of invoice' };
function letter(v: Invoice, p?: Problem): string {
  const rows = p?.words.compare?.rows.map(([label, left, right]) => `${label}: ${p.words.compare!.left} ${left}, your invoice ${right}`).join('\n');
  const ask = p?.kind === 'order_missing' || p?.kind === 'order_unknown' ? 'Please tell us which purchase order this invoice belongs to.' : 'Please send us a corrected invoice, or tell us why this is right.';
  return `Hello,\n\nwe have a question about your invoice ${v.number ?? ''} of ${v.invoiceDate ? sayDay(v.invoiceDate) : 'this month'} to ${v.companyName}.\n\n${p ? `${p.words.head}${rows ? `\n\n${rows}` : ''}\n\n` : ''}${ask}\n\nThank you`;
}
export function Ask({ v, problem, onClose, tone }: Base & { problem?: Problem }) {
  const [subject, setSubject] = useState(`${SUBJECT[problem?.kind ?? ''] ?? 'Question about invoice'} ${v.number ?? ''}`.trim());
  const [text, setText] = useState(letter(v, problem));
  const { save, busy, fields } = useSave(() => api.post(`invoices/${v.id}/ask-supplier`, { to: v.supplierEmail ?? '', subject, text }), { done: `Sent to ${v.supplierName}`, then: onClose, refresh });
  return (
    <FormDialog title={`Write to ${v.supplierName}`} tone={tone} main="Send email" busy={busy} onSend={() => void save()} onClose={onClose}>
      <TextField label="To" value={v.supplierEmail ?? ''} onChange={() => {}} disabled error={v.supplierEmail ? fields.to : 'The supplier record has no email address. Add it there first.'} hint="Always the address in the supplier record, never one from the invoice." />
      <TextField label="Subject" value={subject} onChange={setSubject} error={fields.subject} />
      <TextArea label="Text" value={text} onChange={setText} error={fields.text} hint="Your name and address are added below." />
    </FormDialog>
  );
}

export function ChooseSupplier({ v, problem, onClose, tone }: Base & { problem: Problem }) {
  const similar = (problem.facts.similar as { id: string; name: string }[]) ?? [];
  const all = useSuppliers();
  const [supplierId, setSupplierId] = useState<string | null>(similar[0]?.id ?? null);
  const { save, busy, fields } = useSave(() => api.put(`invoices/${v.id}`, { ...formOf(v), supplierId }), { done: 'Supplier chosen', then: onClose, refresh });
  // What looks similar comes first, until somebody types.
  const options = all.search ? all.options : [...similar.map((s) => ({ value: s.id, label: s.name, note: 'Similar name' })), ...all.options.filter((o) => !similar.some((x) => x.id === o.value))];
  return (
    <FormDialog title={`Who is ${v.supplierName}?`} tone={tone} main="Use this supplier" busy={busy} onSend={() => void save()} onClose={onClose}>
      <p>Compare the address and the tax ID with the page. Two companies can have nearly the same name.</p>
      <SearchSelect label="Supplier on file" value={supplierId} onChange={setSupplierId} options={options} onSearch={all.onSearch} error={fields.supplierId} nothing={all.nothing} />
    </FormDialog>
  );
}
export function AddSupplier({ v, onClose, tone }: Base) {
  const found = (f: string) => v.found[f]?.value ?? '';
  const [name, setName] = useState(v.supplierName ?? '');
  const [email, setEmail] = useState(found('supplierEmail'));
  const [phone, setPhone] = useState(found('supplierPhone'));
  const { save, busy, fields } = useSave(
    async () => {
      const { id } = await api.post<{ id: string }>('suppliers', { name, email: email || null, phone: phone || null });
      await api.put(`invoices/${v.id}`, { ...formOf(v), supplierId: id });
    },
    { done: `${name} added`, then: onClose, refresh },
  );
  return (
    <FormDialog title="Add a supplier" tone={tone} main="Add supplier" busy={busy} onSend={() => void save()} onClose={onClose}>
      <p>These were read from the page. Make sure that the supplier is real before you add it, for example through the person who ordered.</p>
      <TextField label="Name" value={name} onChange={setName} error={fields.name} />
      <TextField label="Email address" optional value={email} onChange={setEmail} error={fields.email} inputMode="email" />
      <TextField label="Phone" optional value={phone} onChange={setPhone} error={fields.phone} />
    </FormDialog>
  );
}

export function ChooseOrder({ v, onClose, tone }: Base) {
  const orders = useQuery({ queryKey: ['orders', 'of', v.supplierId, v.companyId], queryFn: () => api.get<Rows<{ id: string; number: string; total: string; currency: string; state: string }>>(`orders${query({ supplierId: v.supplierId, companyId: v.companyId, size: 200 })}`), enabled: Boolean(v.supplierId) });
  const [number, setNumber] = useState<string | null>(null);
  const { save, busy, fields } = useSave(() => api.put(`invoices/${v.id}`, { ...formOf(v), orderNumber: number }), { done: 'Order chosen', then: onClose, refresh });
  return (
    <FormDialog title="Which order is this?" tone={tone} main="Use this order" busy={busy} onSend={() => void save()} onClose={onClose}>
      <SearchSelect label={`Orders with ${v.supplierName}`} value={number} onChange={setNumber} options={(orders.data?.rows ?? []).map((o) => ({ value: o.number, label: o.number, note: `${showMoney(o.total, o.currency)}, ${o.state}` }))} error={fields.orderNumber} nothing="No order with this number." hint="An order that is missing here usually arrives from the ERP within 15 minutes." />
    </FormDialog>
  );
}

export function SendAgain({ v, problem, onClose, tone }: Base & { problem: Problem }) {
  const closed = problem.facts.code === 'closed_period';
  const [date, setDate] = useState<string | null>(closed ? null : (v.postingDate ?? v.invoiceDate));
  const [missing, setMissing] = useState(false);
  const { save, busy, fields } = useSave(() => api.post(`invoices/${v.id}/send`, { postingDate: date }), { done: v.erpKind === 'business_central' ? 'On its way to Business Central' : 'Waits for your ERP to fetch it', then: onClose, refresh });
  return (
    <FormDialog title="Send it again?" tone={tone} main="Send again" busy={busy} onSend={() => (date ? void save() : setMissing(true))} onClose={onClose}>
      <p>{problem.words.why} {v.erpKind === 'business_central' ? 'Apex AP first looks for the invoice there, so sending it again does not post it twice.' : 'Make sure first that it was not posted there after all.'}</p>
      <DateField label="Posting date" value={date} onChange={(d) => { setDate(d); setMissing(false); }} error={missing ? 'Choose a day in an open month.' : fields.postingDate} hint={`The invoice date stays ${v.invoiceDate ? new Date(`${v.invoiceDate}T00:00:00`).toLocaleDateString('en-US', { dateStyle: 'medium' }) : 'as it is'}.`} />
    </FormDialog>
  );
}
