'use client';
import { cents, dec, FIELD_NAMES, type InvoiceField, showMoney, sum } from '@apex/shared';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useRef } from 'react';
import { api } from '@/lib/api';
import { useDraft } from '@/lib/draft';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { Button, DateField, IconButton, SearchSelect, Select, TextField, useGlide, useMessages } from '@/ui';
import { useChoices } from './dialogs';
import { formOf } from './form';
import { plain, price, tidy } from '@/lib/numbers';
import { DraftNote } from '../draft-note';
import { useSuppliers } from '../suppliers';
import s from './invoice.module.css';
import type { Invoice } from './types';

type Form = ReturnType<typeof formOf>;
type FormLine = Omit<Form['lines'][number], 'id'> & { id?: string; key: string };

/** Beside the page: every field, the ones in doubt marked, and the lines with their accounts. */
export function Edit({ v, onDone, onLook }: { v: Invoice; onDone: () => void; /** Shows the place of a field on the page. */ onLook: (field: string) => void }) {
  const { me, can } = useSession();
  const suppliers = useSuppliers();
  const messages = useMessages();
  const list = useRef<HTMLOListElement>(null);
  useGlide(list);
  const draft = useDraft(`invoice ${v.id} ${v.version}`, () => ({ f: formOf(v) as Form, lines: formOf(v).lines.map((l): FormLine => ({ ...l, key: l.id, quantity: tidy(l.quantity), unitPrice: price(l.unitPrice) })) }));
  const { f, lines } = draft.value;
  const setF = (next: (now: Form) => Form) => draft.set((now) => ({ ...now, f: next(now.f) }));
  const setLines = (next: FormLine[] | ((now: FormLine[]) => FormLine[])) => draft.set((now) => ({ ...now, lines: typeof next === 'function' ? next(now.lines) : next }));
  const choices = useChoices(f.companyId);
  const companies = me.companies.filter((c) => c.id === v.companyId || can('invoices.edit', c.id));
  /** Departments, accounts and cost centers belong to one company. */
  const move = (companyId: string) => { set({ companyId, branchId: null, departmentId: null }); setLines((now) => now.map((l) => ({ ...l, accountId: null, costCenterId: null, orderLineId: null }))); };
  const set = (change: Partial<Form>) => setF((now) => ({ ...now, ...change }));
  const money = (field: 'subtotal' | 'freight' | 'tax' | 'total') => ({ value: f[field] ?? '', onChange: (t: string) => set({ [field]: t || null }), onBlur: () => set({ [field]: f[field] && /^-?[\d,$ ]+(\.\d+)?$/.test(f[field]) ? cents(plain(f[field])) : f[field] }) });
  const line = (key: string, change: Partial<FormLine>) => setLines((now) => now.map((l) => (l.key === key ? { ...l, ...change } : l)));
  /** The amount follows quantity and price, unless somebody typed another one. */
  const count = (l: FormLine, change: Partial<FormLine>) => {
    const next = { ...l, ...change };
    const q = plain(next.quantity);
    const p = plain(next.unitPrice);
    line(l.key, /^-?\d+(\.\d+)?$/.test(q) && /^-?\d+(\.\d+)?$/.test(p) ? { ...change, amount: cents(dec(q).times(p)) } : change);
  };
  const doubt = (field: InvoiceField) => (v.unsure.includes(field) ? 'Hard to read. Compare it with the page.' : undefined);
  const { save, busy, fields } = useSave(
    () =>
      api.put(`invoices/${v.id}`, {
        ...f,
        subtotal: f.subtotal && plain(f.subtotal), freight: f.freight && plain(f.freight), tax: f.tax && plain(f.tax), total: f.total && plain(f.total), taxRate: f.taxRate && plain(f.taxRate).replace('%', ''),
        lines: lines.map(({ key: _, ...l }) => ({ ...l, quantity: plain(l.quantity), unitPrice: plain(l.unitPrice), amount: plain(l.amount) })),
        confirmed: true,
      }),
    { done: 'Saved and checked', then: () => { draft.drop(); onDone(); }, refresh: ['invoice', 'invoices', 'stuck', 'approvals', 'home'] },
  );
  const numbers = lines.filter((l) => /^-?[\d,]+(\.\d+)?$/.test(l.amount)).map((l) => plain(l.amount));
  const field = (name: string) => fields[name];
  const look = (name: string) => ({ onFocusCapture: () => onLook(name) });
  return (
    <form className={s.edit} noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); void save(); }} aria-label="Correct the invoice">
      <div className={s.editHead}>
        <h2>{v.unsure.length ? 'Compare with the page' : 'Correct the invoice'}</h2>
        {v.readingProblem && <p>{v.readingProblem}</p>}
      </div>
      <DraftNote back={draft.back} again={draft.again} />
      <div className={s.fields}>
        {companies.length > 1 && <div className={s.wide} {...look('company')}><Select label="Company" value={f.companyId} onChange={move} options={companies.map((c) => ({ value: c.id, label: c.name }))} error={field('companyId') ?? (v.unsure.includes('company') ? `The page seems to name another company${v.found.billTo ? `: ${v.found.billTo.value}` : ''}.` : undefined)} /></div>}
        <div className={s.wide} {...look('supplier')}>
          <SearchSelect label="Supplier" value={f.supplierId} onChange={(supplierId) => set({ supplierId })} options={suppliers.options} onSearch={suppliers.onSearch} nothing={suppliers.nothing} known={v.supplierId && v.supplierName ? [{ value: v.supplierId, label: v.supplierName }] : undefined} hint={f.supplierId ? undefined : `The page says: ${v.supplierName ?? 'nothing that could be read'}`} error={field('supplierId') ?? doubt('supplier')} />
        </div>
        <div {...look('number')}><TextField label="Invoice number" value={f.number ?? ''} onChange={(number) => set({ number })} error={field('number') ?? doubt('number')} autoComplete="off" /></div>
        <div {...look('orderNumber')}><TextField label="Order number" optional value={f.orderNumber ?? ''} onChange={(orderNumber) => set({ orderNumber })} error={field('orderNumber') ?? doubt('orderNumber')} autoComplete="off" /></div>
        <div {...look('date')}><DateField label="Invoice date" value={f.date} onChange={(date) => set({ date })} error={field('date') ?? doubt('date')} /></div>
        <div {...look('dueDate')}><DateField label="Due date" optional value={f.dueDate} onChange={(dueDate) => set({ dueDate })} error={field('dueDate') ?? doubt('dueDate')} /></div>
        {(choices.data?.departments.length ?? 0) > 0 && <Select label="Department" optional value={f.departmentId ?? 'none'} onChange={(x) => set({ departmentId: x === 'none' ? null : x })} options={[{ value: 'none', label: 'None' }, ...choices.data!.departments.map((d) => ({ value: d.id, label: d.name }))]} />}
        {(choices.data?.branches.length ?? 0) > 0 && <Select label="Branch" optional value={f.branchId ?? 'none'} onChange={(x) => set({ branchId: x === 'none' ? null : x })} options={[{ value: 'none', label: 'None' }, ...choices.data!.branches.map((d) => ({ value: d.id, label: d.name }))]} />}
      </div>

      <h3>Lines</h3>
      {doubt('lines') && <p className={s.doubt}>The table was hard to read. Compare each line with the page.</p>}
      <ol ref={list} className={s.lines}>
        {lines.map((l, i) => (
          <li key={l.key} data-id={l.key}>
            <div className={s.lineText}><TextField label={`Line ${i + 1}`} value={l.description} onChange={(description) => line(l.key, { description })} error={field(`lines.${i}.description`)} /></div>
            <TextField label="Quantity" value={l.quantity} onChange={(quantity) => count(l, { quantity })} error={field(`lines.${i}.quantity`)} inputMode="decimal" />
            <TextField label="Price" value={l.unitPrice} onChange={(unitPrice) => count(l, { unitPrice })} error={field(`lines.${i}.unitPrice`)} inputMode="decimal" />
            <TextField label="Amount" value={l.amount} onChange={(x) => line(l.key, { amount: x })} error={field(`lines.${i}.amount`)} inputMode="decimal" />
            <IconButton look="quiet" label={`Remove line ${i + 1}`} icon={<Trash2 size={20} />} onClick={() => { setLines(lines.filter((x) => x.key !== l.key)); messages.done(`Line ${i + 1} removed`, { undo: () => setLines((now) => [...now.slice(0, i), l, ...now.slice(i)]) }); }} />
            {(choices.data?.accounts.length ?? 0) > 0 && (
              <div className={s.coding}>
                <SearchSelect label="Account" value={l.accountId} onChange={(accountId) => setLines(lines.map((x) => (x.key === l.key || (i === 0 && !x.accountId) ? { ...x, accountId } : x)))} options={choices.data!.accounts.map((a) => ({ value: a.id, label: `${a.number} ${a.name}` }))} placeholder="Number or name" />
                {choices.data!.costCenters.length > 0 && <SearchSelect label="Cost center" optional value={l.costCenterId} onChange={(costCenterId) => line(l.key, { costCenterId })} options={choices.data!.costCenters.map((c) => ({ value: c.id, label: `${c.code} ${c.name}` }))} />}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className={s.lineFoot}>
        <Button look="quiet" icon={<Plus size={18} />} onClick={() => setLines([...lines, { key: crypto.randomUUID(), itemNumber: null, description: '', quantity: '1', unitPrice: '', amount: '', orderLineId: null, accountId: lines.at(-1)?.accountId ?? null, costCenterId: lines.at(-1)?.costCenterId ?? null }])}>Add a line</Button>
        <p>Together {showMoney(sum(numbers), v.currency)}</p>
      </div>

      <h3>Amounts</h3>
      <div className={s.fields}>
        <div {...look('subtotal')}><TextField label="Subtotal" {...money('subtotal')} error={field('subtotal') ?? doubt('subtotal')} inputMode="decimal" /></div>
        <div {...look('freight')}><TextField label="Freight" optional {...money('freight')} error={field('freight') ?? doubt('freight')} inputMode="decimal" hint="Only when it is not a line above." /></div>
        <div {...look('tax')}><TextField label="Sales tax" {...money('tax')} error={field('tax') ?? doubt('tax')} inputMode="decimal" /></div>
        <div {...look('total')}><TextField label="Total" {...money('total')} error={field('total') ?? doubt('total')} inputMode="decimal" /></div>
      </div>
      <div className={s.editFoot}>
        <Button look="main" type="submit" busy={busy}>{v.unsure.length ? 'Everything is right now' : 'Save'}</Button>
        <Button onClick={() => { draft.drop(); onDone(); }}>Cancel</Button>
      </div>
    </form>
  );
}
export const fieldName = (f: string) => FIELD_NAMES[f as InvoiceField] ?? f;
