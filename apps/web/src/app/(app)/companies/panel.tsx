'use client';
import { showMoney } from '@apex/shared';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { Facts, Flag } from '@/parts/page';
import { Button, Confirm } from '@/ui';
import s from './companies.module.css';
import { BranchForm, CompanyForm, DepartmentForm } from './forms';
import { type Branch, type Company, type Department, type Org, place, showRate } from './org';

/** What opens below a row: the facts of one company, and its branches and departments. */
export function CompanyPanel({ company: c, org }: { company: Company; org: Org }) {
  const { can } = useSession();
  const may = can('org.edit', c.id);
  const [editing, setEditing] = useState(false);
  const [branch, setBranch] = useState<Branch | 'new'>();
  const [department, setDepartment] = useState<Department | 'new'>();
  const branches = org.branches.filter((b) => b.companyId === c.id);
  const departments = org.departments.filter((d) => d.companyId === c.id);
  const address = [c.street, [place(c), c.zip].filter(Boolean).join(' ')].filter((line): line is string => Boolean(line));
  const needed = c.orderNeededAbove === null ? 'Never' : Number(c.orderNeededAbove) === 0 ? 'On every invoice' : `Above ${showMoney(c.orderNeededAbove, c.currency)}`;
  return (
    <div className={s.panel}>
      <Facts
        items={[
          ['Legal name', c.legalName],
          ['Address', address.length > 0 && address.map((line) => <div key={line}>{line}</div>)],
          ['Currency', c.currency],
          ['Sales tax rate', c.taxRate === null ? <Flag tone="sun">Not set, so tax is not checked</Flag> : showRate(c.taxRate)],
          ['Allowed price difference', showRate(c.priceTolerance)],
          ['Order number needed', needed],
        ]}
      />
      {may && (
        <div className="row">
          <Button look="main" onClick={() => setEditing(true)}>Edit</Button>
          <OnOff path={`companies/${c.id}`} row={c} look="danger">
            It leaves the lists where people choose a company. Its invoices, branches and departments stay as they are, and you can switch it on again later.
          </OnOff>
        </div>
      )}
      <div className={s.parts}>
        <Part title="Branches" add={may && { label: 'Add a branch', press: () => setBranch('new') }} nothing={may ? 'None. Add them when goods arrive in more than one place.' : 'None.'}>
          {branches.map((b) => (
            <Entry key={b.id} row={b} note={[place(b), b.taxRate !== null && `${showRate(b.taxRate)} sales tax`]} edit={may && (() => setBranch(b))}>
              <OnOff path={`branches/${b.id}`} row={b}>Nobody can choose it for new invoices any more. Old invoices keep it, and you can switch it on again later.</OnOff>
            </Entry>
          ))}
        </Part>
        <Part title="Departments" add={may && { label: 'Add a department', press: () => setDepartment('new') }} nothing={may ? 'None. Add them to see who spends what.' : 'None.'}>
          {departments.map((d) => (
            <Entry key={d.id} row={d} note={[d.code, branches.find((b) => b.id === d.branchId)?.name, d.managerName && `managed by ${d.managerName}`]} edit={may && (() => setDepartment(d))}>
              <OnOff path={`departments/${d.id}`} row={d}>Nobody can choose it for new invoices any more. Old invoices keep it, and you can switch it on again later.</OnOff>
            </Entry>
          ))}
        </Part>
      </div>
      {editing && <CompanyForm company={c} onClose={() => setEditing(false)} />}
      {branch && <BranchForm company={c} branch={branch === 'new' ? undefined : branch} onClose={() => setBranch(undefined)} />}
      {department && <DepartmentForm company={c} branches={branches} department={department === 'new' ? undefined : department} onClose={() => setDepartment(undefined)} />}
    </div>
  );
}

function Part({ title, add, nothing, children }: { title: string; add: false | { label: string; press: () => void }; nothing: string; children: ReactNode[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <div className={s.partHead}>
        <h2 id={id}>{title}</h2>
        {add && <Button icon={<Plus size={18} />} onClick={add.press}>{add.label}</Button>}
      </div>
      {children.length ? <ul className={s.entries}>{children}</ul> : <p className={s.nothing}>{nothing}</p>}
    </section>
  );
}

function Entry({ row, note, edit, children }: { row: { name: string; active: boolean }; note: (string | false | null | undefined)[]; edit: false | (() => void); children: ReactNode }) {
  const words = note.filter(Boolean).join(', ');
  return (
    <li className={s.entry}>
      <div>
        <b>{row.name}</b>
        {words && <span>{words}</span>}
        {!row.active && <Flag tone="off">Switched off</Flag>}
      </div>
      {edit && (
        <div className="row">
          <Button look="quiet" aria-label={`Edit ${row.name}`} onClick={edit}>Edit</Button>
          {children}
        </div>
      )}
    </li>
  );
}

/** Nothing is ever deleted here, because old invoices point to it. */
function OnOff({ path, row, look = 'quiet', children }: { path: string; row: { name: string; active: boolean }; look?: 'quiet' | 'danger'; children: ReactNode }) {
  const router = useRouter();
  const { save, busy } = useSave(() => api.put(path, { ...row, active: !row.active }), {
    done: `${row.name} is switched ${row.active ? 'off' : 'on'}`,
    refresh: ['org'],
    then: () => router.refresh(),
  });
  if (!row.active)
    return (
      <Button look={look === 'danger' ? 'plain' : look} busy={busy} aria-label={`Switch on ${row.name}`} onClick={() => void save()}>
        Switch on
      </Button>
    );
  return (
    <Confirm trigger={<Button look={look} busy={busy} aria-label={`Switch off ${row.name}`}>Switch off</Button>} title={`Switch off ${row.name}?`} danger confirm="Switch off" onConfirm={() => void save()}>
      <p>{children}</p>
    </Confirm>
  );
}
