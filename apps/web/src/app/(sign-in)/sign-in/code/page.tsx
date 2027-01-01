'use client';
import { useSearchParams } from 'next/navigation';
import { type FormEvent, Suspense, useState } from 'react';
import { ApiError, api, safeNext } from '@/lib/api';
import { Button, TextField } from '@/ui';
import s from '../../sign-in.module.css';

function CodeForm() {
  const next = safeNext(useSearchParams().get('next'));
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<ApiError>();
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('auth/code', { code });
      location.assign(next);
    } catch (err) {
      setProblem(err as ApiError);
      setBusy(false);
    }
  };
  const other = problem && !problem.fields.code;
  return (
    <>
      <h1>Enter your code</h1>
      <p>Open your authenticator app and type the six digits it shows for Apex AP. Without your phone, use one of your recovery codes.</p>
      {other && (
        <p className={s.problem} role="alert">
          {problem.message}
        </p>
      )}
      <form onSubmit={submit} noValidate>
        <TextField label="Code" value={code} onChange={setCode} autoComplete="one-time-code" inputMode="text" error={problem?.fields.code} />
        <Button look="main" type="submit" busy={busy}>
          Continue
        </Button>
      </form>
      <a className={s.link} href="/sign-in">
        Use another account
      </a>
    </>
  );
}

export default function Code() {
  return (
    <Suspense>
      <CodeForm />
    </Suspense>
  );
}
