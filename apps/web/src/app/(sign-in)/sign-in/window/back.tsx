'use client';
import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { announce, type Outcome, sayInWindow } from '@/lib/provider-window';
import { Button } from '@/ui';

export function Back() {
  const query = useSearchParams();
  const attempt = query.get('attempt') ?? '';
  const outcome = (query.get('outcome') ?? 'failed') as Outcome;
  useEffect(() => {
    announce({ attempt, outcome });
    window.close();
  }, [attempt, outcome]);
  // Only seen when the browser does not let a page close its window.
  return (
    <>
      <h1>{outcome === 'ok' ? 'Done' : 'That did not work'}</h1>
      <p role="status">{sayInWindow(outcome) ?? 'Close this window and go on where you were.'}</p>
      <Button onClick={() => window.close()}>Close this window</Button>
    </>
  );
}
