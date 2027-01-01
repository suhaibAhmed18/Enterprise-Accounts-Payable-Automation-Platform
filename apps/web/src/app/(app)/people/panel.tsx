'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { Facts } from '@/parts/page';
import { Button, Confirm } from '@/ui';
import { PersonForm } from './form';
import type { Person } from './page';
import s from './people.module.css';

/** What opens below a row: everything about one person, and what can be done. */
export function PersonPanel({ person: p, roles }: { person: Person; roles: string[] }) {
  const { me } = useSession();
  const [editing, setEditing] = useState(false);
  const act = (path: string, done: string) => ({ send: () => api.post(`people/${p.id}/${path}`), done });
  const invite = useSave(act('invite', '').send, { done: `Invitation sent to ${p.email}`, refresh: ['people'] });
  const codes = useSave(act('reset-codes', '').send, { done: `Codes of ${p.name} turned off`, refresh: ['people'] });
  const off = useSave(act('switch-off', '').send, { done: `${p.name} can no longer sign in`, refresh: ['people'] });
  const on = useSave(act('switch-on', '').send, { done: `${p.name} can sign in again`, refresh: ['people'] });
  const self = p.id === me.id;
  return (
    <div className={s.panel}>
      <Facts
        items={[
          ['Title', p.title],
          ['Email address', p.email],
          ['Roles', <ul key="roles" className={s.roles}>{roles.map((r) => <li key={r}>{r}</li>)}</ul>],
          ['Reports to', p.managerName],
          ['Away', p.absence && `${sayDay(p.absence.from)} to ${sayDay(p.absence.to)}, ${p.absence.standInName ? `${p.absence.standInName} stands in` : 'nobody stands in'}`],
          ['Codes at sign-in', p.codesOn ? 'On' : 'Off'],
          ['Last here', p.lastSeenAt ? new Date(p.lastSeenAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : 'Never'],
          ['Why these roles together', p.conflictReason],
        ]}
      />
      <div className="row">
        <Button look="main" onClick={() => setEditing(true)}>Edit</Button>
        {p.invited && p.active && <Button busy={invite.busy} onClick={() => void invite.save()}>Send the invitation again</Button>}
        {p.codesOn && !self && (
          <Confirm trigger={<Button>Turn off codes</Button>} title={`Turn off the codes of ${p.name}?`} confirm="Turn off codes" onConfirm={() => void codes.save()}>
            <p>For somebody who lost their phone. They are signed out everywhere and set up codes again at the next sign-in. Make sure that it is really them who asks.</p>
          </Confirm>
        )}
        {!self && (p.active ? (
          <Confirm trigger={<Button look="danger">Switch off</Button>} title={`Switch off ${p.name}?`} danger confirm="Switch off" onConfirm={() => void off.save()}>
            <p>They are signed out at once on every device. Everything they did stays in the records. You can switch them on again later.</p>
          </Confirm>
        ) : (
          <Button busy={on.busy} onClick={() => void on.save()}>Switch on</Button>
        ))}
      </div>
      {editing && <PersonForm person={p} onClose={() => setEditing(false)} />}
    </div>
  );
}
