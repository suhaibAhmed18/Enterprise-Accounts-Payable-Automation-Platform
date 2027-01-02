'use client';
import { type Grant, type Page as Rows, ROLES, showMoney } from '@apex/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api, query } from '@/lib/api';
import { useSession } from '@/lib/session';
import { Filters } from '@/parts/filters';
import { Ledger } from '@/parts/ledger';
import { Empty, Failed, Flag, Loading, Page } from '@/parts/page';
import { Button, SearchField, Segments } from '@/ui';
import { PersonForm } from './form';
import { PersonPanel } from './panel';

export interface Person {
  id: string;
  name: string;
  email: string;
  title: string | null;
  approvalLimit: string | null;
  managerId: string | null;
  managerName: string | null;
  conflictReason: string | null;
  active: boolean;
  removedAt: string | null;
  lastSeenAt: string | null;
  codesOn: boolean;
  invited: boolean;
  grants: Grant[];
  absence: { from: string; to: string; standInId: string | null; standInName: string | null } | null;
}

export default function People() {
  const { me } = useSession();
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('true');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const list = useQuery({ queryKey: ['people', search, active, page], queryFn: () => api.get<Rows<Person>>(`people${query({ search, active, page })}`), placeholderData: keepPreviousData });
  const nameOf = (companyId: string | null) => (companyId === null ? 'all companies' : (me.companies.find((c) => c.id === companyId)?.name ?? 'another company'));
  const rolesOf = (p: Person) => p.grants.map((g) => `${ROLES[g.role].name}, ${nameOf(g.companyId)}`);

  return (
    <Page
      title="People"
      intro="Who works with Apex AP, in which company, and what they may do."
      actions={
        <Button look="main" icon={<Plus size={20} />} onClick={() => setAdding(true)}>
          Add a person
        </Button>
      }
    >
      <Filters set={active === 'true' ? 0 : 1} find={<SearchField label="Find a person" value={search} onChange={(v) => { setSearch(v); setPage(1); }} placeholder="Name or email address" />}>
        <Segments label="Show" value={active} onChange={(v) => { setActive(v); setPage(1); }} options={[{ value: 'true', label: 'Working here' }, { value: 'false', label: 'Switched off' }]} />
      </Filters>
      {list.isError ? (
        <Failed error={list.error} again={() => void list.refetch()} />
      ) : !list.data ? (
        <Loading what="people" rows={9} />
      ) : list.data.rows.length === 0 ? (
        <Empty scene="search" title={search ? 'Nobody with this name' : 'Nobody here'}>{search ? 'Check the spelling, or look among the people who are switched off.' : 'People who leave are switched off and not deleted, because old approvals point to them. Later, their details can be removed.'}</Empty>
      ) : (
        <Ledger
          label="People"
          rows={list.data.rows}
          idOf={(p) => p.id}
          open={{ id: open, onChange: setOpen, content: (p) => <PersonPanel person={p} roles={rolesOf(p)} /> }}
          small={(p) => <>{rolesOf(p)[0]}{p.active && (p.invited || p.absence) && <><br /><Flag tone="sky">{p.invited ? 'Invited' : 'Away'}</Flag></>}</>}
          paging={{ page, size: list.data.size, total: list.data.total, onChange: setPage }}
          columns={[
            { key: 'name', label: 'Name', cell: (p) => p.name },
            { key: 'email', label: 'Email address', cell: (p) => (p.removedAt ? 'Removed' : p.email), leave: 3 },
            { key: 'roles', label: 'Roles', cell: (p) => (p.grants.length > 1 ? `${rolesOf(p)[0]} and ${p.grants.length - 1} more` : rolesOf(p)[0]), leave: 2 },
            { key: 'limit', label: 'May approve up to', cell: (p) => (p.approvalLimit ? showMoney(p.approvalLimit) : 'No own limit'), end: true, leave: 3 },
            { key: 'state', label: 'State', cell: (p) => (!p.active ? <Flag tone="off">Switched off</Flag> : p.invited ? <Flag tone="sky">Invited</Flag> : p.absence ? <Flag tone="sky">Away</Flag> : <Flag tone="done">Active</Flag>), leave: 2 },
          ]}
        />
      )}
      {adding && <PersonForm onClose={() => setAdding(false)} />}
    </Page>
  );
}
