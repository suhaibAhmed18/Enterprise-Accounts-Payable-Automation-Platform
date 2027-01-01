'use client';
import type { SignInStep } from '@apex/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { ApiError, api, safeNext } from '@/lib/api';
import { sayOutcome } from '@/lib/provider-window';
import type { Ways } from '@/lib/server';
import { Button, PasswordField, TextField } from '@/ui';
import s from '../sign-in.module.css';

/** A full page load, so that nothing of the person before stays in memory. */
export const goOn = (step: SignInStep, next: string) =>
  location.assign(step.next === 'code' ? `/sign-in/code?next=${encodeURIComponent(next)}` : step.next === 'set-up-codes' ? '/sign-in/set-up-codes' : next);

export function SignInForm({ ways }: { ways: Ways }) {
  const query = useSearchParams();
  const next = safeNext(query.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<ApiError>();
  /** "password", or the id of the provider that somebody is on the way to. */
  const [busy, setBusy] = useState<string>();
  const [asAdmin, setAsAdmin] = useState(false);
  // Going back from the provider can bring this page back as it was left.
  useEffect(() => {
    const again = () => setBusy(undefined);
    addEventListener('pageshow', again);
    return () => removeEventListener('pageshow', again);
  }, []);

  const run = async (what: string, go: () => Promise<void>) => {
    setBusy(what);
    setProblem(undefined);
    try {
      await go();
    } catch (err) {
      setProblem(err as ApiError);
      setBusy(undefined);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run('password', async () => goOn(await api.post<SignInStep>('auth/sign-in', { email, password }), next));
  };
  const go = (providerId: string) => run(providerId, async () => location.assign((await api.post<{ url: string }>('auth/sso/start', { providerId, next })).url));

  const company = ways.providers.length > 0;
  const said = problem ? (Object.keys(problem.fields).length ? null : problem.message) : busy ? null : sayOutcome(query.get('problem'));
  return (
    <>
      <h1>Sign in</h1>
      {said && (
        <p className={s.problem} role="alert">
          {said}
        </p>
      )}
      {company && (
        <div className={s.ways}>
          {ways.providers.map((p) => (
            <Button key={p.id} look="main" busy={busy === p.id} disabled={Boolean(busy)} onClick={() => void go(p.id)}>
              Sign in with {p.name}
            </Button>
          ))}
        </div>
      )}
      {company && !ways.passwords && !asAdmin ? (
        <div className={s.or}>
          <p>Administrators can still use their password, for example when the company account is out of order.</p>
          <div>
            <Button look="quiet" onClick={() => setAsAdmin(true)}>
              Use a password
            </Button>
          </div>
        </div>
      ) : (
        <div className={company ? s.or : undefined}>
          {company && <h2 className={s.orTitle}>{ways.passwords ? 'Or with a password' : 'For administrators'}</h2>}
          <form onSubmit={submit} noValidate>
            <TextField label="Email address" value={email} onChange={setEmail} autoComplete="username" inputMode="email" error={problem?.fields.email} />
            <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" error={problem?.fields.password} />
            <Button look={company ? 'plain' : 'main'} type="submit" busy={busy === 'password'} disabled={Boolean(busy)}>
              Sign in
            </Button>
          </form>
        </div>
      )}
      {(ways.passwords || asAdmin) && (
        <Link className={s.link} href="/forgot-password">
          I forgot my password
        </Link>
      )}
      <p className={s.small}>A cookie keeps you signed in on this device, for up to seven days.</p>
    </>
  );
}
