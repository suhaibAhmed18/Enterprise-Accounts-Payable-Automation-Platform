'use client';
import { useSyncExternalStore } from 'react';

export const LOOKS = { light: 'Light', dark: 'Dark', auto: 'Like my device' } as const;
export type Look = keyof typeof LOOKS;
export const isLook = (v: unknown): v is Look => typeof v === 'string' && v in LOOKS;

/** Where the last press was, so that the new look can spread from there. */
let press: { x: number; y: number } | null = null;
if (typeof window !== 'undefined') window.addEventListener('pointerdown', (e) => { press = { x: e.clientX, y: e.clientY }; }, { passive: true, capture: true });

const listeners = new Set<() => void>();
const now = (): Look => { const v = document.documentElement.dataset.look; return isLook(v) ? v : 'light'; };
export const useLook = (): Look => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, now, () => 'light');
export const isDark = (look: Look): boolean => look === 'dark' || (look === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);

/** Kept in a cookie, so that the server already sends the right colors and nothing flashes. */
export function setLook(look: Look): void {
  const change = () => {
    document.documentElement.dataset.look = look;
    document.cookie = `look=${look}; path=/; max-age=31536000; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
    for (const f of listeners) f();
  };
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || isDark(look) === isDark(now()) || !('startViewTransition' in document)) return change();
  const { x, y } = press ?? { x: innerWidth / 2, y: innerHeight / 2 };
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  void document.startViewTransition(change).ready.then(() => document.documentElement.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${far}px at ${x}px ${y}px)`] }, { duration: 460, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)', pseudoElement: '::view-transition-new(root)' }), () => {});
}
