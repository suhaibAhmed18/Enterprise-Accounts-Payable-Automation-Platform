'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { InvoiceWork, useInvoice } from '@/parts/invoice/work';
import s from '../invoices.module.css';

export default function OneInvoice() {
  const { id } = useParams<{ id: string }>();
  const { data } = useInvoice(id);
  return (
    <div className={s.one}>
      <title>{`${data ? `${data.supplierName ?? 'Invoice'} ${data.number ?? ''}` : 'Invoice'}, Apex AP`}</title>
      <h1 className="hidden-text">{data ? `${data.supplierName ?? 'Invoice'} ${data.number ?? ''}` : 'Invoice'}</h1>
      <div><Link className={s.back} href="/invoices">All invoices</Link></div>
      <InvoiceWork id={id} />
    </div>
  );
}
