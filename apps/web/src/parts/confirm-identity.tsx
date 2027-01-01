'use client';
import type { Me } from '@apex/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, identity } from '@/lib/api';
import { useProviderWindow } from '@/lib/provider-window';
import { useSave } from '@/lib/save';
import { Button, Dialog, PasswordField } from '@/ui';
import s from './confirm-identity.module.css';

/** Opens by itself when the server wants to know again who it is. The step that caused it continues afterwards. */
export function ConfirmIdentity() {
  /** Who signed in with a company account has no password here. Then this is the name of that account. */
  const [asking, setAsking] = useState<{ provider: string | null }>();
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const finish = useCallback((yes: boolean) => {
    setAsking(undefined);
    answer.current?.(yes);
    answer.current = null;
  }, []);
  useEffect(() => {
    identity.ask = () =>
      new Promise((resolve) => {
        answer.current?.(false);
        answer.current = resolve;
        api.get<Me>('auth/me').then(
          (me) => setAsking({ provider: me.provider }),
          () => setAsking({ provider: null }),
        );
      });
    return () => {
      identity.ask = null;
    };
  }, []);
  if (!asking) return null;
  return asking.provider ? <WithProvider name={asking.provider} finish={finish} /> : <WithPassword finish={finish} />;
}

interface Ask {
  finish: (yes: boolean) => void;
}

function WithPassword({ finish }: Ask) {
  const [password, setPassword] = useState('');
  const { save, busy, fields } = useSave(() => api.post('auth/confirm', { password }), { refresh: [], then: () => finish(true) });
  return (
    <Dialog
      title="Confirm that it is you"
      open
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

function WithProvider({ name, finish }: Ask & { name: string }) {
  const provider = useProviderWindow(
    () => api.post<{ id: string; url: string }>('auth/sso/confirm'),
    (outcome) => outcome === 'ok' && finish(true),
  );
  return (
    <Dialog
      title="Confirm that it is you"
      open
      onOpenChange={(next) => !next && finish(false)}
      actions={
        <>
          <Button look="main" busy={provider.state === 'starting'} onClick={() => (provider.blocked ?? provider.open)()}>
            {provider.blocked ? 'Open the window' : provider.state === 'waiting' ? 'Start again' : `Sign in with ${name}`}
          </Button>
          <Button onClick={() => finish(false)}>Cancel</Button>
        </>
      }
    >
      <div>
        <p>This step needs a new sign-in with your company account, in case somebody else is at your computer. It happens in a small window, and this page stays as it is.</p>
        <p role="status" className={s.said}>{provider.blocked ? 'Your browser did not open the window by itself. Press the button to open it.' : provider.state === 'waiting' ? 'Waiting for you to sign in there.' : ''}</p>
        {provider.problem && <p role="alert" className={s.problem}>{provider.problem}</p>}
      </div>
    </Dialog>
  );
}
