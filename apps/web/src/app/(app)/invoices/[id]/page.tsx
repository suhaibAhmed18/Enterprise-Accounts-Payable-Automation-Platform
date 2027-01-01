'use client';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { InvoiceWork, useInvoice } from '@/parts/invoice/work';
import q from '@/parts/queue.module.css';
import s from '../invoices.module.css';

export default function OneInvoice() {
  const { id } = useParams<{ id: string }>();
  const { data } = useInvoice(id);
  const name = data ? `${data.supplierName ?? 'Invoice'} ${data.number ?? ''}`.trim() : 'Invoice';
  return (
    <div className={s.one} data-open="true">
      <title>{`${name}, Apex AP`}</title>
      <h1 className="hidden-text">{name}</h1>
      <Link className={`${q.back} ${s.up}`} href="/invoices"><ChevronLeft size={22} aria-hidden="true" /> All invoices</Link>
      <InvoiceWork id={id} />
    </div>
  );
}
