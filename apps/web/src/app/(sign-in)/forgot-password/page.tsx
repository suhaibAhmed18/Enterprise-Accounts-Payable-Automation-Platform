'use client';
import Link from 'next/link';
import { type FormEvent, useState } from 'react';
import { ApiError, api } from '@/lib/api';
import { Button, TextField } from '@/ui';
import s from '../sign-in.module.css';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiError>();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setProblem(undefined);
    await api.post('auth/forgot-password', { email }).then(
      () => setSent(true),
      (err) => setProblem(err),
    );
    setBusy(false);
  };
  return (
    <>
      <h1>{sent ? 'Look in your mailbox' : 'Choose a new password'}</h1>
      {sent ? (
        <p role="status">If {email} belongs to an account, a link is on its way. It works for one hour. Nothing there after a few minutes? Look in the spam folder, or ask your administrator.</p>
      ) : (
        <form onSubmit={submit} noValidate>
          <TextField label="Email address" value={email} onChange={setEmail} autoComplete="username" inputMode="email" error={problem?.fields.email ?? (problem && !problem.fields.email ? problem.message : undefined)} />
          <Button look="main" type="submit" busy={busy}>
            Send me a link
          </Button>
        </form>
      )}
      <Link className={s.link} href="/sign-in">
        Back to sign in
      </Link>
    </>
  );
}
