'use client';
import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { FormDialog } from '@/parts/form';
import { Ledger } from '@/parts/ledger';
import list from '@/parts/list.module.css';
import { Empty, Failed, Flag, Loading, Section } from '@/parts/page';
import { Button, Checkbox, Confirm, NumberField, More, PasswordField, Segments, Select, TextField } from '@/ui';
import s from './connections.module.css';
import type { Mailbox, MailMessage } from './types';

export function Mailboxes() {
  const { can } = useSession();
  const sayTime = useTime();
  const boxes = useQuery({ queryKey: ['mailboxes'], queryFn: () => api.get<{ mailboxes: Mailbox[]; messages: MailMessage[] }>('mailboxes'), refetchInterval: 60_000 });
  const [form, setForm] = useState<Mailbox | 'new' | null>(null);
  const test = useSave((id: string) => api.post<{ messages: number }>(`mailboxes/${id}/test`), { done: (r) => `It works. ${r.messages} ${r.messages === 1 ? 'mail' : 'mails'} in the folder`, refresh: ['mailboxes'] });
  const remove = useSave((id: string) => api.delete(`mailboxes/${id}`), { done: 'Mailbox removed', refresh: ['mailboxes'] });
  if (boxes.isError) return <Failed error={boxes.error} again={() => void boxes.refetch()} />;
  if (!boxes.data) return <Loading what="mailboxes" />;
  const may = can('erp.edit');
  const { mailboxes, messages } = boxes.data;
  const add = may && <Button look={mailboxes.length ? 'plain' : 'main'} icon={<Plus size={18} />} onClick={() => setForm('new')}>Add a mailbox</Button>;
  return (
    <>
      <Section title="Mailboxes for invoices" aside={mailboxes.length > 0 && add}>
        {mailboxes.length === 0 ? <Empty title="No mailbox yet" action={add}>Give suppliers one address, such as invoices@yourcompany.com. Apex AP looks there every five minutes and makes an invoice of each PDF and each scan. Small pictures, such as logos, are left out.{!may && ' An administrator can add it.'}</Empty> : (
          <ul className={`${list.entries} ${s.cards}`}>
            {mailboxes.map((m) => (
              <li key={m.id}>
                <div>
                  <b>{m.name}</b>
                  <span>{m.username}, for {m.companyName}{m.checkedAt && `, looked ${sayTime(m.checkedAt)}`}</span>
                  {m.problem && <span className={s.problem}>{m.problem}</span>}
                </div>
                <Flag tone={!m.active ? 'off' : m.problem ? 'coral' : m.checkedAt ? 'done' : 'sun'}>{!m.active ? 'Switched off' : m.problem ? 'Does not work' : m.checkedAt ? 'Works' : 'Starts within five minutes'}</Flag>
                {can('erp.edit', m.companyId) && (
                  <div className="row">
                    <Button busy={test.busy} aria-label={`Test ${m.name}`} onClick={() => void test.save(m.id)}>Test</Button>
                    <Button look="quiet" aria-label={`Change ${m.name}`} onClick={() => setForm(m)}>Change</Button>
                    <Confirm danger trigger={<Button look="quiet" busy={remove.busy} aria-label={`Remove ${m.name}`}>Remove</Button>} title={`Remove ${m.name}?`} hold confirm="Hold to remove" onConfirm={() => void remove.save(m.id)}><p>Apex AP stops reading it. The invoices that came from it stay, and so do the mails on your mail server.</p></Confirm>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {messages.length > 0 && (
        <Section title="What arrived last">
          <Ledger
            label="Mails that arrived"
            rows={messages}
            idOf={(m) => m.id}
            small={(m) => m.sender}
            columns={[
              { key: 'subject', label: 'Subject', cell: (m) => m.subject ?? (m.sender ? 'Without a subject' : 'No longer kept') },
              { key: 'from', label: 'From', cell: (m) => m.sender ?? (m.subject ? 'Unknown' : 'No longer kept'), leave: 2 },
              { key: 'at', label: 'Arrived', cell: (m) => sayTime(m.receivedAt), leave: 3 },
              { key: 'state', label: 'What became of it', cell: (m) => <><Flag tone={m.state === 'added' ? 'done' : m.state === 'refused' ? 'coral' : 'off'}>{{ added: 'Invoice added', nothing: 'Nothing to add', refused: 'Refused' }[m.state]}</Flag>{m.note && <span className={s.note}>{m.note}</span>}</> },
            ]}
          />
        </Section>
      )}
      {form && <MailboxForm mailbox={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
    </>
  );
}

function MailboxForm({ mailbox: m, onClose }: { mailbox?: Mailbox; onClose: () => void }) {
  const { me, can } = useSession();
  const companies = me.companies.filter((c) => can('erp.edit', c.id));
  const [name, setName] = useState(m?.name ?? 'Invoices');
  const [companyId, setCompanyId] = useState(m?.companyId ?? companies[0]?.id ?? '');
  const [signIn, setSignIn] = useState<Mailbox['signIn']>(m?.signIn ?? 'microsoft');
  const [host, setHost] = useState(m?.host ?? 'outlook.office365.com');
  const [port, setPort] = useState<number | null>(m?.port ?? 993);
  const [username, setUsername] = useState(m?.username ?? '');
  const [tenantId, setTenantId] = useState(m?.settings.tenantId ?? '');
  const [clientId, setClientId] = useState(m?.settings.clientId ?? '');
  const [secret, setSecret] = useState('');
  const [folder, setFolder] = useState(m?.folder ?? 'INBOX');
  const [active, setActive] = useState(m?.active ?? true);
  const { save, busy, fields } = useSave(
    () => {
      const body = { name, companyId, host, port: port ?? 993, username, signIn, tenantId: signIn === 'microsoft' ? tenantId : null, clientId: signIn === 'microsoft' ? clientId : null, secret: secret || undefined, folder, active };
      return m ? api.put(`mailboxes/${m.id}`, body) : api.post('mailboxes', body);
    },
    { done: m ? `${name} saved` : `${name} added`, then: onClose, refresh: ['mailboxes'] },
  );
  const kept = m ? 'On file. Leave this empty to keep it.' : 'Kept encrypted, and never shown again.';
  return (
    <FormDialog title={m ? `Change ${m.name}` : 'Add a mailbox'} main={m ? 'Save' : 'Add mailbox'} busy={busy} fields={fields} onSend={() => void save()} onClose={onClose}>
      <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" />
      <Select label="Invoices belong to" value={companyId} onChange={setCompanyId} options={companies.map((c) => ({ value: c.id, label: c.name }))} error={fields.companyId} hint="When an invoice clearly names another one of your companies, it goes there." />
      <Segments label="Mail server" value={signIn} onChange={(v) => { setSignIn(v as 'password'); setHost(v === 'microsoft' ? 'outlook.office365.com' : m?.signIn === 'password' ? m.host : ''); }} options={[{ value: 'microsoft', label: 'Microsoft 365' }, { value: 'password', label: 'Another one' }]} />
      <TextField label="Address of the mailbox" value={username} onChange={setUsername} error={fields.username} inputMode="email" autoComplete="off" />
      {signIn === 'microsoft' ? (
        <>
          <p>Microsoft needs an app in Entra that may read this one mailbox. The steps are in the installation guide.</p>
          <TextField label="Directory (tenant) ID" value={tenantId} onChange={setTenantId} error={fields.tenantId} autoComplete="off" />
          <TextField label="Application (client) ID" value={clientId} onChange={setClientId} error={fields.clientId} autoComplete="off" />
          <PasswordField label="Client secret" value={secret} onChange={setSecret} error={fields.secret} autoComplete="off" hint={kept} />
        </>
      ) : (
        <>
          <div className={list.pair}>
            <TextField label="Server" value={host} onChange={setHost} error={fields.host} autoComplete="off" placeholder="imap.yourcompany.com" />
            <NumberField label="Port" value={port} onChange={setPort} min={1} max={65535} error={fields.port} />
          </div>
          <PasswordField label="Password" value={secret} onChange={setSecret} error={fields.secret} autoComplete="off" hint={kept} />
        </>
      )}
      <More label="Another folder than the inbox" open={folder !== 'INBOX'} wrong={Boolean(fields.folder)}>
<TextField label="Folder" value={folder} onChange={setFolder} error={fields.folder} autoComplete="off" />
      </More>
      {m && <Checkbox label="Read this mailbox" note="Switch it off to stop for a while." checked={active} onChange={setActive} />}
    </FormDialog>
  );
}
