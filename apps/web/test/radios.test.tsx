// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { Radios } from '@/ui/choice';

afterEach(cleanup);

it('gives every choice its own name', async () => {
  const change = vi.fn();
  render(<Radios label="Where?" options={[{ value: 'a', label: 'Here' }, { value: 'b', label: 'There', note: 'Far away' }, { value: 'c', label: 'Nowhere', disabled: true }]} value="a" onChange={change} />);
  expect(screen.getAllByRole('radio').map((r) => document.getElementById(r.getAttribute('aria-labelledby')!)?.textContent)).toEqual(['Here', 'ThereFar away', 'Nowhere']);
  await userEvent.click(screen.getByText('There'));
  await userEvent.click(screen.getByText('Nowhere'));
  expect(change).toHaveBeenCalledExactlyOnceWith('b');
});
