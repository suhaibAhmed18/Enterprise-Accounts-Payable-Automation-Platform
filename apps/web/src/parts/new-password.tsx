'use client';
import type { SignInStep } from '@apex/shared';
import Link from 'next/link';
import { type FormEvent, useEffect, useState } from 'react';
import { goOn } from '@/app/(sign-in)/sign-in/form';
import s from '@/app/(sign-in)/sign-in.module.css';
import { ApiError, api } from '@/lib/api';
import { NewPasswordField } from '@/parts/strength';
import { Button } from '@/ui';

/** For both links in emails, the invitation and the forgotten password. */
export function NewPassword() {
  const [token, setToken] = useState('');
  const [who, setWho] = useState<{ name: string; email: string; purpose: 'invite' | 'reset' }>();
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    // The secret stands behind the #, which browsers never send to a server or write into a log.
    const t = location.hash.slice(1);
    history.replaceState(null, '', location.pathname);
    api.post<typeof who>('auth/link', { token: t || 'missing link in the address' }).then((w) => { setToken(t); setWho(w); }, setProblem);
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(undefined);
    try {
      goOn(await api.post<SignInStep>('auth/new-password', { token, password }), '/');
    } catch (err) {
      setProblem(err as ApiError);
      setBusy(false);
    }
  };
  if (!who)
    return problem ? (
      <>
        <h1>This link does not work any more</h1>
        <p role="alert">{problem.message}</p>
        <Link className={s.link} href="/sign-in">
          Go to sign in
        </Link>
      </>
    ) : (
      <p role="status">Opening your link</p>
    );
  return (
    <>
      <h1>{who.purpose === 'invite' ? `Welcome, ${who.name.split(' ')[0]}` : 'Choose a new password'}</h1>
      <p>
        {who.purpose === 'invite' ? 'Choose a password for ' : 'For '}
        <b>{who.email}</b>.
      </p>
      {problem && !problem.fields.password && (
        <p className={s.problem} role="alert">
          {problem.message}
        </p>
      )}
      <form onSubmit={submit} noValidate>
        {/* Password managers look for the name that belongs to the password. */}
        <p className="hidden-text">{who.email}</p>
        <NewPasswordField value={password} onChange={setPassword} about={who} error={problem?.fields.password} />
        {who.purpose === 'invite' && (
          <p className={s.small}>
            What you decide here is kept with your name. Before you start, read the <Link href="/terms" target="_blank">terms of use</Link> and <Link href="/privacy" target="_blank">what is kept about you</Link>. Both open in a new tab.
          </p>
        )}
        <Button look="main" type="submit" busy={busy}>
          {who.purpose === 'invite' ? 'Save and start' : 'Save password'}
        </Button>
      </form>
    </>
  );
}
