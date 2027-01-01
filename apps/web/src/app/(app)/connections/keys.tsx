'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { FormDialog } from '@/parts/form';
import list from '@/parts/list.module.css';
import { Empty, Failed, Flag, Loading, Section } from '@/parts/page';
import { Button, Checkbox, Confirm, DateField, Dialog, MultiSelect, TextField, useMessages } from '@/ui';
import s from './connections.module.css';
import type { ApiKey } from './types';

export function Keys() {
  const { me, can } = useSession();
  const sayTime = useTime();
  const keys = useQuery({ queryKey: ['api-keys'], queryFn: () => api.get<{ keys: ApiKey[]; scopes: Record<string, string> }>('api-keys') });
  const [adding, setAdding] = useState(false);
  const [made, setMade] = useState<string | null>(null);
  const revoke = useSave((id: string) => api.delete(`api-keys/${id}`), { done: 'Key withdrawn. It stopped working at once', refresh: ['api-keys'] });
  if (keys.isError) return <Failed error={keys.error} again={() => void keys.refetch()} />;
  if (!keys.data) return <Loading what="keys" />;
  const may = can('erp.edit', null);
  const add = may && <Button look={keys.data.keys.length ? 'plain' : 'main'} icon={<Plus size={18} />} onClick={() => setAdding(true)}>Make a key</Button>;
  const over = (k: ApiKey) => (k.revokedAt ? 'Withdrawn' : k.expiresAt && k.expiresAt < new Date().toISOString() ? 'Expired' : null);
  return (
    <>
      <Section title="Keys for other systems" aside={keys.data.keys.length > 0 && add}>
        <p className={s.lead}>Other systems can send invoices, suppliers and orders, and fetch what was approved. What they can do is described at <a href="/api/v1/openapi.json">/api/v1/openapi.json</a>.</p>
        {keys.data.keys.length === 0 ? <Empty title="No keys yet" action={add}>Each system gets a key of its own, with only the rights it needs. The audit trail shows what was done with it.</Empty> : (
          <ul className={`${list.entries} ${s.cards}`}>
            {keys.data.keys.map((k) => (
              <li key={k.id}>
                <div>
                  <b>{k.name}</b>
                  <span>{k.prefix}…, {k.companyIds ? k.companyIds.map((id) => me.companies.find((c) => c.id === id)?.name ?? 'a company').join(', ') : 'all companies'}</span>
                  <span>{k.scopes.map((x) => keys.data.scopes[x]).join('. ')}.</span>
                </div>
                <Flag tone={over(k) ? 'off' : 'done'}>{over(k) ?? (k.lastUsedAt ? `Used ${sayTime(k.lastUsedAt)}` : 'Never used')}</Flag>
                {may && !over(k) && <Confirm danger trigger={<Button look="quiet" busy={revoke.busy} aria-label={`Withdraw the key for ${k.name}`}>Withdraw</Button>} title={`Withdraw the key for ${k.name}?`} confirm="Withdraw key" onConfirm={() => void revoke.save(k.id)}><p>The other system is locked out at once. This cannot be undone, but you can make a new key.</p></Confirm>}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {adding && <KeyForm scopes={keys.data.scopes} onClose={() => setAdding(false)} onMade={(key) => { setAdding(false); setMade(key); }} />}
      {made && <NewKey value={made} onClose={() => setMade(null)} />}
    </>
  );
}

function KeyForm({ scopes, onClose, onMade }: { scopes: Record<string, string>; onClose: () => void; onMade: (key: string) => void }) {
  const { me } = useSession();
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [all, setAll] = useState(true);
  const [companyIds, setCompanyIds] = useState<string[]>([]);
  const [lastDay, setLastDay] = useState<string | null>(null);
  const { save, busy, fields } = useSave(() => api.post<{ key: string }>('api-keys', { name, scopes: chosen, companyIds: all ? null : companyIds, lastDay }), { then: (r) => onMade(r.key), refresh: ['api-keys'] });
  return (
    <FormDialog title="Make a key" main="Make key" busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <TextField label="For which system" value={name} onChange={setName} error={fields.name} autoComplete="off" />
      <fieldset className={s.scopes}>
        <legend>What it may do</legend>
        {Object.entries(scopes).map(([k, label]) => <Checkbox key={k} label={label} checked={chosen.includes(k)} invalid={Boolean(fields.scopes)} onChange={(on) => setChosen(on ? [...chosen, k] : chosen.filter((x) => x !== k))} />)}
        {fields.scopes && <p className={s.problem} role="alert">{fields.scopes}</p>}
      </fieldset>
      <Checkbox label="For all companies" note="Also those that are added later." checked={all} onChange={setAll} />
      {!all && <MultiSelect label="Companies" value={companyIds} onChange={setCompanyIds} options={me.companies.map((c) => ({ value: c.id, label: c.name }))} error={fields.companyIds} />}
      <DateField label="Last day" optional value={lastDay} onChange={setLastDay} error={fields.lastDay} hint="Empty means that it works until you withdraw it." />
    </FormDialog>
  );
}

function NewKey({ value, onClose }: { value: string; onClose: () => void }) {
  const messages = useMessages();
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()} title="Copy this key now" actions={<><Button look="main" onClick={() => void navigator.clipboard.writeText(value).then(() => messages.done('Key copied'), () => messages.failed('Your browser did not allow it. Select the key and copy it.'))}>Copy key</Button><Button onClick={onClose}>I have saved it</Button></>}>
      <p>It is shown only this once. Keep it where your other system keeps its secrets, never in an email or a chat.</p>
      <code className={s.key}>{value}</code>
    </Dialog>
  );
}
