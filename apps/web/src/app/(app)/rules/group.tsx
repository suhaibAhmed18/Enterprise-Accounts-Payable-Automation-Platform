'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { FormDialog } from '@/parts/form';
import { MultiSelect, TextField } from '@/ui';
import type { Choices, Group } from './words';

export function GroupForm({ group: g, choices, onClose }: { group?: Group; choices: Choices; onClose: () => void }) {
  const [name, setName] = useState(g?.name ?? '');
  const [members, setMembers] = useState(g?.members.filter((m) => m.active).map((m) => m.id) ?? []);
  const { save, busy, fields } = useSave(() => (g ? api.put(`approver-groups/${g.id}`, { name, members }) : api.post('approver-groups', { name, members })), { done: g ? `${name} saved` : `${name} added`, then: onClose, refresh: ['rules'] });
  return (
    <FormDialog title={g ? `Change ${g.name}` : 'Add a group'} main={g ? 'Save' : 'Add group'} busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" />
      <MultiSelect label="Who belongs to it" value={members} onChange={setMembers} error={fields.members} options={choices.people.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name, note: p.title ?? undefined }))} nothing="Nobody with this name may approve." hint={g ? 'This counts at once, also in the rules that use this group.' : undefined} />
    </FormDialog>
  );
}
