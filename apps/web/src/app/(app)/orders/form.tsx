'use client';
import { cents, dec, showMoney, sum } from '@apex/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { toDay } from '@/lib/dates';
import { isNumber, plain, price, tidy } from '@/lib/numbers';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { FormDialog } from '@/parts/form';
import styles from '@/parts/list.module.css';
import { useSuppliers } from '@/parts/suppliers';
import { Button, DateField, IconButton, SearchSelect, Select, TextField, useGlide, useMessages } from '@/ui';
import s from './orders.module.css';
import { type Order, ORDER_STATES, type OrderState } from './types';

interface Line { key: number; lineNo: number; itemNumber: string | null; description: string; quantity: string; price: string }

export function OrderForm({ order: o, onClose }: { order?: Order; onClose: () => void }) {
  const { me, can } = useSession();
  const companies = me.companies.filter((c) => can('orders.edit', c.id));
  const count = useRef(o?.lines.length ?? 1);
  const [companyId, setCompanyId] = useState(o?.companyId ?? companies[0]?.id ?? '');
  const [supplierId, setSupplierId] = useState<string | null>(o?.supplierId ?? null);
  const [number, setNumber] = useState(o?.number ?? '');
  const [orderDate, setOrderDate] = useState<string | null>(o ? o.orderDate : toDay(new Date()));
  const [state, setState] = useState<OrderState>(o?.state ?? 'open');
  const [lines, setLines] = useState<Line[]>(o ? o.lines.map((l, key) => ({ key, lineNo: l.lineNo, itemNumber: l.itemNumber, description: l.description, quantity: tidy(l.quantity), price: price(l.unitPrice) })) : [{ key: 0, lineNo: 1, itemNumber: null, description: '', quantity: '1', price: '' }]);
  const suppliers = useSuppliers();
  const messages = useMessages();
  const list = useRef<HTMLOListElement>(null);
  useGlide(list);
  const change = (key: number, to: Partial<Line>) => setLines((now) => now.map((l) => (l.key === key ? { ...l, ...to } : l)));
  const total = cents(sum(lines.map((l) => isNumber(l.quantity) && isNumber(l.price) ? dec(plain(l.quantity)).times(plain(l.price)).toFixed(2) : '0')));
  const { save, busy, fields } = useSave(
    () => {
      const body = { companyId, supplierId: supplierId ?? '', number, orderDate, state, currency: o?.currency ?? 'USD', buyerId: o ? o.buyerId : me.id, lines: lines.map((l) => ({ lineNo: l.lineNo, itemNumber: l.itemNumber, description: l.description, quantity: plain(l.quantity), unitPrice: plain(l.price) })) };
      return o ? api.put(`orders/${o.id}`, body) : api.post('orders', body);
    },
    { done: o ? `Order ${number} saved` : `Order ${number} added`, then: onClose, refresh: ['orders', 'order', 'invoice', 'invoices', 'stuck'] },
  );
  return (
    <FormDialog title={o ? `Edit order ${o.number}` : 'Add an order'} main={o ? 'Save' : 'Add order'} busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      {!o && companies.length > 1 && <Select label="Company" value={companyId} onChange={setCompanyId} options={companies.map((c) => ({ value: c.id, label: c.name }))} error={fields.companyId} />}
      <SearchSelect label="Supplier" value={supplierId} onChange={setSupplierId} options={suppliers.options} onSearch={suppliers.onSearch} nothing={suppliers.nothing} known={o ? [{ value: o.supplierId, label: o.supplierName }] : undefined} error={fields.supplierId && 'Choose the supplier.'} />
      <div className={styles.pair}>
        <TextField label="Order number" value={number} onChange={setNumber} error={fields.number} autoComplete="off" />
        <DateField label="Ordered on" value={orderDate} onChange={setOrderDate} error={fields.orderDate} />
      </div>
      {o && <Select label="State" value={state} onChange={(v) => setState(v as OrderState)} options={Object.entries(ORDER_STATES).map(([value, label]) => ({ value, label }))} />}
      <h3>Lines</h3>
      <ol ref={list} className={s.lines}>
        {lines.map((l, i) => (
          <li key={l.key} data-id={l.key}>
            <div className={s.text}><TextField label="Description" value={l.description} onChange={(description) => change(l.key, { description })} error={fields[`lines.${i}.description`]} autoComplete="off" /></div>
            <TextField label="Quantity" inputMode="decimal" autoComplete="off" value={l.quantity} onChange={(quantity) => change(l.key, { quantity })} error={fields[`lines.${i}.quantity`]} />
            <TextField label="Price each" inputMode="decimal" autoComplete="off" value={l.price} onChange={(t) => change(l.key, { price: t })} error={fields[`lines.${i}.unitPrice`]} />
            <IconButton label={`Remove line ${i + 1}`} disabled={lines.length === 1} icon={<Trash2 size={20} />} onClick={() => { setLines(lines.filter((x) => x.key !== l.key)); messages.done(`Line ${i + 1} removed`, { undo: () => setLines((now) => [...now.slice(0, i), l, ...now.slice(i)]) }); }} />
          </li>
        ))}
      </ol>
      <div className={s.foot}>
        <Button icon={<Plus size={18} />} onClick={() => { count.current += 1; setLines([...lines, { key: count.current, lineNo: Math.max(0, ...lines.map((l) => l.lineNo)) + 1, itemNumber: null, description: '', quantity: '1', price: '' }]); }}>Add a line</Button>
        <p>Total {showMoney(total, o?.currency ?? 'USD')}</p>
      </div>
    </FormDialog>
  );
}
