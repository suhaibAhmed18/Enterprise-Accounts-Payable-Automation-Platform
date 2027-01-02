'use client';
import { type PointerEvent, useRef, useState } from 'react';
import { feel, ownsTouch } from '@/lib/phone';

/** Moves a row with the pointer. The others make room while it is on its way. The arrows beside it do the same with the keyboard. */
export function useReorder(onMove: (from: number, to: number) => void) {
  const drag = useRef<{ from: number; to: number; y: number; rows: { el: HTMLElement; top: number; height: number }[] } | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const clear = () => { for (const { el } of drag.current?.rows ?? []) { el.style.translate = ''; el.style.transition = ''; } };
  const place = (d: NonNullable<typeof drag.current>, way: number) => {
    const own = d.rows[d.from]!;
    const middle = own.top + own.height / 2 + way;
    let to = d.rows.findIndex((r) => middle < r.top + r.height);
    if (to < 0) to = d.rows.length - 1;
    if (to !== d.to) feel(6);
    d.to = to;
    d.rows.forEach((r, i) => {
      if (i === d.from) { r.el.style.translate = `0 ${way}px`; return; }
      r.el.style.transition = 'translate 0.18s cubic-bezier(0.2, 0.8, 0.2, 1)';
      const aside = i > d.from && i <= to ? -own.height - 3 : i < d.from && i >= to ? own.height + 3 : 0;
      r.el.style.translate = aside ? `0 ${aside}px` : '';
    });
  };
  return {
    held,
    handle: (index: number) => ({
      ref: ownsTouch,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const list = e.currentTarget.closest('ol');
        if (e.button !== 0 || !list) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { from: index, to: index, y: e.clientY + window.scrollY, rows: ([...list.children] as HTMLElement[]).map((el) => { const r = el.getBoundingClientRect(); return { el, top: r.top + window.scrollY, height: r.height }; }) };
        setHeld(index);
        feel(10);
      },
      onPointerMove: (e: PointerEvent<HTMLElement>) => {
        const d = drag.current;
        if (!d) return;
        // Near the edge of the screen the page comes along.
        if (e.clientY < 90) window.scrollBy(0, -10);
        else if (e.clientY > innerHeight - 110) window.scrollBy(0, 10);
        place(d, e.clientY + window.scrollY - d.y);
      },
      onPointerUp: () => { const d = drag.current; if (!d) return; clear(); drag.current = null; setHeld(null); if (d.to !== d.from) onMove(d.from, d.to); },
      onPointerCancel: () => { clear(); drag.current = null; setHeld(null); },
    }),
  };
}
