import path from 'node:path';
import type { NextConfig } from 'next';

const root = path.join(import.meta.dirname, '../..');
// On a customer's server the proxy in front sends /api to the API. Without one, on a developer's computer, Next.js does it.
const api = process.env.NODE_ENV === 'development' ? (process.env.API_URL ?? 'http://127.0.0.1:4630') : process.env.API_REWRITE;

const config: NextConfig = {
  output: 'standalone',
  // The workspace root, so that Next.js does not look for it in the folders above.
  turbopack: { root },
  outputFileTracingRoot: root,
  poweredByHeader: false,
  rewrites: async () => (api ? [{ source: '/api/:path*', destination: `${api}/api/:path*` }] : []),
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        { key: 'x-content-type-options', value: 'nosniff' },
        { key: 'x-frame-options', value: 'DENY' },
        { key: 'referrer-policy', value: 'no-referrer' },
        { key: 'permissions-policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        { key: 'cross-origin-opener-policy', value: 'same-origin' },
      ],
    },
  ],
};

export default config;
