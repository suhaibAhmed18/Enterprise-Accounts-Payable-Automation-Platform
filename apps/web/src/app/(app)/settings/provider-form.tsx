'use client';
import { ROLE_KEYS, ROLES } from '@apex/shared';
import { type FormEvent, useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { Button, Checkbox, PasswordField, Radios, Select, TextArea, TextField } from '@/ui';
import { ProviderHelp } from './provider-help';
import type { Addresses, Provider, Service } from './providers';
import s from './providers.module.css';

const ALL = 'all';
const KINDS: { value: Service; label: string; note: string }[] = [
  { value: 'entra', label: 'Microsoft Entra ID', note: 'Microsoft 365 and Azure Active Directory.' },
  { value: 'openid', label: 'Another provider with OpenID Connect', note: 'Okta, Google Workspace, Auth0, Keycloak and others.' },
  { value: 'saml', label: 'SAML 2.0', note: 'For providers that do not know OpenID Connect.' },
];
/** Administrators are made by administrators, never by signing in. */
const NEW_ROLES = ROLE_KEYS.filter((r) => r !== 'admin').map((r) => ({ value: r, label: ROLES[r].name, note: ROLES[r].help }));

export function ProviderForm({ provider: p, at, onClose }: { provider?: Provider; at: Addresses; onClose: (saved?: { testAgain: boolean }) => void }) {
  const { me } = useSession();
  const old = p?.settings ?? {};
  const [service, setService] = useState<Service>(p ? (p.kind === 'saml' ? 'saml' : p.settings.service === 'entra' ? 'entra' : 'openid') : 'entra');
  const [name, setName] = useState(p?.name ?? '');
  const [domains, setDomains] = useState(p?.domains.join(', ') ?? me.email.split('@')[1] ?? '');
  const [values, setValues] = useState({
    tenantId: old.tenantId ?? '', clientId: old.clientId ?? '', clientSecret: '', loginUrl: old.loginUrl ?? '', issuer: old.issuer ?? '',
    entityId: old.entityId ?? '', signInUrl: old.signInUrl ?? '', certificates: old.certificates?.join('\n') ?? '', emailFrom: old.emailFrom ?? '',
  });
  const [addPeople, setAddPeople] = useState(p?.addPeople ?? false);
  const [addRole, setAddRole] = useState<string | null>(p?.addRole ?? null);
  const [addCompanyId, setAddCompanyId] = useState(p ? (p.addCompanyId ?? ALL) : (me.companies[0]?.id ?? ALL));

  const { save, busy, fields } = useSave(
    () => {
      const { tenantId, clientId, clientSecret, loginUrl, issuer, entityId, signInUrl, certificates, emailFrom } = values;
      const body = {
        service, name, domains: domains.split(/[\s,;]+/).filter(Boolean), addPeople, addRole: addPeople ? addRole : null, addCompanyId: addPeople && addCompanyId !== ALL ? addCompanyId : null, version: p?.version,
        ...(service === 'saml' ? { entityId, signInUrl, certificates, emailFrom } : { clientId, clientSecret: clientSecret || undefined, ...(service === 'entra' ? { tenantId, loginUrl } : { issuer }) }),
      };
      return p ? api.put<{ testAgain: boolean }>(`sign-in-providers/${p.id}`, body) : api.post<{ testAgain: boolean }>('sign-in-providers', body);
    },
    { done: `${name} saved`, refresh: ['sign-in-providers'], then: onClose },
  );
  const field = (key: keyof typeof values) => ({ value: values[key], onChange: (v: string) => setValues((now) => ({ ...now, [key]: v })), error: fields[key], autoComplete: 'off' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save();
  };
  const secretHint = p ? 'Leave it empty to keep the one that is stored. It is never shown.' : 'Stored encrypted, and never shown again.';
  return (
    <form noValidate onSubmit={submit} className={s.form} aria-label={p ? `Edit ${p.name}` : 'Add a provider'}>
      <h3>{p ? `Edit ${p.name}` : 'Add a provider'}</h3>
      {!p && <Radios label="Where do people sign in at your company?" value={service} onChange={(v) => setService(v as Service)} options={KINDS} />}
      <div className={s.columns}>
        <section aria-labelledby="there" className={s.help}>
          <h4 id="there">At the provider</h4>
          <ProviderHelp service={service} at={at} />
        </section>
        <section aria-labelledby="here" className="stack">
          <h4 id="here">Here</h4>
          <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" placeholder="Northfield account" hint={`The button on the sign-in page says: Sign in with ${name || 'Northfield account'}`} />
          {service === 'entra' && (
            <>
              <TextField label="Directory (tenant) ID" {...field('tenantId')} />
              <TextField label="Application (client) ID" {...field('clientId')} />
              <PasswordField label="Client secret" {...field('clientSecret')} autoComplete="new-password" hint={secretHint} />
            </>
          )}
          {service === 'openid' && (
            <>
              <TextField label="Issuer address" {...field('issuer')} placeholder="https://company.okta.com" inputMode="url" />
              <TextField label="Client ID" {...field('clientId')} />
              <PasswordField label="Client secret" {...field('clientSecret')} autoComplete="new-password" hint={secretHint} />
            </>
          )}
          {service === 'saml' && (
            <>
              <TextField label="Entity ID of the provider" {...field('entityId')} hint="Microsoft calls it Microsoft Entra Identifier." />
              <TextField label="Sign-in address" {...field('signInUrl')} inputMode="url" hint="Microsoft calls it Login URL." />
              <TextArea label="Signing certificates" {...field('certificates')} hint="One or several, each from BEGIN CERTIFICATE to END CERTIFICATE." />
              <TextField label="Attribute with the email address" optional {...field('emailFrom')} hint="Only needed when the test does not find the address by itself." />
            </>
          )}
          <TextField label="Email domains" value={domains} onChange={setDomains} error={Object.entries(fields).find(([k]) => k.startsWith('domains'))?.[1]} autoComplete="off" hint="Separate several with commas. Only people with an address in one of them can come in, and only if the provider vouches for the address." />
          {service === 'entra' && <TextField label="Sign-in address of Microsoft" optional {...field('loginUrl')} inputMode="url" placeholder="https://login.microsoftonline.com" hint="Only for government and national clouds, such as https://login.microsoftonline.us." />}
          <Checkbox label="Add new people by themselves" note="Somebody who is not in Apex AP yet is added at their first sign-in. Without it, you add people first, and they are found by their email address." checked={addPeople} onChange={setAddPeople} />
          {addPeople && (
            <div className={s.pair}>
              <Select label="Their role" value={addRole} onChange={setAddRole} error={fields.addRole} options={NEW_ROLES} placeholder="Choose a role" />
              <Select label="In" value={addCompanyId} onChange={setAddCompanyId} error={fields.addCompanyId} options={[{ value: ALL, label: 'All companies' }, ...me.companies.map((c) => ({ value: c.id, label: c.name }))]} />
            </div>
          )}
        </section>
      </div>
      <div className="row">
        <Button look="main" type="submit" busy={busy}>{p ? 'Save' : 'Add provider'}</Button>
        <Button onClick={() => onClose()}>Cancel</Button>
      </div>
    </form>
  );
}
