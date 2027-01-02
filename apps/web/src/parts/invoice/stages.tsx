'use client';
import { INVOICE_STATES, type InvoiceState } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { api, query } from '@/lib/api';
import { Press } from '@/ui';
import s from './stages.module.css';

type Stage = InvoiceState | 'open' | 'all';
const STAGES: [value: Stage, name: string][] = [['open', 'All open'], ...(Object.entries(INVOICE_STATES) as [InvoiceState, string][]), ['all', 'All']];
const OPEN: InvoiceState[] = ['reading', 'checks', 'approval', 'posting'];

/** The way of an invoice as a row of blocks, each with how many are there. Pressing one shows those. */
export function Stages({ companyId, value, onChange }: { companyId: string | null; value: string; onChange: (value: string) => void }) {
  const { data } = useQuery({ queryKey: ['invoices', 'states', companyId], queryFn: () => api.get<Partial<Record<InvoiceState, number>>>(`invoices/states${query({ companyId })}`), refetchInterval: (q) => (q.state.data?.reading ? 3000 : 60_000) });
  const of = (v: Stage) => {
    if (!data) return '';
    const sum = (list: InvoiceState[]) => list.reduce((n, x) => n + (data[x] ?? 0), 0);
    return (v === 'open' ? sum(OPEN) : v === 'all' ? sum(Object.keys(data) as InvoiceState[]) : (data[v] ?? 0)).toLocaleString('en-US');
  };
  return (
    <div className={s.stages} role="group" aria-label="Where the invoices are">
      {STAGES.map(([stage, name]) => (
        <Press key={stage} className={s.stage} aria-pressed={value === stage} data-none={of(stage) === '0' || undefined} onClick={() => onChange(stage)}>
          <b>{of(stage)}</b> {name}
        </Press>
      ))}
    </div>
  );
}
