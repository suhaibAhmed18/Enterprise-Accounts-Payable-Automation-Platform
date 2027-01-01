import 'server-only';
import type { Me } from '@apex/shared';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

const API = process.env.API_URL ?? 'http://127.0.0.1:4630';

export interface Ways {
  providers: { id: string; name: string }[];
  /** False when only administrators may still use one. */
  passwords: boolean;
}
/** How people can sign in here. When the API does not answer, the form is shown, and says so when it is sent. */
export const waysToSignIn = async (): Promise<Ways> =>
  fetch(`${API}/api/auth/sso/ways`, { cache: 'no-store', headers: { 'x-forwarded-for': (await headers()).get('x-forwarded-for') ?? '' } })
    .then((res) => (res.ok ? (res.json() as Promise<Ways>) : Promise.reject(new Error(String(res.status)))))
    .catch(() => ({ providers: [], passwords: true }));

/** Asks the API who this is, before any page is shown. The API decides, this only saves a flash of an empty page. */
export async function whoIsIt(): Promise<Me> {
  const [jar, head] = await Promise.all([cookies(), headers()]);
  const next = encodeURIComponent(head.get('x-path') ?? '/');
  if (!jar.size) redirect(`/sign-in?next=${next}`);
  const res = await fetch(`${API}/api/auth/me`, {
    cache: 'no-store',
    headers: { cookie: jar.toString(), 'x-forwarded-for': head.get('x-forwarded-for') ?? '', 'user-agent': head.get('user-agent') ?? '' },
  });
  if (res.ok) {
    const me = (await res.json()) as Me;
    if (me.codesRequired && !me.codesOn && me.signedInWith === 'password') redirect('/sign-in/set-up-codes');
    return me;
  }
  const code = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
  if (code === 'code') redirect('/sign-in/code');
  if (res.status === 401) redirect(`/sign-in?next=${next}`);
  throw new Error(`The API answered ${res.status}`);
}
