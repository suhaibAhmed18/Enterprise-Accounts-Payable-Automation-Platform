'use client';
import { type Page as Rows, showMoney } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useAddress } from '@/lib/address';
import { api, query } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { useSession } from '@/lib/session';
import { Filters } from '@/parts/filters';
import { Ledger } from '@/parts/ledger';
import { Empty, Failed, Flag, Loading, Page } from '@/parts/page';
import { Button, SearchField, Select } from '@/ui';
import { OrderForm } from './form';
import { OrderPanel } from './panel';
import { ORDER_STATES, type OrderRow } from './types';

export default function Orders() {
  const { me, can } = useSession();
  const [search, setSearch] = useAddress('search', '');
  const [state, setState] = useAddress('state', 'open');
  const [companyId, setCompanyId] = useAddress('company', 'all');
  const [at, setAt] = useAddress('page', '1');
  const page = Math.max(1, Number(at) || 1);
  const setPage = (n: number) => setAt(String(n));
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useQuery({ queryKey: ['orders', search, state, companyId, page], queryFn: () => api.get<Rows<OrderRow>>(`orders${query({ search, page, state: state === 'all' ? null : state, companyId: companyId === 'all' ? null : companyId })}`), placeholderData: keepPreviousData });
  const filter = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); setOpen(null); };
  const add = can('orders.edit') && <Button look="main" icon={<Plus size={20} />} onClick={() => setAdding(true)}>Add an order</Button>;
  const filtered = search || state !== 'open' || companyId !== 'all';
  return (
    <Page title="Orders" intro="What was ordered, and how much of it was invoiced so far. Invoices are compared with these prices and quantities." actions={add}>
      <Filters set={(state === 'open' ? 0 : 1) + (companyId === 'all' ? 0 : 1)} find={<SearchField label="Find an order" value={search} onChange={filter(setSearch)} placeholder="Number or supplier" />}>
        <Select label="Show" value={state} onChange={filter(setState)} options={[...Object.entries(ORDER_STATES).map(([value, label]) => ({ value, label })), { value: 'all', label: 'All orders' }]} />
        {me.companies.length > 1 && <Select label="Company" value={companyId} onChange={filter(setCompanyId)} options={[{ value: 'all', label: 'All companies' }, ...me.companies.map((c) => ({ value: c.id, label: c.name }))]} />}
      </Filters>
      {rows.isError ? <Failed error={rows.error} again={() => void rows.refetch()} /> : !rows.data ? <Loading what="orders" rows={9} /> : rows.data.rows.length === 0 ? (
        filtered ? <Empty scene="search" title="No order fits">Check the number, or show all orders.</Empty> : <Empty title="No open orders" action={add}>Orders arrive by themselves from your ERP once a company is connected. Purchasing can also add them by hand.</Empty>
      ) : (
        <Ledger
          label="Orders"
          rows={rows.data.rows}
          idOf={(r) => r.id}
          open={{ id: open, onChange: setOpen, content: (r) => <OrderPanel id={r.id} /> }}
          small={(r) => r.supplierName}
          total={{ label: rows.data.total === 1 ? 'Order' : 'Orders', value: rows.data.total.toLocaleString('en-US') }}
          paging={{ page, size: rows.data.size, total: rows.data.total, onChange: (p) => { setPage(p); setOpen(null); } }}
          columns={[
            { key: 'number', label: 'Order', cell: (r) => r.number },
            { key: 'supplier', label: 'Supplier', cell: (r) => r.supplierName, leave: 2 },
            { key: 'company', label: 'Company', cell: (r) => r.companyName, leave: 3 },
            { key: 'date', label: 'Ordered', cell: (r) => (r.orderDate ? sayDay(r.orderDate) : ''), leave: 3 },
            { key: 'state', label: 'State', cell: (r) => <Flag tone={r.state === 'open' ? 'done' : 'off'}>{ORDER_STATES[r.state]}</Flag>, leave: 2 },
            { key: 'invoiced', label: 'Invoiced', cell: (r) => showMoney(r.invoiced, r.currency), end: true, leave: 2 },
            { key: 'total', label: 'Total', cell: (r) => showMoney(r.total, r.currency), end: true },
          ]}
        />
      )}
      {adding && <OrderForm onClose={() => setAdding(false)} />}
    </Page>
  );
}
