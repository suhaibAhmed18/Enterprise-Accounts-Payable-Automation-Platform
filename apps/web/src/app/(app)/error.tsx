'use client';
import { Trouble } from '@/parts/trouble';
import { Button } from '@/ui';

/** One page broke. The menu beside it still works. */
export default function PageError() {
  return (
    <Trouble title="This page stopped working.">
      <p>Nothing that you saved is lost. Try it again. If it happens again, tell the person who looks after Apex AP what you did just before.</p>
      <Button look="main" onClick={() => location.reload()}>Try again</Button>
    </Trouble>
  );
}
