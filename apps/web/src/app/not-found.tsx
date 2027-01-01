import type { Metadata } from 'next';
import Link from 'next/link';
import { Trouble } from '@/parts/trouble';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main id="content">
      <Trouble title="There is no page here.">
        <p>The address may have a typing mistake, or the page has moved.</p>
        <Link href="/">Go to the start page</Link>
      </Trouble>
    </main>
  );
}
