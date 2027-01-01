import '@fontsource-variable/red-hat-display';
import '@fontsource-variable/red-hat-text';
import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import type { ReactNode } from 'react';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = { title: { default: 'Apex AP', template: '%s, Apex AP' }, robots: { index: false, follow: false }, appleWebApp: { capable: true, title: 'Apex AP', statusBarStyle: 'black-translucent' }, icons: { apple: '/icons/180.png' } };
/** The keyboard makes the page smaller instead of covering its buttons. */
export const viewport: Viewport = { themeColor: '#1c36c9', viewportFit: 'cover', interactiveWidget: 'resizes-content' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  const look = (await cookies()).get('look')?.value;
  return (
    <html lang="en" data-look={look === 'dark' || look === 'auto' ? look : 'light'}>
      <body>
        <Providers nonce={nonce}>{children}</Providers>
      </body>
    </html>
  );
}
