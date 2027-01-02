'use client';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/lib/api';
import { sayDay } from '@/lib/dates';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { Facts } from '@/parts/page';
import { Button, Confirm } from '@/ui';
import { PersonForm } from './form';
import type { Person } from './page';
import s from './people.module.css';

/** What opens below a row: everything about one person, and what can be done. */
export function PersonPanel({ person: p, roles }: { person: Person; roles: string[] }) {
  const { me, can } = useSession();
  const sayTime = useTime();
  const [editing, setEditing] = useState(false);
  const act = (path: string, done: string) => ({ send: () => api.post(`people/${p.id}/${path}`), done });
  const invite = useSave(act('invite', '').send, { done: `Invitation sent to ${p.email}`, refresh: ['people'] });
  const codes = useSave(act('reset-codes', '').send, { done: `Codes of ${p.name} turned off`, refresh: ['people'] });
  const off = useSave(act('switch-off', '').send, { done: `${p.name} can no longer sign in`, refresh: ['people'] });
  const on = useSave(act('switch-on', '').send, { done: `${p.name} can sign in again`, refresh: ['people'] });
  const remove = useSave(act('remove-details', '').send, { done: 'The details were removed', refresh: ['people'] });
  const self = p.id === me.id;
  if (p.removedAt) return <div className={s.panel}><p>The details of this person were removed. What they decided stays, and the audit trail still has the name from before.</p></div>;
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
          ['Last here', p.lastSeenAt ? sayTime(p.lastSeenAt) : 'Never'],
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
          <>
            <Button busy={on.busy} onClick={() => void on.save()}>Switch on</Button>
            <Confirm trigger={<Button look="danger" busy={remove.busy}>Remove details</Button>} title={`Remove the details of ${p.name}?`} danger hold confirm="Hold to remove" cancel="Keep them" onConfirm={() => void remove.save()}>
              <p>For somebody who left, when nobody has to know any more who decided. Their name, email address, title and everything about signing in are erased, and nobody can bring them back.</p>
              <p>Their decisions and comments stay, as those of a former colleague. The audit trail keeps the name, because nobody can change it.</p>
              <p><b>Wait with this for as long as you have to keep your books.</b> Until then, your records have to say who approved.</p>
            </Confirm>
          </>
        ))}
      </div>
      {can('settings.edit', null) && <CompanyAccounts person={p} />}
      {editing && <PersonForm person={p} onClose={() => setEditing(false)} />}
    </div>
  );
}

interface Identity {
  id: string;
  provider: string;
  address: string;
  createdAt: string;
  lastUsedAt: string | null;
}

/** With which company accounts this person signs in. Shown only when there are any. */
function CompanyAccounts({ person: p }: { person: Person }) {
  const sayTime = useTime();
  const list = useQuery({ queryKey: ['people', 'identities', p.id], queryFn: () => api.get<Identity[]>(`people/${p.id}/identities`) });
  const cut = useSave((id: string) => api.delete(`identities/${id}`), { done: `${p.name} is disconnected`, refresh: ['people'] });
  if (!list.data?.length) return null;
  return (
    <ul className={s.accounts} aria-label={`Company accounts of ${p.name}`}>
      {list.data.map((i) => (
        <li key={i.id}>
          <div>
            <b>Signs in with {i.provider}</b>
            <span>
              Connected as {i.address}, {i.lastUsedAt ? `last used ${sayTime(i.lastUsedAt)}` : 'never used'}
            </span>
          </div>
          <Confirm trigger={<Button busy={cut.busy}>Disconnect</Button>} title={`Disconnect ${p.name} from ${i.provider}?`} confirm="Disconnect" onConfirm={() => void cut.save(i.id)}>
            <p>For an account that was made again at the provider, or that belongs to somebody else. The next account there with the address {p.email} is connected instead. To keep somebody out, switch them off.</p>
          </Confirm>
        </li>
      ))}
    </ul>
  );
}
