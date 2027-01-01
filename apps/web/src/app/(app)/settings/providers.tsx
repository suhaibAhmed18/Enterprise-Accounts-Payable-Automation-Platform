'use client';
import { type Role, ROLES } from '@apex/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, CircleAlert, Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useProviderWindow } from '@/lib/provider-window';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { Empty, Facts, Failed, Flag, Loading, Section } from '@/parts/page';
import { Button, Confirm } from '@/ui';
import { ProviderForm } from './provider-form';
import s from './providers.module.css';

export type Service = 'entra' | 'openid' | 'saml';
export interface Addresses {
  redirect: string;
  answer: string;
  metadata: string;
}
export interface Provider {
  id: string;
  name: string;
  kind: 'oidc' | 'saml';
  settings: { service?: 'entra' | 'openid'; tenantId?: string; clientId?: string; loginUrl?: string | null; issuer?: string; entityId?: string; signInUrl?: string; certificates?: string[]; emailFrom?: string | null };
  domains: string[];
  active: boolean;
  addPeople: boolean;
  addRole: Role | null;
  addCompanyId: string | null;
  testedAt: string | null;
  adminUsedAt: string | null;
  version: number;
  /** How many people are connected. */
  people: number;
  certificates: { fingerprint: string; until: string }[];
}
interface TestResult {
  good: boolean;
  findings: { good: boolean; text: string }[];
  claims: [name: string, value: string][];
}

const sayKind = (p: Provider) => (p.kind === 'saml' ? 'SAML 2.0' : p.settings.service === 'entra' ? 'Microsoft Entra ID' : 'OpenID Connect');
const KEY = ['sign-in-providers'];

/** How people sign in with the account that they already have at their company. */
export function Providers() {
  const list = useQuery({ queryKey: KEY, queryFn: () => api.get<{ addresses: Addresses; providers: Provider[] }>('sign-in-providers') });
  const [adding, setAdding] = useState(false);
  const providers = list.data?.providers ?? [];
  return (
    <Section
      title="Company accounts"
      aside={
        providers.length > 0 && !adding ? (
          <Button icon={<Plus size={20} />} onClick={() => setAdding(true)}>
            Add a provider
          </Button>
        ) : undefined
      }
    >
      {list.isError ? (
        <Failed error={list.error} again={() => void list.refetch()} />
      ) : !list.data ? (
        <Loading what="company accounts" />
      ) : (
        <div className={s.list}>
          {adding && <ProviderForm at={list.data.addresses} onClose={() => setAdding(false)} />}
          {providers.length === 0 && !adding && (
            <Empty
              title="Let people sign in with the account they already have"
              action={
                <Button look="main" icon={<Plus size={20} />} onClick={() => setAdding(true)}>
                  Add a provider
                </Button>
              }
            >
              With Microsoft Entra ID or another provider, nobody needs a password for Apex AP. Once the account of somebody who leaves is switched off there, they cannot sign in here again, and a session that is still open ends within 12 hours. Setting it up takes about ten minutes and somebody who administers that provider.
            </Empty>
          )}
          {providers.map((p) => (
            <ProviderBlock key={p.id} provider={p} at={list.data.addresses} />
          ))}
        </div>
      )}
    </Section>
  );
}

