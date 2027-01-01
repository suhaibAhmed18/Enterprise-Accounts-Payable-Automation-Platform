// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { MultiSelect, SearchSelect } from '@/ui/select';

afterEach(cleanup);
const options = ['Bluewater', 'Cascade'].map((label) => ({ value: label, label }));

it('keeps what was chosen when somebody presses Escape', async () => {
  const many = vi.fn();
  const one = vi.fn();
  render(
    <>
      <MultiSelect label="Many" options={options} value={['Bluewater', 'Cascade']} onChange={many} />
      <SearchSelect label="One" options={options} value="Cascade" onChange={one} />
    </>,
  );
  for (const name of ['Many', 'One']) {
    screen.getByRole('combobox', { name }).focus();
    await userEvent.keyboard('{Escape}{Escape}');
  }
  expect(many).not.toHaveBeenCalled();
  expect(one).not.toHaveBeenCalled();
});

it('still removes a choice on purpose', async () => {
  const many = vi.fn();
  render(<MultiSelect label="Many" options={options} value={['Bluewater', 'Cascade']} onChange={many} />);
  await userEvent.click(screen.getByLabelText('Remove Bluewater'));
  expect(many).toHaveBeenCalledWith(['Cascade']);
});
