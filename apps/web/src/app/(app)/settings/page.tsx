'use client';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { sayDay, toDay } from '@/lib/dates';
import { useSave } from '@/lib/save';
import { useSession } from '@/lib/session';
import { Facts, Failed, Loading, Page } from '@/parts/page';
import { Button, Checkbox, Dialog, SearchSelect, Select, TextField } from '@/ui';
import { Backups } from './backups';
import { Providers } from './providers';
import s from './settings.module.css';
import { sayZone, timeZones } from './zones';

interface Settings {
  version: number;
  name: string;
  timeZone: string;
  codesRequired: boolean;
  passwordSignIn: boolean;
  privacyContact: string | null;
  keepYears: number | null;
  deleteFrom: string | null;
  oldEnough: number;
}

const NEVER = 'never';

export default function SettingsPage() {
  const { can } = useSession();
  const settings = useQuery({ queryKey: ['settings'], queryFn: () => api.get<Settings>('settings') });
  return (
    <Page title="Settings" intro="What counts for all companies and everybody who works with Apex AP.">
      {settings.isError ? (
        <Failed error={settings.error} again={() => void settings.refetch()} />
      ) : !settings.data ? (
        <Loading what="settings" />
      ) : can('settings.edit', null) ? (
        <>
          <SettingsForm now={settings.data} />
          <Providers />
          <Backups />
        </>
      ) : (
        <div className={s.readOnly}>
          <Facts
            items={[
              ['Name', settings.data.name],
              ['Time zone', sayZone(settings.data.timeZone)],
              ['Address for privacy questions', settings.data.privacyContact],
              ['Codes at sign-in', settings.data.codesRequired ? 'Required for everybody' : 'Everybody decides for themselves'],
              ['Sign-in with a password', settings.data.passwordSignIn ? 'Allowed' : 'Only for administrators'],
              ['Finished invoices', settings.data.keepYears ? `Deleted after ${settings.data.keepYears} years` : 'Kept without an end'],
            ]}
          />
          <p>Only an administrator of all companies can change this.</p>
        </div>
      )}
    </Page>
  );
}

