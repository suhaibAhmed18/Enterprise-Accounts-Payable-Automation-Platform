import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Back } from './back';

export const metadata: Metadata = { title: 'Back from your company account' };

/** Where the small window ends up after the provider. It tells the page that opened it, and closes. */
export default function Page() {
  return (
    <Suspense>
      <Back />
    </Suspense>
  );
}
