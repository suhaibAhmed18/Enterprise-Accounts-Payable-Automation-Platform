'use client';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api, query } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { FormDialog } from '@/parts/form';
import { useChoices } from '@/parts/invoice/dialogs';
import list from '@/parts/list.module.css';
import { Checkbox, More, NumberField, SearchSelect, TextArea, TextField } from '@/ui';
import { STATES } from '../companies/states';
import type { Supplier } from './types';

const same = (s: Supplier) => ({ name: s.name, email: s.email, phone: s.phone, street: s.street, city: s.city, state: s.state, zip: s.zip, termsDays: s.termsDays, ordersNotNeeded: s.ordersNotNeeded, blockedReason: s.blockedReason, version: s.version });
const refresh = ['suppliers', 'supplier', 'invoice', 'invoices', 'stuck'];

export function SupplierForm({ supplier: s, onClose }: { supplier?: Supplier; onClose: () => void }) {
  const { can } = useSession();
  const [name, setName] = useState(s?.name ?? '');
  const [email, setEmail] = useState(s?.email ?? '');
  const [phone, setPhone] = useState(s?.phone ?? '');
  const [street, setStreet] = useState(s?.street ?? '');
  const [city, setCity] = useState(s?.city ?? '');
  const [state, setState] = useState(s?.state ?? null);
  const [zip, setZip] = useState(s?.zip ?? '');
  const [taxId, setTaxId] = useState('');
  const [terms, setTerms] = useState<number | null>(s?.termsDays ?? 30);
  const [noOrder, setNoOrder] = useState(s?.ordersNotNeeded ?? false);
  const [asked, setAsked] = useState('');
  useEffect(() => { const t = setTimeout(() => setAsked(name.trim()), 350); return () => clearTimeout(t); }, [name]);
  const similar = useQuery({ queryKey: ['suppliers', 'similar', asked], queryFn: () => api.get<{ id: string; name: string; city?: string | null }[]>(`suppliers/similar${query({ name: asked })}`), enabled: !s && asked.length > 2 });
  const { save, busy, fields } = useSave(
    () => {
      const body = { ...(s ? same(s) : {}), name, email: email.trim() || null, phone, street, city, state, zip: zip.trim() || null, ...(taxId.trim() ? { taxId } : {}), termsDays: terms, ordersNotNeeded: noOrder };
      return s ? api.put(`suppliers/${s.id}`, body) : api.post('suppliers', body);
    },
    { done: s ? `${name} saved` : `${name} added`, then: onClose, refresh },
  );
  return (
    <FormDialog title={s ? `Edit ${s.name}` : 'Add a supplier'} main={s ? 'Save' : 'Add supplier'} busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" />
      {Boolean(similar.data?.length) && <p className={`${list.notice} lit`} role="status">Similar names are on file: {similar.data!.slice(0, 3).map((x) => x.name).join(', ')}. Two records for one supplier hide invoices that were sent twice.</p>}
      <TextField label="Email address" optional value={email} onChange={setEmail} error={fields.email} inputMode="email" autoComplete="off" hint="Questions about invoices go here." />
      <TextField label="Phone" optional value={phone} onChange={setPhone} error={fields.phone} inputMode="tel" autoComplete="off" hint="Called before a new bank account counts, so it should come from a contract or an earlier order." />
      <More label="Address, tax ID and terms" open={Boolean(s?.street || s?.city || s?.taxIdLast4)} wrong={['street', 'city', 'state', 'zip', 'taxId', 'termsDays'].some((k) => fields[k])}>
      <TextField label="Street" optional value={street} onChange={setStreet} error={fields.street} autoComplete="off" />
      <div className={list.pair}>
        <TextField label="City" optional value={city} onChange={setCity} error={fields.city} autoComplete="off" />
        <TextField label="ZIP code" optional value={zip} onChange={setZip} error={fields.zip} inputMode="numeric" autoComplete="off" />
      </div>
      <SearchSelect label="State" optional value={state} onChange={setState} error={fields.state} options={STATES} nothing="No state with this name." />
      <TextField label="Tax ID" optional value={taxId} onChange={setTaxId} error={fields.taxId} inputMode="numeric" autoComplete="off" hint={s?.taxIdLast4 ? `On file, ends ${s.taxIdLast4}. Leave this empty to keep it.` : 'Nine digits, like 12-3456789. Kept encrypted.'} />
      <NumberField label="Days to pay" optional value={terms} onChange={setTerms} min={0} max={365} error={fields.termsDays} hint="Used when an invoice does not say when it is due." />
      </More>
      <Checkbox label="Invoices need no order" note="For rent, cleaning, power and other things that nobody orders." checked={noOrder} onChange={setNoOrder} disabled={!can('suppliers.confirm')} />
    </FormDialog>
  );
}

