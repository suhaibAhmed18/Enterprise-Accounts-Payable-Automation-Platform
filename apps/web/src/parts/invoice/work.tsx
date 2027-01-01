'use client';
import { PROBLEM_KINDS, type ProblemKind, showMoney, showQuantity } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useEffect, useState } from 'react';
import { sayAction } from '@/app/(app)/audit/words';
import { ApiError, api } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { useDraft } from '@/lib/draft';
import { remember } from '@/lib/recent';
import { useSave } from '@/lib/save';
import { useTime } from '@/lib/time';
import { Failed } from '@/parts/page';
import { Button, Scroll, Tabs, TextArea, Viewer } from '@/ui';
import { Edit } from './edit';
import s from './invoice.module.css';
import { Panel } from './panel';
import { type Invoice, placeOf } from './types';

export const useInvoice = (id: string) =>
  useQuery({
    queryKey: ['invoice', id],
    queryFn: () => api.get<Invoice>(`invoices/${id}`),
    // Reading and posting happen in the background, so the page looks again by itself.
    refetchInterval: (q) => (['reading', 'checks', 'posting'].includes(q.state.data?.state ?? '') && !q.state.data?.problems.length ? 2500 : false),
  });

/** One invoice: its page, everything about it, and what to do. Used wherever somebody works on an invoice. */
export function InvoiceWork({ id, inside }: { id: string; /** Opened inside a row of a list, so it has a height of its own. */ inside?: boolean }) {
  const invoice = useInvoice(id);
  const [editing, setEditing] = useState(false);
  const [look, setLook] = useState<string | null>(null);
  const [tab, setTab] = useState('page');
  const v = invoice.data;
  const name = v && `${v.supplierName ?? 'Invoice'} ${v.number ?? v.fileName ?? ''}`.trim();
  const note = v?.total ? showMoney(v.total, v.currency) : undefined;
  useEffect(() => { if (name) remember({ id, label: name, note }); }, [id, name, note]);
  if (invoice.isError) return <div className={s.alone}><Failed error={invoice.error} again={invoice.error instanceof ApiError && invoice.error.status === 404 ? undefined : () => void invoice.refetch()} /></div>;
  if (!v || !name) return <div className={`${s.work} ${inside ? s.inside : ''}`} role="status"><span className="hidden-text">Loading the invoice</span><div className={s.ghostPage}><i /></div><div className={s.ghostPanel}><i /><i /><i /></div></div>;
  const top = v.problems[0];
  const field = editing ? look : (top?.field ?? null);
  return (
    <div className={`${s.work} ${inside ? s.inside : ''} ${editing ? s.editing : ''}`} style={top ? ({ '--tone': `var(--${top.tone})` } as React.CSSProperties) : undefined}>
      <div className={s.middle}>
        <Tabs
          label="Invoice"
          value={editing ? 'page' : tab}
          onChange={setTab}
          tabs={[
            { value: 'page', label: 'Page', content: v.fileName ? <div className={s.viewer}><Viewer key={id} src={`/api/invoices/${id}/page`} name={name} height="100%" mark={placeOf(v, field)} /></div> : <p className={s.alone}>This invoice came from another system without a page.</p> },
            { value: 'details', label: 'Details', content: <Details v={v} /> },
            { value: 'talk', label: 'Comments', count: v.comments.length || undefined, content: <Talk v={v} /> },
            { value: 'history', label: 'History', content: <History v={v} /> },
          ]}
        />
      </div>
      {editing ? <Edit key={v.version} v={v} onDone={() => setEditing(false)} onLook={setLook} /> : <Panel v={v} onEdit={() => { setTab('page'); setEditing(true); }} />}
    </div>
  );
}

