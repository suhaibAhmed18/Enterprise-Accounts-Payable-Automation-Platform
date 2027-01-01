import type { Metadata } from 'next';
import { NewPassword } from '@/parts/new-password';

export const metadata: Metadata = { title: 'New password' };

export default function Page() {
  return <NewPassword />;
}