export function BlockForm({ supplier: s, onClose }: { supplier: Supplier; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [missing, setMissing] = useState(false);
  const { save, busy, fields } = useSave(() => api.put(`suppliers/${s.id}`, { ...same(s), blockedReason: reason }), { done: `${s.name} is blocked`, then: onClose, refresh });
  return (
    <FormDialog title={`Block ${s.name}?`} main="Block supplier" danger busy={busy} onSend={() => (reason.trim() ? void save() : setMissing(true))} onClose={onClose}>
      <p>Every open and future invoice of this supplier stops until somebody unblocks it.</p>
      <TextArea label="Reason" value={reason} onChange={(t) => { setReason(t); setMissing(false); }} error={missing ? 'Enter a reason. Your colleagues will ask for it.' : fields.blockedReason} />
    </FormDialog>
  );
}
export const unblock = (s: Supplier) => api.put(`suppliers/${s.id}`, { ...same(s), blockedReason: null });

export function BankForm({ supplier: s, onClose }: { supplier: Supplier; onClose: () => void }) {
  const [bankName, setBankName] = useState('');
  const [routing, setRouting] = useState('');
  const [account, setAccount] = useState('');
  const { save, busy, fields } = useSave(() => api.post(`suppliers/${s.id}/bank`, { bankName, routing, account }), { done: 'Account entered. Now somebody calls the supplier', then: onClose, refresh });
  return (
    <FormDialog title={`Enter a new account for ${s.name}`} main="Enter account" busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <p>It does not count yet. One person calls the supplier, and a second person confirms it. {s.bankAccounts.some((b) => b.active) && 'Until then the account on file stays in use.'}</p>
      <TextField label="Bank" optional value={bankName} onChange={setBankName} error={fields.bankName} autoComplete="off" />
      <TextField label="Routing number" value={routing} onChange={setRouting} error={fields.routing} inputMode="numeric" autoComplete="off" />
      <TextField label="Account number" value={account} onChange={setAccount} error={fields.account} autoComplete="off" hint="Kept encrypted. Afterwards only the last four digits are shown." />
    </FormDialog>
  );
}

export function CompanyAccount({ supplier: s, company, onClose }: { supplier: Supplier; company: { id: string; name: string }; onClose: () => void }) {
  const now = s.companies.find((c) => c.companyId === company.id);
  const [accountId, setAccountId] = useState(now?.accountId ?? null);
  const [costCenterId, setCostCenterId] = useState(now?.costCenterId ?? null);
  const choices = useChoices(company.id);
  const { save, busy, fields } = useSave(() => api.put(`suppliers/${s.id}`, { ...same(s), companies: [{ companyId: company.id, accountId, costCenterId }] }), { done: `Saved for ${company.name}`, then: onClose, refresh });
  const loading = choices.isPending ? 'Loading accounts' : undefined;
  return (
    <FormDialog title={`Usual account in ${company.name}`} main="Save" busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <p>New invoices of {s.name} start with these. Anybody who checks an invoice can still change them.</p>
      <SearchSelect label="Account" optional value={accountId} onChange={setAccountId} error={fields.accountId} options={(choices.data?.accounts ?? []).map((a) => ({ value: a.id, label: `${a.number} ${a.name}` }))} nothing={loading ?? 'No account with this number or name.'} />
      <SearchSelect label="Cost center" optional value={costCenterId} onChange={setCostCenterId} options={(choices.data?.costCenters ?? []).map((a) => ({ value: a.id, label: `${a.code} ${a.name}` }))} nothing={loading ?? 'No cost center with this name.'} />
    </FormDialog>
  );
}
