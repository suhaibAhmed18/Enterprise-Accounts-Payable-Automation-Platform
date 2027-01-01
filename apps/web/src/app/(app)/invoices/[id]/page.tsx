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
      <div><Link className={s.back} href="/invoices">All invoices</Link></div>
      <InvoiceWork id={id} />
    </div>
  );
}
