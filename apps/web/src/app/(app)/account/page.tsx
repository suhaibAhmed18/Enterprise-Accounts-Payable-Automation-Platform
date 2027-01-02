'use client';
import { MIN_PASSWORD, ROLES, showMoney } from '@apex/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Person } from '@/app/(app)/people/page';
import { api } from '@/lib/api';
import { sayDay, toDay } from '@/lib/dates';
import { useSave } from '@/lib/save';
import { LOOKS, setLook, useLook } from '@/lib/look';
import { useSession } from '@/lib/session';
import { useTime } from '@/lib/time';
import { CodesSetup } from '@/parts/codes-setup';
import { Initials } from '@/parts/initials';
import { LegalLinks } from '@/parts/legal-links';
import { Facts, Failed, Flag, Loading, Page, Section } from '@/parts/page';
import { Button, Confirm, Segments } from '@/ui';
import s from './account.module.css';
import { sayDevice } from './devices';
import { AbsenceForm, PasswordForm } from './forms';

interface Device {
  id: string;
  createdAt: string;
  seenAt: string;
  ip: string | null;
  agent: string | null;
  current: boolean;
}

export default function Account() {
  const { me } = useSession();
  const person = useQuery({ queryKey: ['people', 'one', me.id], queryFn: () => api.get<Person>(`people/${me.id}`) });
  const nameOf = (companyId: string | null) => (companyId === null ? 'all companies' : (me.companies.find((c) => c.id === companyId)?.name ?? 'a company that is switched off'));
  return (
    <Page title="Your account" intro="Who you are here, how you sign in, and who stands in for you.">
      <div className={s.you}>
        <Initials name={me.name} large />
        <Facts
          items={[
            ['Name', me.name],
            ['Email address', me.email],
            ['Title', person.data?.title],
            ['May approve up to', person.data?.approvalLimit && showMoney(person.data.approvalLimit)],
            ['Reports to', person.data?.managerName],
          ]}
        />
        <Facts
          items={[
            [
              me.grants.length > 1 ? 'Roles' : 'Role',
              <ul key="roles" className={s.roles}>
                {me.grants.map((g) => (
                  <li key={`${g.role} ${g.companyId}`}>
                    {ROLES[g.role].name}, {nameOf(g.companyId)}
                    <small>{ROLES[g.role].help}</small>
                  </li>
                ))}
              </ul>,
            ],
          ]}
        />
        <p>Is something not right? An administrator can change it.{me.privacyContact && <> For questions about your data, write to <a href={`mailto:${me.privacyContact}`}>{me.privacyContact}</a>.</>}</p>
        <LegalLinks />
      </div>
      <div className={s.columns}>
        <Section title="Colors"><Look /></Section>
        <Section title="Being away">{person.isError ? <Failed error={person.error} again={() => void person.refetch()} /> : person.data ? <Away person={person.data} /> : <Loading what="your absence" />}</Section>
        <Section title="Password">
          <Password />
        </Section>
        <Section title="Signed-in devices">
          <Devices />
        </Section>
        <Section title="Codes at sign-in">
          <Codes />
        </Section>
      </div>
    </Page>
  );
}

