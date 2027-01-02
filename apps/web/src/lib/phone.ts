'use client';
import { useEffect, useSyncExternalStore } from 'react';

const SMALL = '(max-width: 999px)';
/** Below this width a list and what opens from it are two pages. The same number stands in the styles. */
export const isSmall = (): boolean => window.matchMedia(SMALL).matches;

/** A short tap that can be felt, where the phone has one and its owner did not ask for less movement. */
export function feel(pattern: number | number[]): void {
  // Browsers only allow it after the first tap.
  if (navigator.userActivation?.hasBeenActive === false) return;
  if (window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate?.(pattern);
}

const listen = (change: () => void) => {
  window.addEventListener('online', change);
  window.addEventListener('offline', change);
  return () => { window.removeEventListener('online', change); window.removeEventListener('offline', change); };
};
export const useOnline = (): boolean => useSyncExternalStore(listen, () => navigator.onLine, () => true);

/** iPhones lay the keyboard over the page. This says how much of it is covered, so that buttons can stay above. */
export function useKeyboardSpace(): void {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const measure = () => document.documentElement.style.setProperty('--keyboard', `${Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))}px`);
    measure();
    view.addEventListener('resize', measure);
    view.addEventListener('scroll', measure);
    return () => { view.removeEventListener('resize', measure); view.removeEventListener('scroll', measure); };
  }, []);
}

/**
 * A ref for what follows a finger. Without it, a browser takes a quick move for the start of a scroll, and spends the next tap on stopping it.
 * React only listens passively, so this has to be its own listener.
 */
export function ownsTouch(el: HTMLElement | null) {
  const mine = (e: TouchEvent) => e.preventDefault();
  el?.addEventListener('touchmove', mine, { passive: false });
  return () => el?.removeEventListener('touchmove', mine);
}
