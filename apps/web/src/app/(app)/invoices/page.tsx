'use client';
import { INVOICE_STATES, type InvoiceState, type Page as Rows, PROBLEM_KINDS, type ProblemKind, showMoney } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAddress } from '@/lib/address';
import { api, query } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { isSmall } from '@/lib/phone';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { InvoiceWork } from '@/parts/invoice/work';
import { Filters } from '@/parts/filters';
import { Ledger } from '@/parts/ledger';
import { Empty, Failed, Flag, Loading, Page } from '@/parts/page';
import { Button, SearchField, Select } from '@/ui';
import { Upload } from './upload';

interface Row {
  id: string; number: string | null; invoiceDate: string | null; dueDate: string | null; receivedAt: string; total: string | null; currency: string; state: InvoiceState; companyName: string; supplierName: string | null; fileName: string | null;
  problems: { kind: ProblemKind; owner: string | null; ownerRole: string | null }[];
  approvers: { id: string; name: string }[];
}
const TONES = { missing: 'sun', amount: 'sun', fraud: 'coral', waiting: 'sky' } as const;
const SORTS = [{ value: 'received', label: 'Newest first' }, { value: 'due', label: 'Due first' }, { value: 'total', label: 'Largest first' }];

export default function Invoices() {
  const { me, can } = useSession();
  const sayTime = useTime();
  // On a phone an invoice gets the whole screen instead of a place inside the list.
  const router = useRouter();
  const [search, setSearch] = useAddress('search', '');
  const [state, setState] = useAddress('state', 'open');
  const [companyId, setCompanyId] = useAddress('company', 'all');
  const [sort, setSort] = useAddress('sort', 'received');
  const [at, setAt] = useAddress('page', '1');
  const page = Math.max(1, Number(at) || 1);
  const setPage = (n: number) => setAt(String(n));
  const [open, setOpen] = useState<string | null>(null);
  const [add, setAdd] = useAddress('add', '');
  const adding = add === 'yes' && can('invoices.edit');
  const setAdding = (on: boolean) => setAdd(on ? 'yes' : '');
  const list = useQuery({
    queryKey: ['invoices', search, state, companyId, sort, page],
    queryFn: () => api.get<Rows<Row> & { totals: Record<string, string> }>(`invoices${query({ search, state: state === 'all' ? null : state, companyId: companyId === 'all' ? null : companyId, sort, page })}`),
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.rows.some((r) => r.state === 'reading') ? 3000 : 60_000),
  });
  const filter = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); setOpen(null); };
  const where = (r: Row) => {
    const p = r.problems[0];
    if (p) return <Flag tone={TONES[PROBLEM_KINDS[p.kind].group]}>{PROBLEM_KINDS[p.kind].name}</Flag>;
    return <Flag tone={r.state === 'posted' ? 'done' : r.state === 'rejected' ? 'off' : undefined}>{INVOICE_STATES[r.state]}</Flag>;
  };
  const who = (r: Row) => (r.problems[0] ? (r.problems[0].owner ?? 'Nobody yet') : r.approvers.length ? r.approvers.map((a) => a.name).join(', ') : '');
  const filtered = Boolean(search) || state !== 'open' || companyId !== 'all';
  const mayAdd = can('invoices.edit');
  return (
    <Page title="Invoices" intro="Every supplier invoice, where it is, and who has it." actions={mayAdd && <Button look="main" icon={<Plus size={20} />} onClick={() => setAdding(true)}>Add invoices</Button>}>
      <Filters set={(state === 'open' ? 0 : 1) + (companyId === 'all' ? 0 : 1)} find={<SearchField label="Find an invoice" value={search} onChange={filter(setSearch)} placeholder="Supplier, number, order or amount" />}>
        <Select label="Show" value={state} onChange={filter(setState)} options={[{ value: 'open', label: 'Everything open' }, { value: 'all', label: 'All invoices' }, ...Object.entries(INVOICE_STATES).map(([value, label]) => ({ value, label }))]} />
        {me.companies.length > 1 && <Select label="Company" value={companyId} onChange={filter(setCompanyId)} options={[{ value: 'all', label: 'All companies' }, ...me.companies.map((c) => ({ value: c.id, label: c.name }))]} />}
        <Select label="Order" value={sort} onChange={filter(setSort)} options={SORTS} />
      </Filters>
      {list.isError ? <Failed error={list.error} again={() => void list.refetch()} /> : !list.data ? <Loading what="invoices" rows={9} /> : list.data.rows.length === 0 ? (
        filtered ? <Empty scene="search" title="No invoice fits">Change the search or the filters.</Empty> : (
          <Empty title="No open invoices" action={mayAdd && <Button look="main" onClick={() => setAdding(true)}>Add invoices</Button>}>{mayAdd ? 'Add PDFs or scans, or let suppliers send them to a mailbox. They are read, checked and sent to the right people by themselves.' : 'New invoices appear here as soon as they arrive.'}</Empty>
        )
      ) : (
        <Ledger
          label="Invoices"
          rows={list.data.rows}
          idOf={(r) => r.id}
          open={{ id: open, onChange: (id) => (id && isSmall() ? router.push(`/invoices/${id}`) : setOpen(id)), content: (r) => <InvoiceWork id={r.id} inside /> }}
          small={(r) => <>{r.number ?? r.fileName}<br />{where(r)}</>}
          total={{ label: `${list.data.total} ${list.data.total === 1 ? 'invoice' : 'invoices'}`, value: Object.entries(list.data.totals).filter(([, t]) => t !== null).map(([c, t]) => showMoney(t, c)).join(' and ') }}
          paging={{ page, size: list.data.size, total: list.data.total, onChange: (p) => { setPage(p); setOpen(null); } }}
          columns={[
            { key: 'supplier', label: 'Supplier', cell: (r) => r.supplierName ?? 'Not read yet' },
            { key: 'number', label: 'Invoice', cell: (r) => r.number ?? r.fileName ?? '', leave: 2, whole: true },
            { key: 'company', label: 'Company', cell: (r) => r.companyName, leave: 3 },
            { key: 'date', label: sort === 'due' ? 'Due' : 'Arrived', cell: (r) => (sort === 'due' ? (r.dueDate ? sayDay(r.dueDate) : 'No date') : sayTime(r.receivedAt, 'day')), leave: 3 },
            { key: 'where', label: 'Where it is', cell: where, leave: 2 },
            { key: 'who', label: 'With', cell: who, leave: 2 },
            { key: 'total', label: 'Total', cell: (r) => (r.total ? showMoney(r.total, r.currency) : ''), end: true },
          ]}
        />
      )}
      {adding && <Upload onClose={() => setAdding(false)} />}
    </Page>
  );
}
