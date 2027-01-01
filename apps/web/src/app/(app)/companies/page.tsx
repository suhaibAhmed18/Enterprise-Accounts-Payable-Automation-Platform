'use client';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useSession } from '@/lib/session';
import { Filters } from '@/parts/filters';
import { GettingStarted } from '@/parts/getting-started';
import { Ledger } from '@/parts/ledger';
import { Empty, Failed, Flag, Loading, Page } from '@/parts/page';
import { Button, SearchField, Segments } from '@/ui';
import { CompanyForm } from './forms';
import { place, showRate, useOrg } from './org';
import { CompanyPanel } from './panel';

export default function Companies() {
  const { can } = useSession();
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('true');
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const org = useOrg();
  // A new company belongs to nobody yet, so it takes somebody who looks after all of them.
  const mayAdd = can('org.edit', null);
  const add = (
    <Button look="main" icon={<Plus size={20} />} onClick={() => setAdding(true)}>
      Add a company
    </Button>
  );
  const all = org.data?.companies ?? [];
  const wanted = search.trim().toLowerCase();
  const rows = all.filter((c) => String(c.active) === active && [c.name, c.legalName, c.code, c.city].some((t) => t?.toLowerCase().includes(wanted)));
  const count = (of: { companyId: string; active: boolean }[], id: string) => of.filter((x) => x.companyId === id && x.active).length;

  return (
    <Page title="Companies" intro="The companies of your group, with their branches, departments and the limits for checking invoices." actions={mayAdd && all.length > 0 && add}>
      <GettingStarted />
      {org.isError ? (
        <Failed error={org.error} again={() => void org.refetch()} />
      ) : !org.data ? (
        <Loading what="companies" rows={9} />
      ) : all.length === 0 ? (
        <Empty title="No companies yet" action={mayAdd && add}>
          {mayAdd ? 'Start with the company that gets the most invoices. Everything else, such as people, rules and suppliers, belongs to a company.' : 'An administrator of all companies can add the first one.'}
        </Empty>
      ) : (
        <>
          <Filters set={active === 'true' ? 0 : 1} find={<SearchField label="Find a company" value={search} onChange={setSearch} placeholder="Name, code or city" />}>
            <Segments label="Show" value={active} onChange={setActive} options={[{ value: 'true', label: 'In use' }, { value: 'false', label: 'Switched off' }]} />
      </Filters>
          {rows.length === 0 ? (
            <Empty scene="search" title={wanted ? 'No company fits' : active === 'true' ? 'No company is in use' : 'No company is switched off'}>
              {wanted ? 'Check the spelling, or look among the companies that are switched off.' : 'Companies are switched off, not deleted, because old invoices point to them.'}
            </Empty>
          ) : (
            <Ledger
              label="Companies"
              rows={rows}
              idOf={(c) => c.id}
              open={{ id: open, onChange: setOpen, content: (c) => <CompanyPanel company={c} org={org.data} /> }}
              small={(c) => place(c)}
              columns={[
                { key: 'name', label: 'Name', cell: (c) => c.name },
                { key: 'code', label: 'Code', cell: (c) => c.code },
                { key: 'place', label: 'City', cell: (c) => place(c), leave: 2 },
                { key: 'branches', label: 'Branches', cell: (c) => count(org.data.branches, c.id), end: true, leave: 3 },
                { key: 'departments', label: 'Departments', cell: (c) => count(org.data.departments, c.id), end: true, leave: 3 },
                { key: 'tax', label: 'Sales tax', cell: (c) => (c.taxRate === null ? <Flag tone="sun">Not set</Flag> : showRate(c.taxRate)), end: true, leave: 2 },
              ]}
            />
          )}
        </>
      )}
      {adding && <CompanyForm onClose={() => setAdding(false)} />}
    </Page>
  );
}