function Details({ v }: { v: Invoice }) {
  const usd = (a: string | null) => (a === null ? null : showMoney(a, v.currency));
  const coded = v.lines.some((l) => l.accountNumber);
  const facts: [string, string | null][] = [
    ['Supplier', v.supplierName], ['Company', v.companyName], ['Department', v.departmentName], ['Invoice number', v.number], ['Invoice date', v.invoiceDate && sayDay(v.invoiceDate)], ['Due date', v.dueDate && sayDay(v.dueDate)],
    ['Order', v.orderNumber && (v.orderFound ? v.orderFound : `${v.orderNumber}, not found`)], ['Bank account ends', v.bankLast4], ['Number in the ERP', v.erpNumber],
    ['Came in by', v.source === 'email' ? `Email from ${v.sender ?? 'an unknown address'}` : v.source === 'api' ? 'Another system' : (v.enteredByName ?? 'Upload')],
  ];
  return (
    <Scroll label="Details" height="100%">
      <div className={s.details}>
        <dl className={s.facts}>{facts.filter(([, x]) => x).map(([k, x]) => <div key={k}><dt>{k}</dt><dd>{x}</dd></div>)}</dl>
        <table className={s.table}>
          <caption className="hidden-text">Lines</caption>
          <thead><tr><th scope="col">Description</th><th scope="col">Quantity</th><th scope="col">Price</th><th scope="col">Amount</th></tr></thead>
          <tbody>
            {v.lines.map((l) => (
              <tr key={l.id}>
                <th scope="row">{l.description}{(coded || l.orderLineNo) && <small>{[l.accountNumber ? `${l.accountNumber} ${l.accountName}` : coded ? 'No account yet' : null, l.costCenterName, l.orderLineNo ? `line ${l.orderLineNo} of the order` : null].filter(Boolean).join(', ')}</small>}</th>
                <td>{showQuantity(l.quantity)}</td><td>{showMoney(l.unitPrice, v.currency, { price: true })}</td><td>{usd(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {([['Subtotal', v.subtotal], ['Freight', v.freight], ['Sales tax', v.tax], ['Total', v.total]] as const).filter(([, a]) => a !== null).map(([k, a]) => <tr key={k} className={k === 'Total' ? s.sum : undefined}><th scope="row" colSpan={3}>{k}</th><td>{usd(a)}</td></tr>)}
          </tfoot>
        </table>
      </div>
    </Scroll>
  );
}

function Talk({ v }: { v: Invoice }) {
  const sayTime = useTime();
  const draft = useDraft(`comment ${v.id}`, () => '');
  const { value: text, set: setText } = draft;
  const { save, busy, fields } = useSave(() => api.post(`invoices/${v.id}/comments`, { text }), { then: () => { setText(''); draft.drop(); }, refresh: ['invoice'] });
  return (
    <Scroll label="Comments" height="100%">
      <div className={s.details}>
        {v.comments.length === 0 && <p>Nobody has written anything yet.</p>}
        <ol className={s.talk}>{v.comments.map((c) => <li key={c.id}><p><b>{c.by ?? 'Somebody who left'}</b> <span>{sayTime(c.createdAt)}</span></p><p>{c.text}</p></li>)}</ol>
        <form className="stack" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void save(); }}>
          <TextArea label="Your comment" value={text} onChange={setText} error={fields.text} hint="Everybody who may see this invoice can read it. Apex AP does not send it to the supplier. It cannot be changed or deleted later." />
          <div><Button type="submit" busy={busy}>Add comment</Button></div>
        </form>
      </div>
    </Scroll>
  );
}

function History({ v }: { v: Invoice }) {
  const sayTime = useTime();
  return (
    <Scroll label="History" height="100%">
      <ol className={`${s.details} ${s.history}`}>
        {v.history.map((h) => {
          const why = h.data.reason ?? h.data.comment ?? h.data.note ?? h.data.message;
          const kind = typeof h.data.kind === 'string' && h.data.kind in PROBLEM_KINDS ? PROBLEM_KINDS[h.data.kind as ProblemKind].name : null;
          return <li key={h.seq}><span>{sayTime(h.at)}</span><p><b>{h.actorName}</b>: {sayAction(h.action).replace(/^./, (c) => c.toLowerCase())}{kind && `, ${kind.toLowerCase().replace(/^erp/, 'ERP')}`}{typeof why === 'string' && why && <em>{why}</em>}</p></li>;
        })}
      </ol>
    </Scroll>
  );
}
