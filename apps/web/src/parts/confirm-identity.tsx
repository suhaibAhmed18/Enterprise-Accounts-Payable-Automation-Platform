'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, identity } from '@/lib/api';
import { useSave } from '@/lib/save';
import { Button, Dialog, PasswordField } from '@/ui';

/** Opens by itself when the server wants to know again who it is. The step that caused it continues afterwards. */
export function ConfirmIdentity() {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const finish = useCallback((yes: boolean) => {
    setOpen(false);
    setPassword('');
    answer.current?.(yes);
    answer.current = null;
  }, []);
  useEffect(() => {
    identity.ask = () =>
      new Promise((resolve) => {
        answer.current?.(false);
        answer.current = resolve;
        setOpen(true);
      });
    return () => {
      identity.ask = null;
    };
  }, []);
  const { save, busy, fields } = useSave(() => api.post('auth/confirm', { password }), { refresh: [], then: () => finish(true) });
  return (
    <Dialog
      title="Confirm that it is you"
      open={open}
      onOpenChange={(next) => !next && finish(false)}
      actions={
        <>
          <Button look="main" type="submit" form="confirm-identity" busy={busy}>
            Continue
          </Button>
          <Button onClick={() => finish(false)}>Cancel</Button>
        </>
      }
    >
      <p>This step needs your password again, in case somebody else is at your computer.</p>
      <form
        id="confirm-identity"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <PasswordField label="Password" value={password} onChange={setPassword} autoComplete="current-password" error={fields.password} />
      </form>
    </Dialog>
  );
}
