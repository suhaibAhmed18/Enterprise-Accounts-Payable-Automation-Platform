import type { MetadataRoute } from 'next';

/** Lets people put it on the home screen of their phone, where it opens without the bars of the browser. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Apex AP',
    short_name: 'Apex AP',
    description: 'Every supplier invoice, who has it, and what happens next.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#1c36c9',
    theme_color: '#1c36c9',
    icons: [
      { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/512-masked.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
