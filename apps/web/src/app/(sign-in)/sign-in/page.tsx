import type { Metadata } from 'next';
import { Suspense } from 'react';
import { waysToSignIn } from '@/lib/server';
import { SignInForm } from './form';

export const metadata: Metadata = { title: 'Sign in' };
// The buttons depend on what the administrator has switched on.
export const dynamic = 'force-dynamic';

export default async function SignIn() {
  const ways = await waysToSignIn();
  return (
    <Suspense>
      <SignInForm ways={ways} />
    </Suspense>
  );
}
