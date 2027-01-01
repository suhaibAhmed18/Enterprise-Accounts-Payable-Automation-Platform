'use client';
import { neverGenerateCode } from '@apex/shared';
import { CSPProvider } from '@base-ui/react/csp-provider';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { ApiError } from '@/lib/api';
import { ConfirmIdentity } from '@/parts/confirm-identity';
import { Messages } from '@/ui';

neverGenerateCode();

export function Providers({ nonce, children }: { nonce?: string; children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 15_000,
            // Asking again helps when the server was away for a moment, not when it said no.
            retry: (count, err) => count < 2 && (!(err instanceof ApiError) || err.status === 0 || err.status >= 500),
          },
        },
      }),
  );
  return (
    <CSPProvider nonce={nonce} disableStyleElements>
      <QueryClientProvider client={client}>
        <Messages>
          {children}
          <ConfirmIdentity />
        </Messages>
      </QueryClientProvider>
    </CSPProvider>
  );
}
