// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';
import { FormDialog } from '@/parts/form';
import { TextField } from '@/ui/field';

afterEach(cleanup);

function Two() {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <FormDialog title="Two fields" main="Save" busy={false} fields={sent ? { ...(a ? {} : { a: 'Enter A.' }), ...(b ? {} : { b: 'Enter B.' }) } : {}} onSend={() => setSent(true)} onClose={() => {}}>
      <TextField label="A" value={a} onChange={setA} error={sent && !a ? 'Enter A.' : undefined} />
      <TextField label="B" value={b} onChange={setB} error={sent && !b ? 'Enter B.' : undefined} />
    </FormDialog>
  );
}

it('goes to the first wrong field after sending, and then leaves the cursor alone', async () => {
  const user = userEvent.setup();
  render(<Two />);
  await user.click(screen.getByRole('button', { name: 'Save' }));
  expect(document.activeElement).toBe(screen.getByLabelText('A'));
  await user.click(screen.getByLabelText('B'));
  await user.keyboard('bolts');
  expect((screen.getByLabelText('B') as HTMLInputElement).value).toBe('bolts');
});
