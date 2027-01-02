'use client';
import { showMoney } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { useAddress } from '@/lib/address';
import { api, query } from '@/lib/api';
import { toDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import { Filters } from '@/parts/filters';
import { Ledger } from '@/parts/ledger';
import { Empty, Failed, Loading, Page, Section } from '@/parts/page';
import { DateRangeField, type Days, Segments, Select } from '@/ui';
import { Bars, Columns } from './charts';
import s from './reports.module.css';

interface Report {
  total: { arrived: number; posted: number; rejected: number; open: number; amount: string; untouched: number; done: number; hoursToApproval: string | null; hoursToPosted: string | null };
  months: { month: string; arrived: number; amount: string }[];
  kinds: { kind: string; name: string; count: number; open: number; accepted: number; hours: string | null }[];
  suppliers: { id: string; name: string; invoices: number; amount: string; problems: number }[];
  approvers: { id: string; name: string; decided: number; waiting: number; hours: string | null }[];
  aging: { days: '0' | '3' | '8' | '15'; invoices: number; amount: string }[];
}
const ago = (days: number) => { const d = new Date(); d.setDate(d.getDate() - days); return toDay(d); };
const startOf = (what: 'month' | 'year') => { const d = new Date(); return toDay(new Date(d.getFullYear(), what === 'year' ? 0 : d.getMonth(), 1)); };
const PERIODS: Record<string, () => Days> = { '30': () => ({ from: ago(29), to: toDay(new Date()) }), '90': () => ({ from: ago(89), to: toDay(new Date()) }), month: () => ({ from: startOf('month'), to: toDay(new Date()) }), year: () => ({ from: startOf('year'), to: toDay(new Date()) }) };
const AGES = { '0': 'Less than 3 days', '3': '3 to 7 days', '8': '8 to 14 days', '15': '15 days or more' };
const sayHours = (h: string | null) => (h === null ? 'Not yet' : Number(h) < 1 ? 'under an hour' : Number(h) < 48 ? `${Math.round(Number(h))} ${Math.round(Number(h)) === 1 ? 'hour' : 'hours'}` : `${Math.round(Number(h) / 24)} days`);
const short = (a: string) => Number(a).toLocaleString('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
const sayMonth = (m: string, long = false) => new Date(`${m}-15T12:00:00`).toLocaleDateString('en-US', long ? { month: 'long', year: 'numeric' } : { month: 'short' });
const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

export default function Reports() {
  const { me, can } = useSession();
  const companies = me.companies.filter((c) => can('reports.view', c.id));
  const [period, setPeriod] = useAddress('period', '90');
  const [from, setFrom] = useAddress('from', '');
  const [to, setTo] = useAddress('to', '');
  const days: Days = period === 'own' && from && to ? { from, to } : (PERIODS[period] ?? PERIODS['90']!)();
  const [companyId, setCompanyId] = useAddress('company', 'all');
  const [measure, setMeasure] = useState<'amount' | 'arrived'>('amount');
  const scope = { from: days.from, to: days.to, companyId: companyId === 'all' ? null : companyId };
  const report = useQuery({ queryKey: ['reports', scope], queryFn: () => api.get<Report>(`reports${query(scope)}`), placeholderData: keepPreviousData });
  const r = report.data;
  const t = r?.total;
  return (
    <Page title="Reports" intro="How invoices move through your companies, and what holds them up.">
      <Filters set={companyId === 'all' ? 0 : 1} find={<Select label="Period" value={period} onChange={(p) => { setPeriod(p); setFrom(p === 'own' ? days.from : ''); setTo(p === 'own' ? days.to : ''); }} options={[{ value: '30', label: 'Last 30 days' }, { value: '90', label: 'Last 90 days' }, { value: 'month', label: 'This month' }, { value: 'year', label: 'This year' }, { value: 'own', label: 'Other days' }]} />}>
        <DateRangeField label="Invoices that arrived" value={days} onChange={(d) => { setPeriod('own'); setFrom(d.from); setTo(d.to); }} />
        {companies.length > 1 && <Select label="Company" value={companyId} onChange={setCompanyId} options={[{ value: 'all', label: 'All companies' }, ...companies.map((c) => ({ value: c.id, label: c.name }))]} />}
      </Filters>
      {report.isError ? <Failed error={report.error} again={() => void report.refetch()} /> : !r || !t ? <Loading what="the report" /> : t.arrived === 0 ? <Empty title="Nothing arrived in this time">Choose a longer period, or another company.</Empty> : (
        <>
          <dl className={s.numbers}>
            <div className={`${s.first} lit`}><dt>passed at the first try</dt><dd>{t.done ? `${Math.round((t.untouched / t.done) * 100)}%` : 'None yet'}</dd><dd>{t.done ? `${t.untouched} of ${count(t.done, 'approved invoice')}` : 'No invoice was approved in this time'}</dd></div>
            <div><dt>arrived</dt><dd>{t.arrived.toLocaleString('en-US')}</dd><dd>{showMoney(t.amount)} in US dollars</dd></div>
            <div><dt>until half are approved</dt><dd>{sayHours(t.hoursToApproval)}</dd><dd>and {sayHours(t.hoursToPosted).toLowerCase()} until they are posted</dd></div>
            <div><dt>still open</dt><dd>{t.open.toLocaleString('en-US')}</dd><dd>{count(t.posted, 'invoice')} posted, {t.rejected} rejected</dd></div>
          </dl>

          <div className={s.wide}>
          <Section title="Month by month" aside={<div className={s.measure}><Segments label="Show" value={measure} onChange={(v) => setMeasure(v as 'amount')} options={[{ value: 'amount', label: 'Amount' }, { value: 'arrived', label: 'Number' }]} /></div>}>
            <Columns label={measure === 'amount' ? 'Amount of all invoices by month' : 'Number of invoices by month'} rows={r.months.map((m) => ({ key: m.month, name: sayMonth(m.month), value: Number(m[measure]), say: measure === 'amount' ? short(m.amount) : String(m.arrived), more: `${sayMonth(m.month, true)}: ${count(m.arrived, 'invoice')}, ${showMoney(m.amount)}` }))} />
          </Section>
            {r.aging.length > 0 && (
              <Section title="How long open invoices have waited">
                <Bars label="Open invoices by age" head={['Age', 'Invoices']} rows={r.aging.map((a) => ({ key: a.days, name: AGES[a.days], note: showMoney(a.amount), value: a.invoices, say: String(a.invoices) }))} />
              </Section>
            )}
          </div>
          <div className={s.two}>
            <Section title="What held invoices up">
              {r.kinds.length ? <Bars label="How often each problem came up" head={['Problem', 'How often']} rows={r.kinds.map((k) => ({ key: k.kind, name: k.name, note: [k.hours !== null && `usually solved in ${sayHours(k.hours)}`, k.open > 0 && `${k.open} open now`, k.accepted > 0 && `${k.accepted} accepted`].filter(Boolean).join(', '), value: k.count, say: String(k.count) }))} /> : <p>Nothing did.</p>}
            </Section>
            <Section title="Largest suppliers">
              <Bars label="Amount by supplier" head={['Supplier', 'Amount']} rows={r.suppliers.slice(0, 10).map((x) => ({ key: x.id, name: x.name, note: `${count(x.invoices, 'invoice')}${x.problems ? `, ${x.problems} with trouble` : ''}`, value: Number(x.amount), say: showMoney(x.amount) }))} />
            </Section>
          </div>
          {r.approvers.length > 0 && (
            <Section title="Who decides">
              <Ledger label="Approvers" rows={r.approvers} idOf={(a) => a.id} columns={[{ key: 'name', label: 'Name', cell: (a) => a.name }, { key: 'decided', label: 'Decided', cell: (a) => a.decided, end: true }, { key: 'waiting', label: 'Waiting now', cell: (a) => a.waiting, end: true }, { key: 'hours', label: 'Usually takes', cell: (a) => sayHours(a.hours), end: true, leave: 2 }]} />
            </Section>
          )}
          <Section title="Take it with you">
            <p className={s.lead}>Tables for Excel, with every row of the chosen time and company. The audit trail notes who downloaded what.</p>
            <ul className={s.files}>
              {([['invoices', 'All invoices'], ['problems', 'All problems and how they ended'], ['approvals', 'All decisions and who made them']] as const).map(([what, label]) => (
                <li key={what}><a href={`/api/reports/export${query({ ...scope, what })}`} download><Download size={20} aria-hidden="true" /> {label}</a></li>
              ))}
            </ul>
          </Section>
        </>
      )}
    </Page>
  );
}
