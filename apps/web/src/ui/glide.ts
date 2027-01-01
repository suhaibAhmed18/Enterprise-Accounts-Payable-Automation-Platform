'use client';
import { type RefObject, useLayoutEffect, useRef } from 'react';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Measures the chosen one of several blocks, so that a mark can slide to it. */
export function useMark(box: RefObject<HTMLElement | null>, chosen: string): void {
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>(chosen);
      el.style.setProperty('--mark-left', on ? `${on.offsetLeft}px` : '0px');
      el.style.setProperty('--mark-right', on ? `${el.clientWidth - on.offsetLeft - on.offsetWidth}px` : '100%');
      el.style.setProperty('--mark-top', on ? `${on.offsetTop}px` : '0px');
      el.style.setProperty('--mark-height', on ? `${on.offsetHeight}px` : '0px');
    };
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  });
}

/** When something leaves a list or changes its place, the others glide to where they belong. Each child needs a `data-id`. */
export function useGlide(list: RefObject<HTMLElement | null>): void {
  const places = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    // Measured against the list itself, so that scrolling in between does not count as moving.
    const top = box.getBoundingClientRect().top;
    const items = ([...box.children] as HTMLElement[]).filter((el) => el.dataset.id);
    const now = new Map(items.map((el) => [el.dataset.id!, el.getBoundingClientRect().top - top]));
    const old = places.current;
    if (old.size && [...old.keys()].join() !== [...now.keys()].join() && !still()) {
      for (const el of items) {
        const before = old.get(el.dataset.id!);
        if (before === undefined) { el.animate({ opacity: [0, 1] }, { duration: 200 }); continue; }
        const way = before - now.get(el.dataset.id!)!;
        if (Math.abs(way) > 1) el.animate({ translate: [`0 ${way}px`, '0 0'] }, { duration: 260, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
      }
    }
    places.current = now;
  });
}
