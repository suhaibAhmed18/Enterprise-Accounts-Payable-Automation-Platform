import type { Metadata } from 'next';
import { Gallery } from './gallery';

export const metadata: Metadata = { title: 'Controls' };

export default function Controls() {
  return <Gallery />;
}
