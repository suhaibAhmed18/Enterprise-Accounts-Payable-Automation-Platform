'use client';
import { dec, INVOICE_STATES, showMoney, showQuantity } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import list from '@/parts/list.module.css';
import { Facts, Failed, Loading } from '@/parts/page';
import { Button } from '@/ui';
import { OrderForm } from './form';
import type { Order } from './types';

export function OrderPanel({ id }: { id: string }) {
  const { can } = useSession();
  const [editing, setEditing] = useState(false);
  const order = useQuery({ queryKey: ['order', id], queryFn: () => api.get<Order>(`orders/${id}`) });
  const o = order.data;
  if (order.isError) return <div className={list.panel}><Failed error={order.error} again={() => void order.refetch()} /></div>;
  if (!o) return <div className={list.panel}><Loading what="the order" /></div>;
  return (
    <div className={list.panel}>
      <Facts items={[['Supplier', o.supplierName], ['Company', o.companyName], ['Ordered', o.orderDate && sayDay(o.orderDate)], ['Ordered by', o.buyerName], ['Comes from', o.erpId ? 'Your ERP. Change it there, and it is updated here.' : 'Entered here']]} />
      {!o.erpId && can('orders.edit', o.companyId) && <div><Button look="main" onClick={() => setEditing(true)}>Edit</Button></div>}
      <table className={list.table}>
        <caption className="hidden-text">Lines of order {o.number}</caption>
        <thead><tr><th scope="col">Description</th><th scope="col">Ordered</th><th scope="col">Invoiced</th><th scope="col" className={list.leave}>Price</th><th scope="col">Amount</th></tr></thead>
        <tbody>
          {o.lines.map((l) => {
            const invoiced = dec(l.invoiced).gt(l.erpInvoiced) ? l.invoiced : l.erpInvoiced;
            return <tr key={l.id}><th scope="row">{l.description}{l.itemNumber && <small>{l.itemNumber}</small>}</th><td>{showQuantity(l.quantity)}</td><td>{dec(invoiced).isZero() ? 'None' : showQuantity(invoiced)}</td><td className={list.leave}>{showMoney(l.unitPrice, o.currency, { price: true })}</td><td>{showMoney(l.amount, o.currency)}</td></tr>;
          })}
        </tbody>
        <tfoot><tr><th scope="row">Total</th><td /><td /><td className={list.leave} /><td>{showMoney(o.total, o.currency)}</td></tr></tfoot>
      </table>
      <section>
        <h2>Invoices for this order</h2>
        {o.invoices.length ? <ul className={list.entries}>{o.invoices.map((i) => <li key={i.id}><div><b><Link href={`/invoices/${i.id}`}>{i.number ?? 'Without a number'}</Link></b><span>{[i.invoiceDate && sayDay(i.invoiceDate), INVOICE_STATES[i.state]].filter(Boolean).join(', ')}</span></div><b>{i.total && showMoney(i.total, o.currency)}</b></li>)}</ul> : <p className={list.nothing}>None so far.</p>}
      </section>
      {editing && <OrderForm order={o} onClose={() => setEditing(false)} />}
    </div>
  );
}
