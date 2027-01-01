'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { FormDialog } from '@/parts/form';
import { useChoices } from '@/parts/invoice/dialogs';
import list from '@/parts/list.module.css';
import { Empty, Failed, Flag, Loading, Section } from '@/parts/page';
import { Button, More, PasswordField, SearchSelect, Select, TextField } from '@/ui';
import s from './connections.module.css';
import type { Connection, ErpCompany } from './types';

const useErp = () => useQuery({ queryKey: ['connections'], queryFn: () => api.get<{ connections: Connection[]; companies: ErpCompany[] }>('connections'), refetchInterval: 30_000 });

export function Erp() {
  const { can } = useSession();
  const sayTime = useTime();
  const erp = useErp();
  const [form, setForm] = useState<Connection | 'new' | null>(null);
  const [company, setCompany] = useState<ErpCompany | null>(null);
  const test = useSave((id: string) => api.post<{ companies: { id: string; name: string }[] }>(`connections/${id}/test`), { done: (r) => `It works. ${r.companies.length} ${r.companies.length === 1 ? 'company' : 'companies'} found`, refresh: ['connections'] });
  const sync = useSave((id: string) => api.post(`companies/${id}/erp/sync`), { done: 'Fetching now. It takes a minute or two', refresh: ['connections'] });
  if (erp.isError) return <Failed error={erp.error} again={() => void erp.refetch()} />;
  if (!erp.data) return <Loading what="connections" />;
  const may = can('erp.edit', null);
  const { connections, companies } = erp.data;
  const add = may && <Button look={connections.length ? 'plain' : 'main'} icon={<Plus size={18} />} onClick={() => setForm('new')}>Connect an ERP</Button>;
  return (
    <>
      <Section title="Business Central" aside={connections.length > 0 && add}>
        {connections.length === 0 ? <Empty title="No ERP is connected" action={add}>Once it is, suppliers, accounts and orders arrive by themselves every 15 minutes, and approved invoices are posted there.{!may && ' An administrator of all companies can connect it.'}</Empty> : (
          <ul className={`${list.entries} ${s.cards}`}>
            {connections.map((c) => (
              <li key={c.id}>
                <div>
                  <b>{c.name}</b>
                  <span>{c.kind === 'api' ? 'Another system fetches the approved invoices' : `Business Central, ${c.settings.environment}`}</span>
                  {c.problem && <span className={s.problem}>{c.problem}</span>}
                </div>
                {c.kind === 'business_central' && <Flag tone={c.state === 'working' ? 'done' : c.state === 'broken' ? 'coral' : 'sun'}>{{ working: 'Works', broken: 'Does not work', new: 'Not tested yet' }[c.state]}</Flag>}
                {may && <div className="row">{c.kind === 'business_central' && <Button busy={test.busy} aria-label={`Test ${c.name}`} onClick={() => void test.save(c.id)}>Test</Button>}<Button look="quiet" aria-label={`Change ${c.name}`} onClick={() => setForm(c)}>Change</Button></div>}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {connections.length > 0 && (
        <Section title="Your companies">
          <ul className={`${list.entries} ${s.cards}`}>
            {companies.map((c) => {
              const to = connections.find((x) => x.id === c.connectionId);
              const ready = to && (to.kind === 'api' || c.erpCompanyId);
              return (
                <li key={c.id}>
                  <div>
                    <b>{c.name}</b>
                    <span>{!to ? 'Not connected. Approved invoices wait here.' : [to.name, c.taxAccountName && `sales tax on ${c.taxAccountName}`, c.freightAccountName && `freight on ${c.freightAccountName}`, c.costDimension && `cost centers from ${c.costDimension}`].filter(Boolean).join(', ')}</span>
                    {c.problem && <span className={s.problem}>{c.problem}</span>}
                    {ready && to.kind === 'business_central' && (!c.taxAccountId || !c.freightAccountId) && <span className={s.problem}>Choose the accounts for {[!c.taxAccountId && 'sales tax', !c.freightAccountId && 'freight'].filter(Boolean).join(' and ')}, or invoices that have them cannot be posted.</span>}
                  </div>
                  <Flag tone={!to ? 'off' : c.problem ? 'coral' : ready ? 'done' : 'sun'}>{!to ? 'Not connected' : c.problem ? 'Does not work' : !ready ? 'Not finished' : to.kind === 'api' ? 'Connected' : c.syncedAt ? `Fetched ${sayTime(c.syncedAt)}` : 'Fetching'}</Flag>
                  <div className="row">
                    {ready && to.kind === 'business_central' && <Button busy={sync.busy} aria-label={`Fetch now: ${c.name}`} onClick={() => void sync.save(c.id)}>Fetch now</Button>}
                    {can('erp.edit', c.id) && <Button look="quiet" aria-label={`${to ? 'Change' : 'Connect'} ${c.name}`} onClick={() => setCompany(c)}>{to ? 'Change' : 'Connect'}</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {form && <ConnectionForm connection={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {company && <CompanyForm company={company} connections={connections} onClose={() => setCompany(null)} />}
    </>
  );
}

function ConnectionForm({ connection: c, onClose }: { connection?: Connection; onClose: () => void }) {
  const [kind, setKind] = useState<Connection['kind']>(c?.kind ?? 'business_central');
  const [name, setName] = useState(c?.name ?? 'Business Central');
  const [tenantId, setTenantId] = useState(c?.settings.tenantId ?? '');
  const [environment, setEnvironment] = useState(c?.settings.environment ?? 'Production');
  const [clientId, setClientId] = useState(c?.settings.clientId ?? '');
  const [secret, setSecret] = useState('');
  const { save, busy, fields } = useSave(
    () => {
      const body = kind === 'api' ? { kind, name } : { kind, name, tenantId, environment, clientId, clientSecret: secret || undefined, apiUrl: c?.settings.apiUrl, loginUrl: c?.settings.loginUrl };
      return c ? api.put(`connections/${c.id}`, body) : api.post('connections', body);
    },
    { done: c ? `${name} saved. Test it now` : `${name} added. Test it now`, then: onClose, refresh: ['connections'] },
  );
  return (
    <FormDialog title={c ? `Change ${c.name}` : 'Connect an ERP'} main={c ? 'Save' : 'Add connection'} busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      {!c && <Select label="Which ERP" value={kind} onChange={(k) => { setKind(k as 'api'); setName(k === 'api' ? 'Our ERP' : 'Business Central'); }} options={[{ value: 'business_central', label: 'Microsoft Dynamics 365 Business Central' }, { value: 'api', label: 'Another one, through the public API' }]} />}
      <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" />
      {kind === 'api' ? <p>Approved invoices wait until your system fetches them and says that they were posted. Make a key for it under Other systems.</p> : (
        <>
          <p>An administrator of Microsoft Entra registers an app for Apex AP once, and gives it access in Business Central. The steps are in the installation guide.</p>
          <TextField label="Directory (tenant) ID" value={tenantId} onChange={setTenantId} error={fields.tenantId} autoComplete="off" />
          <TextField label="Application (client) ID" value={clientId} onChange={setClientId} error={fields.clientId} autoComplete="off" />
          <PasswordField label="Client secret" value={secret} onChange={setSecret} error={fields.clientSecret} autoComplete="off" hint={c ? 'On file. Leave this empty to keep it.' : 'Kept encrypted, and never shown again.'} />
          <TextField label="Environment" value={environment} onChange={setEnvironment} error={fields.environment} autoComplete="off" hint="Usually Production. Try it out in a sandbox first." />
        </>
      )}
    </FormDialog>
  );
}

function CompanyForm({ company: c, connections, onClose }: { company: ErpCompany; connections: Connection[]; onClose: () => void }) {
  const NONE = 'none';
  const [connectionId, setConnectionId] = useState(c.connectionId ?? connections[0]?.id ?? NONE);
  const [erpCompanyId, setErpCompanyId] = useState(c.erpCompanyId);
  const [dimension, setDimension] = useState(c.costDimension ?? NONE);
  const [taxAccountId, setTaxAccountId] = useState(c.taxAccountId);
  const [freightAccountId, setFreightAccountId] = useState(c.freightAccountId);
  const [exemptGroup, setExemptGroup] = useState(c.exemptGroup ?? '');
  const to = connections.find((x) => x.id === connectionId);
  const bc = to?.kind === 'business_central';
  const there = useQuery({ queryKey: ['connections', connectionId, 'companies'], queryFn: () => api.post<{ companies: { id: string; name: string }[] }>(`connections/${connectionId}/test`), enabled: bc, retry: false, staleTime: 60_000 });
  const linked = c.connectionId === connectionId && Boolean(c.erpCompanyId) && c.erpCompanyId === erpCompanyId;
  const dimensions = useQuery({ queryKey: ['connections', c.id, 'dimensions'], queryFn: () => api.get<{ id: string; code: string; name: string }[]>(`companies/${c.id}/erp/dimensions`), enabled: bc && linked, retry: false });
  const choices = useChoices(c.id);
  const accounts = (choices.data?.accounts ?? []).map((a) => ({ value: a.id, label: `${a.number} ${a.name}` }));
  const { save, busy, fields } = useSave(() => api.put(`companies/${c.id}/erp`, { connectionId: to ? connectionId : null, erpCompanyId: bc ? erpCompanyId : null, costDimension: dimension === NONE ? null : dimension, taxAccountId, freightAccountId, exemptGroup: exemptGroup || null }), { done: bc ? 'Saved. Suppliers, accounts and orders are on their way' : 'Saved', then: onClose, refresh: ['connections', 'choices'] });
  return (
    <FormDialog title={`Where ${c.name} posts its invoices`} main="Save" busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <Select label="Connection" value={connectionId} onChange={(v) => { setConnectionId(v); setErpCompanyId(null); }} options={[...connections.map((x) => ({ value: x.id, label: x.name })), { value: NONE, label: 'None' }]} error={fields.connectionId} />
      {bc && (
        <>
          <SearchSelect label="Company in Business Central" value={erpCompanyId} onChange={setErpCompanyId} options={there.data?.companies.map((x) => ({ value: x.id, label: x.name })) ?? []} nothing={there.isPending ? 'Asking Business Central' : 'No company with this name.'} error={there.isError ? there.error.message : fields.erpCompanyId} />
          {linked ? (
            <>
              <SearchSelect label="Account for sales tax" optional value={taxAccountId} onChange={setTaxAccountId} options={accounts} nothing="No account with this number or name." hint="The tax that suppliers charge is booked here, so that the total is the same as on the invoice." />
              <SearchSelect label="Account for freight" optional value={freightAccountId} onChange={setFreightAccountId} options={accounts} nothing="No account with this number or name." hint="For freight that stands below the lines of an invoice." />
              <Select label="Cost centers come from" value={dimension} onChange={setDimension} options={[{ value: NONE, label: 'Nowhere, we do not use them' }, ...(dimensions.data ?? (c.costDimension ? [{ id: '', code: c.costDimension, name: c.costDimension }] : [])).map((d) => ({ value: d.code, label: d.name || d.code }))]} hint="A dimension in Business Central, usually Department." />
              <More label="Rarely needed" open={Boolean(c.exemptGroup)} wrong={Boolean(fields.exemptGroup)}>
<TextField label="Tax group without tax" optional value={exemptGroup} onChange={setExemptGroup} error={fields.exemptGroup} autoComplete="off" hint="Only needed when Business Central adds sales tax to purchases by itself. Enter the code of a group that it does not tax." />
      </More>
            </>
          ) : <p>Save this first. Once the accounts have arrived, come back and choose the ones for sales tax and freight.</p>}
        </>
      )}
    </FormDialog>
  );
}