function ProviderBlock({ provider: p, at }: { provider: Provider; at: Addresses }) {
  const { me } = useSession();
  const sayTime = useTime();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<TestResult>();
  const test = useProviderWindow(
    () => {
      setResult(undefined);
      return api.post<{ id: string; url: string }>(`sign-in-providers/${p.id}/test`);
    },
    (_, attempt) => {
      void api.get<{ result: TestResult | null }>(`sign-in-tests/${attempt}`).then((r) => setResult(r.result ?? undefined), () => undefined);
      void client.invalidateQueries({ queryKey: KEY });
    },
  );
  const act = { refresh: KEY };
  const on = useSave(() => api.post(`sign-in-providers/${p.id}/switch-on`), { ...act, done: `${p.name} is on the sign-in page now` });
  const off = useSave(() => api.post(`sign-in-providers/${p.id}/switch-off`), { ...act, done: `${p.name} is switched off` });
  const remove = useSave(() => api.delete(`sign-in-providers/${p.id}`), { ...act, done: `${p.name} removed` });
  if (editing)
    return (
      <ProviderForm
        provider={p}
        at={at}
        onClose={(saved) => {
          setEditing(false);
          if (saved?.testAgain) setResult(undefined);
        }}
      />
    );
  const nameOf = (companyId: string | null) => (companyId === null ? 'all companies' : (me.companies.find((c) => c.id === companyId)?.name ?? 'another company'));
  const now = new Date().toISOString();
  return (
    <section className={s.provider} aria-label={p.name}>
      <div className={s.head}>
        <h3>{p.name}</h3>
        {p.active ? <Flag tone="done">In use</Flag> : p.testedAt ? <Flag tone="off">Switched off</Flag> : <Flag tone="sun">Not tested yet</Flag>}
      </div>
      <Facts
        items={[
          ['Provider', sayKind(p)],
          ['Email domains', p.domains.join(', ')],
          ['People connected', p.people ? String(p.people) : 'Nobody yet'],
          ['New people', p.addPeople && p.addRole ? `Added as ${ROLES[p.addRole].name}, ${nameOf(p.addCompanyId)}` : 'You add them first'],
          ['Certificates', p.kind === 'saml' ? <ul key="certificates">{p.certificates.map((c) => <li key={c.fingerprint}>{c.until < now ? 'Expired' : 'Valid until'} {sayTime(c.until, 'day')}</li>)}</ul> : null],
          ['An administrator last came in', p.adminUsedAt ? sayTime(p.adminUsedAt) : p.active ? 'Not yet' : null],
        ]}
      />
      {!p.testedAt && !result && <p>Test it before anybody can use it. You sign in there yourself and see what comes back. Nothing changes for you or anybody else.</p>}
      {p.active && !p.adminUsedAt && <p>Now sign out and come in with the new button once yourself. After that you can switch off passwords above.</p>}
      <div>
        <div className="row">
          <Button look={p.testedAt ? 'plain' : 'main'} busy={test.state === 'starting'} onClick={() => void (test.blocked ?? test.open)()}>
            {test.blocked ? 'Open the window' : test.state === 'waiting' ? 'Test again' : 'Test'}
          </Button>
          {!p.active && p.testedAt && (
            <Button look="main" busy={on.busy} onClick={() => void on.save()}>
              Switch on
            </Button>
          )}
          <Button onClick={() => setEditing(true)}>Edit</Button>
          {p.active && (
            <Confirm trigger={<Button busy={off.busy}>Switch off</Button>} title={`Switch off ${p.name}?`} confirm="Switch off" onConfirm={() => void off.save()}>
              <p>The button disappears from the sign-in page, and everybody who came in with it is signed out at once. Who is connected to whom stays stored.</p>
            </Confirm>
          )}
          <Confirm trigger={<Button look="danger" busy={remove.busy}>Remove</Button>} title={`Remove ${p.name}?`} danger confirm="Remove" onConfirm={() => void remove.save()}>
            <p>{p.people ? `The setup and the connection of ${p.people === 1 ? 'one person' : `${p.people} people`} are deleted, and everybody who came in with it is signed out.` : 'The setup is deleted.'} This cannot be undone. To stop using it for a while, switch it off.</p>
          </Confirm>
        </div>
        <p role="status" className={s.waiting}>
          {test.blocked ? 'Your browser did not open the window by itself. Press the button to open it.' : test.state === 'waiting' ? 'Sign in at the provider in the small window. The result appears here.' : ''}
        </p>
      </div>
      {test.problem && <p role="alert" className={s.bad}>{test.problem}</p>}
      {result && <Result result={result} />}
    </section>
  );
}

function Result({ result }: { result: TestResult }) {
  return (
    <div className={s.result} role="status">
      <h4>{result.good ? 'The test worked' : 'The test did not work'}</h4>
      <ul className={s.findings}>
        {result.findings.map((f) => (
          <li key={f.text} className={f.good ? undefined : s.bad}>
            {f.good ? <Check size={22} strokeWidth={3} aria-label="Good" /> : <CircleAlert size={22} aria-label="Needs attention" />}
            <span>{f.text}</span>
          </li>
        ))}
      </ul>
      {result.claims.length > 0 && (
        <>
          <h5>What the provider said about you</h5>
          <dl className={s.claims}>
            {result.claims.map(([name, value], i) => (
              <div key={`${name} ${i}`}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </div>
  );
}
