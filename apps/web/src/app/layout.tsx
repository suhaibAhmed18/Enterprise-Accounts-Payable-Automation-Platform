import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/red-hat-text';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Messages } from '@/ui';
import './globals.css';

export const metadata: Metadata = { title: { default: 'Apex AP', template: '%s, Apex AP' } };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Messages>{children}</Messages>
      </body>
    </html>
  );
}
