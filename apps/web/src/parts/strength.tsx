'use client';
import { judgePassword } from '@apex/shared';
import { PasswordField } from '@/ui';
import s from './strength.module.css';

/** A new password, and what it is worth while it is being typed. */
export function NewPasswordField({ value, onChange, about, error }: { value: string; onChange: (value: string) => void; about: { email: string; name: string }; error?: string }) {
  const { level, say } = judgePassword(value, about);
  return (
    <div className={s.strength}>
      <PasswordField label="New password" value={value} onChange={onChange} autoComplete="new-password" error={error} />
      <div className={s.bar} data-level={value ? level : undefined} aria-hidden="true"><i /><i /><i /></div>
      {!error && <p role="status">{say}</p>}
    </div>
  );
}
