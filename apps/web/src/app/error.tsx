'use client';
import { Trouble } from '@/parts/trouble';
import { Button } from '@/ui';

/** Also shown when the API does not answer, for example for a moment during an update. */
export default function AppError() {
  return (
    <main id="content">
      <Trouble title="Apex AP does not answer.">
        <p>It may be starting again after an update, which takes a minute or two. Nothing that you saved is lost.</p>
        <Button look="main" onClick={() => location.reload()}>Try again</Button>
      </Trouble>
    </main>
  );
}
