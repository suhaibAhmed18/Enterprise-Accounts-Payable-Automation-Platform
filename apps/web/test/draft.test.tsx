// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropDrafts, ownDrafts, useDraft } from '../src/lib/draft';
import { opened, remember } from '../src/lib/recent';

beforeEach(() => { sessionStorage.clear(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
const open = (key = 'invoice 1 v1') => renderHook(() => useDraft(key, () => ({ note: '' }))).result;
const later = () => act(() => { vi.advanceTimersByTime(300); });

describe('a draft', () => {
  it('is there again after a reload, and only then says so', () => {
    const first = open();
    expect(first.current.back).toBe(false);
    act(() => first.current.set({ note: 'call them' }));
    later();
    const again = open();
    expect(again.current).toMatchObject({ value: { note: 'call them' }, back: true });
  });
  it('is not kept when nobody typed anything', () => {
    open();
    later();
    expect(sessionStorage.length).toBe(0);
  });
  it('never lands on a newer version of the record', () => {
    const first = open('invoice 1 v1');
    act(() => first.current.set({ note: 'old' }));
    later();
    expect(open('invoice 1 v2').current).toMatchObject({ value: { note: '' }, back: false });
  });
  it('can be thrown away', () => {
    const first = open();
    act(() => first.current.set({ note: 'x' }));
    later();
    const again = open();
    act(() => again.current.again());
    expect(again.current).toMatchObject({ value: { note: '' }, back: false });
    later();
    expect(sessionStorage.length).toBe(0);
  });
  it('is gone when somebody signs out, together with what they opened last', () => {
    const first = open();
    act(() => first.current.set({ note: 'secret' }));
    later();
    remember({ id: 'a', label: 'Ironwood IW-3402' });
    sessionStorage.setItem('something else', 'stays');
    dropDrafts();
    expect(Object.keys(sessionStorage)).toEqual(['something else']);
    expect(opened()).toEqual([]);
  });
});

it('is not shown to the next person in the same tab', () => {
  ownDrafts('amy');
  const first = open();
  act(() => first.current.set({ note: 'of Amy' }));
  later();
  remember({ id: 'a', label: 'Ironwood IW-3402' });
  // The same person, after a reload.
  ownDrafts('amy');
  expect(open().current.value.note).toBe('of Amy');
  ownDrafts('tom');
  expect(open().current).toMatchObject({ value: { note: '' }, back: false });
  expect(opened()).toEqual([]);
});

it('remembers the last five invoices, each once, the newest first', () => {
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f', 'b']) remember({ id, label: id });
  expect(opened().map((o) => o.id)).toEqual(['b', 'f', 'e', 'd', 'c']);
});
