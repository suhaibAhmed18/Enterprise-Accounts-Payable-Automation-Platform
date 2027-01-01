'use client';
import { create } from 'qrcode';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useSave } from '@/lib/save';
import s from '@/app/(sign-in)/sign-in.module.css';
import { Button, Checkbox, TextField } from '@/ui';

/** The picture for the authenticator app, drawn here, so that the secret never goes to another website. */
function Qr({ text }: { text: string }) {
  const { modules } = create(text, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  let path = '';
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (modules.get(y, x)) path += `M${x + 3} ${y + 3}h1v1h-1z`;
  return (
    <svg className={s.qr} viewBox={`0 0 ${n + 6} ${n + 6}`} role="img" aria-label="Picture to scan with your authenticator app" shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${n + 6}v${n + 6}H0z`} />
      <path fill="#0c1440" d={path} />
    </svg>
  );
}

/** Scan, type the first code, keep the recovery codes. */
export function CodesSetup({ onDone }: { onDone: () => void }) {
  const [setup, setSetup] = useState<{ secret: string; link: string }>();
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[]>();
  const [kept, setKept] = useState(false);
  const start = useSave(() => api.post<{ secret: string; link: string }>('auth/codes/start'), { then: setSetup, refresh: [] });
  const finish = useSave(() => api.post<{ recoveryCodes: string[] }>('auth/codes/finish', { code }), { then: (r) => setCodes(r.recoveryCodes), refresh: [] });

  if (codes)
    return (
      <>
        <p>
          <b>Keep these recovery codes in a safe place.</b> Each one signs you in once when you do not have your phone. They are not shown again.
        </p>
        <ul className={s.codes}>
          {codes.map((c) => (
            <li key={c}>
              {c.slice(0, 5)} {c.slice(5)}
            </li>
          ))}
        </ul>
        <Button onClick={() => void navigator.clipboard.writeText(codes.join('\n'))}>Copy the codes</Button>
        <Checkbox label="I have saved these codes" checked={kept} onChange={setKept} />
        <Button look="main" disabled={!kept} onClick={onDone}>
          Finish
        </Button>
      </>
    );
  if (!setup)
    return (
      <Button look="main" busy={start.busy} onClick={() => void start.save()}>
        Set up codes
      </Button>
    );
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void finish.save();
      }}
    >
      <p>Scan this picture with an authenticator app, such as Microsoft Authenticator or Google Authenticator.</p>
      <Qr text={setup.link} />
      <p>
        Or type this key into the app: <span className={s.secret}>{setup.secret.match(/.{1,4}/g)!.join(' ')}</span>
      </p>
      <TextField label="Code that the app shows" value={code} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" error={finish.fields.code} />
      <Button look="main" type="submit" busy={finish.busy}>
        Turn on codes
      </Button>
    </form>
  );
}
