import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Gallery } from './gallery';

export const metadata: Metadata = { title: 'Controls' };

export const dynamic = 'force-dynamic';

/** For people who build the product. An installation does not show it. */
export default function Controls() {
  if (process.env.NODE_ENV === 'production' && process.env.SHOW_CONTROLS !== 'true') notFound();
  return <Gallery />;
}
