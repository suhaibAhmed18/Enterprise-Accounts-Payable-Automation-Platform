'use client';
import { conflictsIn, type Grant, type Page as Rows, ROLE_KEYS, ROLES, type Role } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { Button, Dialog, IconButton, MoneyField, SearchSelect, Select, TextArea, TextField } from '@/ui';
import type { Person } from './page';
import s from './people.module.css';

const ALL = 'all';

export function PersonForm({ person, onClose }: { person?: Person; onClose: () => void }) {
  const { me, can } = useSession();
  const [name, setName] = useState(person?.name ?? '');
  const [email, setEmail] = useState(person?.email ?? '');
  const [title, setTitle] = useState(person?.title ?? '');
  const [limit, setLimit] = useState<number | null>(person?.approvalLimit ? Number(person.approvalLimit) : null);
  const [managerId, setManagerId] = useState(person?.managerId ?? null);
  const [reason, setReason] = useState(person?.conflictReason ?? '');
  const everywhere = can('people.edit', null);
  const [grants, setGrants] = useState<Grant[]>(person?.grants ?? [{ role: 'clerk', companyId: everywhere ? null : (me.companies[0]?.id ?? null) }]);
  const colleagues = useQuery({ queryKey: ['people', 'choices'], queryFn: () => api.get<Rows<Person>>('people?size=200') });
  const clash = conflictsIn(grants)[0];

  const { save, busy, fields } = useSave(
    () => {
      const body = { name, email, title, grants, approvalLimit: limit === null ? null : limit.toFixed(2), managerId, conflictReason: clash ? reason : null };
      return person ? api.put(`people/${person.id}`, body) : api.post('people', body);
    },
    { done: person ? `${name} saved` : `Invitation sent to ${email}`, then: onClose, refresh: ['people'] },
  );
  const set = (i: number, change: Partial<Grant>) => setGrants(grants.map((g, k) => (k === i ? { ...g, ...change } : g)));
  const companies = [...(everywhere ? [{ value: ALL, label: 'All companies' }] : []), ...me.companies.map((c) => ({ value: c.id, label: c.name }))];
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save();
  };
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={person ? `Edit ${person.name}` : 'Add a person'}
      actions={
        <>
          <Button look="main" type="submit" form="person" busy={busy}>{person ? 'Save' : 'Send invitation'}</Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form id="person" noValidate onSubmit={submit} className="stack">
        <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" />
        <TextField label="Email address" value={email} onChange={setEmail} error={fields.email} inputMode="email" autoComplete="off" hint={person ? undefined : 'The invitation goes there. They choose their own password, and read which details about them are kept.'} />
        <TextField label="Title" optional value={title} onChange={setTitle} error={fields.title} hint="Colleagues see the name, address, title, roles and limit, for example when they choose who decides." />
        <div className={s.grants}>
          {grants.map((g, i) => (
            <div key={`${i} ${grants.length}`} className={s.grant}>
              <Select label="Role" value={g.role} onChange={(v) => set(i, { role: v as Role })} options={ROLE_KEYS.map((r) => ({ value: r, label: ROLES[r].name, note: ROLES[r].help }))} />
              <Select label="In" value={g.companyId ?? ALL} onChange={(v) => set(i, { companyId: v === ALL ? null : v })} options={companies} />
              <IconButton look="quiet" label="Remove this role" icon={<Trash2 size={20} />} disabled={grants.length === 1} onClick={() => setGrants(grants.filter((_, k) => k !== i))} />
            </div>
          ))}
          {fields.grants && <p role="alert">{fields.grants}</p>}
          <div>
            <Button look="quiet" icon={<Plus size={18} />} onClick={() => setGrants([...grants, { role: 'approver', companyId: grants[0]?.companyId ?? null }])}>Add another role</Button>
          </div>
        </div>
        {clash && <TextArea label={`Why does one person need to be both ${ROLES[clash.a].name.toLowerCase()} and ${ROLES[clash.b].name.toLowerCase()}?`} value={reason} onChange={setReason} hint={`${clash.risk} Auditors see your answer.`} error={fields.conflictReason} />}
        <MoneyField label="May approve up to" optional value={limit} onChange={setLimit} error={fields.approvalLimit} hint="Empty means no limit of their own. The approval rules still count." />
        <SearchSelect label="Reports to" optional value={managerId} onChange={setManagerId} error={fields.managerId} options={(colleagues.data?.rows ?? []).filter((c) => c.id !== person?.id).map((c) => ({ value: c.id, label: c.name, note: c.title ?? c.email }))} />
      </form>
    </Dialog>
  );
}
