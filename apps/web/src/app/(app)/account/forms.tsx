'use client';
import { MIN_PASSWORD } from '@apex/shared';
import { useState } from 'react';
import type { Person } from '@/app/(app)/people/page';
import { api } from '@/lib/api';
import { toDay } from '@/lib/dates';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { withChosen, useColleagues } from '@/parts/colleagues';
import { Button, DateField, Dialog, PasswordField, SearchSelect } from '@/ui';
import s from './account.module.css';

export function AbsenceForm({ person, onClose }: { person: Person; onClose: () => void }) {
  const [from, setFrom] = useState(person.absence?.from ?? null);
  const [to, setTo] = useState(person.absence?.to ?? null);
  const [standInId, setStandInId] = useState(person.absence?.standInId ?? null);
  const colleagues = useColleagues();
  const today = toDay(new Date());
  // An empty day goes out as empty text, because the server answers that with words for people.
  const { save, busy, fields } = useSave(() => api.put(`people/${person.id}/absence`, { from: from ?? '', to: to ?? '', standInId }), { done: 'Absence saved', then: onClose, refresh: ['people'] });
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={person.absence ? 'Change your absence' : 'Enter an absence'}
      actions={
        <>
          <Button look="main" type="submit" form="absence" busy={busy}>Save</Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id="absence"
        noValidate
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className={s.pair}>
          <DateField label="First day away" value={from} onChange={setFrom} earliest={today} error={from ? undefined : fields.from} />
          <DateField label="Last day away" value={to} onChange={setTo} earliest={from && from > today ? from : today} error={from && to && from <= to ? undefined : fields.to} />
        </div>
        <SearchSelect
          label="Who stands in"
          optional
          value={standInId}
          onChange={setStandInId}
          error={fields.standInId}
          options={withChosen(colleagues.data, person.absence?.standInId, person.absence?.standInName).filter((o) => o.value !== person.id)}
          nothing={colleagues.isPending ? 'Loading people' : 'Nobody with this name works here.'}
          hint="They decide what would come to you. Without anybody, it waits until you are back."
        />
      </form>
    </Dialog>
  );
}

export function PasswordForm({ onClose }: { onClose: () => void }) {
  const { me } = useSession();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const { save, busy, fields } = useSave(() => api.post('auth/password', { current, password }), { done: 'Password changed', then: onClose, refresh: ['devices'] });
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title="Change password"
      actions={
        <>
          <Button look="main" type="submit" form="password" busy={busy}>Change password</Button>
          <Button onClick={onClose}>Cancel</Button>
        </>
      }
    >
      <form
        id="password"
        noValidate
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {/* Password managers look for the name that belongs to the password. */}
        <p className="hidden-text">{me.email}</p>
        <PasswordField label="Password now" value={current} onChange={setCurrent} autoComplete="current-password" error={fields.current} />
        <PasswordField label="New password" value={password} onChange={setPassword} autoComplete="new-password" error={fields.password} hint={`At least ${MIN_PASSWORD} characters. Four unrelated words are easy to remember and hard to guess.`} />
      </form>
    </Dialog>
  );
}
