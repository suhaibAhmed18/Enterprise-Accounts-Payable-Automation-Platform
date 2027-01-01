'use client';
import type { SignInStep } from '@apex/shared';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { ApiError, api, safeNext } from '@/lib/api';
import { Button, PasswordField, TextField } from '@/ui';
import s from '../sign-in.module.css';

/** A full page load, so that nothing of the person before stays in memory. */
export const goOn = (step: SignInStep, next: string) =>
  location.assign(step.next === 'code' ? `/sign-in/code?next=${encodeURIComponent(next)}` : step.next === 'set-up-codes' ? '/sign-in/set-up-codes' : next);

export function SignInForm() {
  const next = safeNext(useSearchParams().get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<ApiError>();
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(undefined);
    try {
      goOn(await api.post<SignInStep>('auth/sign-in', { email, password }), next);
    } catch (err) {
      setProblem(err as ApiError);
      setBusy(false);
    }
  };
  return (
    <>
      <h1>Sign in</h1>
      {problem && !Object.keys(problem.fields).length && (
        <p className={s.problem} role="alert">
          {problem.message}
        </p>
      )}
      <form onSubmit={submit} noValidate>
        <TextField label="Email address" value={email} onChange={setEmail} autoComplete="username" inputMode="email" error={problem?.fields.email} />
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" error={problem?.fields.password} />
        <Button look="main" type="submit" busy={busy}>
          Sign in
        </Button>
      </form>
      <Link className={s.link} href="/forgot-password">
        I forgot my password
      </Link>
    </>
  );
}
