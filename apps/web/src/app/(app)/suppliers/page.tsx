'use client';
import type { Page as Rows } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useAddress } from '@/lib/address';
import { api, query } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Filters } from '@/parts/filters';
import { Ledger } from '@/parts/ledger';
import { Empty, Failed, Flag, Loading, Page } from '@/parts/page';
import { Button, SearchField, Select } from '@/ui';
import { SupplierForm } from './forms';
import { SupplierPanel } from './panel';
import type { SupplierRow } from './types';

export default function Suppliers() {
  const { can } = useSession();
  const [search, setSearch] = useAddress('search', '');
  const [show, setShow] = useAddress('show', 'all');
  const [at, setAt] = useAddress('page', '1');
  const page = Math.max(1, Number(at) || 1);
  const setPage = (n: number) => setAt(String(n));
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const rows = useQuery({ queryKey: ['suppliers', search, show, page], queryFn: () => api.get<Rows<SupplierRow>>(`suppliers${query({ search, page, bankChange: show === 'bank' || null, blocked: show === 'blocked' || null })}`), placeholderData: keepPreviousData });
  const may = can('suppliers.edit');
  const filter = (set: (v: string) => void) => (v: string) => { set(v); setPage(1); setOpen(null); };
  const add = may && <Button look="main" icon={<Plus size={20} />} onClick={() => setAdding(true)}>Add a supplier</Button>;
  const filtered = search || show !== 'all';
  return (
    <Page title="Suppliers" intro="Who sends you invoices, and the accounts that were confirmed for paying them." actions={add}>
      <Filters set={show === 'all' ? 0 : 1} find={<SearchField label="Find a supplier" value={search} onChange={filter(setSearch)} placeholder="Name, email or number in the ERP" />}>
        <Select label="Show" value={show} onChange={filter(setShow)} options={[{ value: 'all', label: 'All suppliers' }, { value: 'bank', label: 'With a new account to check' }, { value: 'blocked', label: 'Blocked' }]} />
      </Filters>
      {rows.isError ? <Failed error={rows.error} again={() => void rows.refetch()} /> : !rows.data ? <Loading what="suppliers" rows={9} /> : rows.data.rows.length === 0 ? (
        filtered ? <Empty scene="search" title={show === 'bank' && !search ? 'No new accounts to check' : 'No supplier fits'}>{show === 'bank' && !search ? 'When an invoice names an account that is not on file, it waits here until two people have checked it.' : 'Check the spelling, or show all suppliers.'}</Empty>
          : <Empty title="No suppliers yet" action={add}>They arrive by themselves from your ERP once a company is connected. You can also add them by hand.</Empty>
      ) : (
        <Ledger
          label="Suppliers"
          rows={rows.data.rows}
          idOf={(r) => r.id}
          open={{ id: open, onChange: setOpen, content: (r) => <SupplierPanel id={r.id} /> }}
          small={(r) => <>{[r.city, r.state].filter(Boolean).join(', ')}{r.bankChange && <><br /><Flag tone="coral">New account to check</Flag></>}{!r.bankChange && r.blockedReason && ', blocked'}</>}
          total={{ label: rows.data.total === 1 ? 'Supplier' : 'Suppliers', value: rows.data.total.toLocaleString('en-US') }}
          paging={{ page, size: rows.data.size, total: rows.data.total, onChange: (p) => { setPage(p); setOpen(null); } }}
          columns={[
            { key: 'name', label: 'Name', cell: (r) => r.name },
            { key: 'city', label: 'City', cell: (r) => [r.city, r.state].filter(Boolean).join(', '), leave: 2 },
            { key: 'email', label: 'Email address', cell: (r) => r.email ?? '', leave: 3 },
            { key: 'bank', label: 'Account on file', cell: (r) => (r.accounts.length ? `ends ${r.accounts.join(', ')}` : 'None'), leave: 2 },
            { key: 'state', label: 'State', cell: (r) => (r.bankChange ? <Flag tone="coral">New account to check</Flag> : r.blockedReason ? <Flag tone="off">Blocked</Flag> : <Flag tone="done">In use</Flag>), leave: 2 },
          ]}
        />
      )}
      {adding && <SupplierForm onClose={() => setAdding(false)} />}
    </Page>
  );
}
