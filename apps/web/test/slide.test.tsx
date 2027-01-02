// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Slide } from '@/ui';

const done = vi.fn();
let slide: HTMLElement;
beforeEach(() => {
  vi.useFakeTimers();
  done.mockReset();
  render(<Slide onDone={done}>Slide to approve</Slide>);
  slide = screen.getByRole('button');
  Object.defineProperty(slide, 'clientWidth', { value: 362 });
  slide.setPointerCapture = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });
const at = (clientX: number) => ({ clientX, button: 0, pointerId: 1 });

it('approves when the finger leaves at the end, not before', () => {
  fireEvent.pointerDown(slide, at(30));
  fireEvent.pointerMove(slide, at(330));
  expect(done).not.toHaveBeenCalled();
  fireEvent.pointerUp(slide, at(330));
  expect(done).toHaveBeenCalledOnce();
});

it('does nothing when one slides back, stops early, or the system takes the finger away', () => {
  fireEvent.pointerDown(slide, at(30));
  fireEvent.pointerMove(slide, at(330));
  fireEvent.pointerMove(slide, at(120));
  fireEvent.pointerUp(slide, at(120));
  fireEvent.pointerDown(slide, at(30));
  fireEvent.pointerMove(slide, at(330));
  fireEvent.pointerCancel(slide, at(330));
  fireEvent.pointerUp(slide, at(330));
  expect(done).not.toHaveBeenCalled();
});

it('also takes a long press, for hands that cannot drag', () => {
  fireEvent.pointerDown(slide, at(30));
  act(() => void vi.advanceTimersByTime(1500));
  expect(done).not.toHaveBeenCalled();
  fireEvent.pointerUp(slide, at(30));
  expect(done).toHaveBeenCalledOnce();
});

it('claims the movement of the finger, so that the browser does not scroll with it and lose the next tap', () => {
  expect(fireEvent.touchMove(slide)).toBe(false);
});
