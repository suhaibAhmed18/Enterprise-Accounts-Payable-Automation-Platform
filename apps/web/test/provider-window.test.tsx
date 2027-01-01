// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { announce, sayInWindow, sayOutcome, useProviderWindow } from '@/lib/provider-window';

/** Reaches every other channel with the same name, as the browser does, and lets a test pretend to be another address. */
let from = '';
const open = new Set<FakeChannel>();
class FakeChannel {
  onmessage: ((e: { origin: string; data: unknown }) => void) | null = null;
  constructor(readonly name: string) { open.add(this); }
  postMessage(data: unknown) { for (const c of open) if (c !== this && c.name === this.name) c.onmessage?.({ origin: from, data }); }
  close() { open.delete(this); }
}
beforeEach(() => { from = location.origin; vi.stubGlobal('BroadcastChannel', FakeChannel); });
afterEach(() => { vi.unstubAllGlobals(); open.clear(); });

const setUp = async (opens: unknown) => {
  const show = vi.fn(() => opens);
  vi.stubGlobal('open', show);
  const back = vi.fn();
  const { result, unmount } = renderHook(() => useProviderWindow(async () => ({ id: 'a1', url: 'https://idp.test/sign-in' }), back));
  await act(() => result.current.open());
  return { show, back, result, unmount };
};

it('waits for its own attempt, and for nobody else', async () => {
  const { show, back, result } = await setUp({});
  expect(show).toHaveBeenCalledWith('https://idp.test/sign-in', '', expect.stringContaining('popup'));
  expect(result.current.state).toBe('waiting');
  act(() => announce({ attempt: 'another', outcome: 'ok' }));
  from = 'https://evil.test';
  act(() => announce({ attempt: 'a1', outcome: 'ok' }));
  expect(back).not.toHaveBeenCalled();
  from = location.origin;
  act(() => announce({ attempt: 'a1', outcome: 'ok' }));
  expect(back).toHaveBeenCalledExactlyOnceWith('ok', 'a1');
  expect([result.current.state, result.current.problem, open.size]).toEqual(['idle', undefined, 0]);
});

it('says in words what went wrong, and stops listening when the page goes away', async () => {
  const { result, unmount } = await setUp({});
  act(() => announce({ attempt: 'a1', outcome: 'canceled' }));
  expect(result.current.problem).toContain('canceled');
  await act(() => result.current.open());
  expect([result.current.problem, open.size]).toEqual([undefined, 1]);
  unmount();
  expect(open.size).toBe(0);
});

it('asks for one more press when the browser blocks the window', async () => {
  const { show, result } = await setUp(null);
  expect(result.current.blocked).toBeTypeOf('function');
  show.mockReturnValue({});
  act(() => result.current.blocked!());
  expect(result.current.blocked).toBeUndefined();
  expect(show).toHaveBeenCalledTimes(2);
});

it('never shows a word from the address', () => {
  expect(sayOutcome('<b>Call 555-0100</b>')).toBe(sayOutcome('failed'));
  expect(sayOutcome('constructor')).toBe(sayOutcome('failed'));
  expect([sayOutcome('ok'), sayOutcome(null), sayInWindow('ok')]).toEqual([null, null, null]);
  expect(sayInWindow('nobody')).toContain('another account');
});