function Away({ person }: { person: Person }) {
  const [editing, setEditing] = useState(false);
  const away = person.absence;
  const started = away !== null && away.from <= toDay(new Date());
  const end = useSave(() => api.delete(`people/${person.id}/absence`), { done: started ? 'Absence ended' : 'Absence canceled', refresh: ['people'] });
  return (
    <div className={s.part}>
      {away ? (
        <>
          <p>
            <b>{away.from === away.to ? sayDay(away.from) : `${sayDay(away.from)} to ${sayDay(away.to)}`}</b>
            <br />
            {away.standInName ? `${away.standInName} stands in for you.` : 'Nobody stands in for you, so what needs your approval waits until you are back.'}
          </p>
          <div className="row">
            <Button onClick={() => setEditing(true)}>Change</Button>
            <Button busy={end.busy} onClick={() => void end.save()}>{started ? 'I am back' : 'Cancel this absence'}</Button>
          </div>
        </>
      ) : (
        <>
          <p>Before you go, say from when to when, and who decides in your place.</p>
          <div>
            <Button onClick={() => setEditing(true)}>Enter an absence</Button>
          </div>
        </>
      )}
      {editing && <AbsenceForm person={person} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Password() {
  const { me } = useSession();
  const [changing, setChanging] = useState(false);
  if (me.signedInWith !== 'password') return <p className={s.part}>You sign in with your company account. Its password is changed there, not here.</p>;
  return (
    <div className={s.part}>
      <p>At least {MIN_PASSWORD} characters, and one that you use nowhere else. Changing it signs out all your other devices.</p>
      <div>
        <Button onClick={() => setChanging(true)}>Change password</Button>
      </div>
      {changing && <PasswordForm onClose={() => setChanging(false)} />}
    </div>
  );
}

function Codes() {
  const { me } = useSession();
  const router = useRouter();
  const client = useQueryClient();
  const stop = useSave(() => api.post('auth/codes/stop'), { done: 'Codes are off', refresh: ['people'], then: () => router.refresh() });
  if (!me.codesOn && me.signedInWith !== 'password') return <p className={s.part}>You sign in with your company account, which asks for its own second step.</p>;
  if (!me.codesOn)
    return (
      <div className={s.part}>
        <p>With codes, signing in also takes a code from an app on your phone, so a stolen password alone is not enough.</p>
        <div className={s.setup}>
          <CodesSetup
            onDone={() => {
              // Turning them on has signed out the other devices.
              void client.invalidateQueries();
              router.refresh();
            }}
          />
        </div>
      </div>
    );
  return (
    <div className={s.part}>
      <p>
        <Flag tone="done">On</Flag>
        <br />
        {me.codesRequired ? 'Your organization requires them. When you have a new phone, ask an administrator to turn them off for you, and set them up again.' : 'After your password you type a code from the app on your phone. To use another phone, turn them off and set them up again.'}
      </p>
      {!me.codesRequired && (
        <div>
          <Confirm trigger={<Button busy={stop.busy}>Turn off codes</Button>} title="Turn off your codes?" danger confirm="Turn off codes" onConfirm={() => void stop.save()}>
            <p>From then on your password alone is enough to sign in. Your recovery codes stop working too. You can turn codes on again at any time.</p>
          </Confirm>
        </div>
      )}
    </div>
  );
}

function Devices() {
  const devices = useQuery({ queryKey: ['devices'], queryFn: () => api.get<Device[]>('auth/devices') });
  if (devices.isError) return <Failed error={devices.error} again={() => void devices.refetch()} />;
  if (!devices.data) return <Loading what="devices" />;
  return (
    <ul className={s.devices}>
      {devices.data.map((d) => (
        <DeviceRow key={d.id} device={d} />
      ))}
    </ul>
  );
}


function DeviceRow({ device: d }: { device: Device }) {
  const sayTime = useTime();
  const name = sayDevice(d.agent);
  const end = useSave(() => api.delete(`auth/devices/${d.id}`), { done: `${name} is signed out`, refresh: ['devices'] });
  return (
    <li>
      <div>
        <b>{name}</b>
        <span>
          {d.current ? 'This device' : `Last used ${sayTime(d.seenAt)}`}
          {d.ip && `, from ${d.ip}`}
        </span>
        <span>Signed in {sayTime(d.createdAt)}</span>
      </div>
      {!d.current && (
        <Button busy={end.busy} aria-label={`Sign out there, ${name}`} onClick={() => void end.save()}>
          Sign out there
        </Button>
      )}
    </li>
  );
}

/** Kept in this browser only. */
function Look() {
  const look = useLook();
  return (
    <div className={s.part}>
      <Segments label="Colors" value={look} onChange={(v) => setLook(v as keyof typeof LOOKS)} options={Object.entries(LOOKS).map(([value, label]) => ({ value, label }))} />
      <p>A cookie remembers your choice on this device for a year.</p>
    </div>
  );
}