function SettingsForm({ now }: { now: Settings }) {
  const { me } = useSession();
  const router = useRouter();
  const [name, setName] = useState(now.name);
  const [timeZone, setTimeZone] = useState<string | null>(now.timeZone);
  const [privacyContact, setPrivacyContact] = useState(now.privacyContact ?? '');
  const [codesRequired, setCodesRequired] = useState(now.codesRequired);
  const [passwordSignIn, setPasswordSignIn] = useState(now.passwordSignIn);
  const [keep, setKeep] = useState(String(now.keepYears ?? NEVER));
  const keepYears = keep === NEVER ? null : Number(keep);
  const [warning, setWarning] = useState(false);
  const today = toDay(new Date());
  const zones = useMemo(() => timeZones(now.timeZone), [now.timeZone]);
  // Codes that become required can send this very person to the page where they are set up, so the session is asked again.
  const { save, busy, fields } = useSave(() => api.put('settings', { name, timeZone: timeZone ?? '', codesRequired, passwordSignIn, privacyContact, keepYears, version: now.version }), { done: 'Settings saved', refresh: ['settings'], then: () => router.refresh() });

  const newCodes = codesRequired && !now.codesRequired;
  const noPasswords = !passwordSignIn && now.passwordSignIn;
  // Keeping them longer takes nothing away, so it needs no warning.
  const deletes = keepYears !== null && (now.keepYears === null || keepYears < now.keepYears);
  const warnings = [newCodes, noPasswords, deletes].filter(Boolean).length;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (warnings) setWarning(true);
    else void save();
  };
  return (
    <form noValidate onSubmit={submit}>
      <div className={s.columns}>
        <section className={s.block} aria-labelledby="organization">
          <h2 id="organization">Your organization</h2>
          <div className="stack">
            <TextField label="Name" value={name} onChange={setName} error={fields.name} autoComplete="off" hint="The name of your group. New people see it in their invitation." />
            <SearchSelect label="Time zone" value={timeZone} onChange={setTimeZone} error={fields.timeZone} options={zones} placeholder="Type a city" nothing="No time zone with this city. Try a larger one nearby." hint="Decides when a day begins and ends, for example in the audit trail." />
            <TextField label="Address for privacy questions" optional value={privacyContact} onChange={setPrivacyContact} error={fields.privacyContact} inputMode="email" autoComplete="off" hint={<>Everybody who is signed in sees it on <Link href="/privacy">the page about privacy</Link>. Visitors do not.</>} />
          </div>
        </section>
        <div className={s.second}>
        <section className={s.block} aria-labelledby="signing-in">
          <h2 id="signing-in">Signing in</h2>
          <div className={s.choices}>
            <Checkbox label="Everybody needs codes" note="After the password, people type a code from an app on their phone. A stolen password alone is then not enough." checked={codesRequired} onChange={setCodesRequired} />
            <Checkbox label="People may sign in with a password" note="Without it, everybody signs in through their company account. Administrators keep their password as the way back in." checked={passwordSignIn} onChange={setPasswordSignIn} />
          </div>
        </section>
        <section className={s.block} aria-labelledby="keeping">
          <h2 id="keeping">Keeping invoices</h2>
          <Select
            label="Delete finished invoices"
            value={keep}
            onChange={setKeep}
            error={fields.keepYears}
            options={[{ value: NEVER, label: 'Never' }, ...[...new Set([5, 7, 10, now.keepYears ?? 7])].sort((a, b) => a - b).map((y) => ({ value: String(y), label: `After ${y} years` }))]}
            hint={keepYears === null
              ? 'They stay without an end. Decide this together with the people who look after your taxes and audits.'
              : `Counted from the end of the year in which an invoice was posted or rejected.${keepYears === now.keepYears && now.deleteFrom ? ` ${now.deleteFrom > today ? `Begins on ${sayDay(now.deleteFrom)}.` : 'This happens every night.'} ${now.oldEnough === 0 ? 'No invoice is old enough today.' : `${now.oldEnough} ${now.oldEnough === 1 ? 'invoice is' : 'invoices are'} old enough today.`}` : ''}`}
          />
        </section>
        </div>
      </div>
      <div className={s.save}>
        <Button look="main" type="submit" busy={busy}>Save settings</Button>
      </div>
      <Dialog
        open={warning}
        onOpenChange={setWarning}
        title={warnings > 1 ? 'Save these changes?' : newCodes ? 'Require codes for everybody?' : noPasswords ? 'Switch off passwords?' : `Delete invoices after ${keepYears} years?`}
        actions={
          <>
            <Button
              look="main"
              onClick={() => {
                setWarning(false);
                void save();
              }}
            >
              Save settings
            </Button>
            <Button onClick={() => setWarning(false)}>Cancel</Button>
          </>
        }
      >
        {newCodes && (
          <p>
            <b>Codes.</b> Whoever signs in with a password and has no codes yet must set them up before their next step, also in the middle of their work. They need their phone for it, so tell them first.
            {!me.codesOn && me.signedInWith === 'password' && ' This includes you: the page for it opens right after saving.'}
          </p>
        )}
        {noPasswords && (
          <p>
            <b>Passwords.</b> Only administrators can still sign in with one. Make sure that signing in through the company account is set up and works, or everybody else is locked out.
          </p>
        )}
        {deletes && (
          <p>
            <b>Invoices.</b> Whatever was posted or rejected goes {keepYears} years after the end of that year, with its page, decisions and comments. Nobody can bring it back. It begins in 30 days. Finance controllers and auditors get an email now, and until then you can change it back. The audit trail stays.
          </p>
        )}
      </Dialog>
    </form>
  );
}
