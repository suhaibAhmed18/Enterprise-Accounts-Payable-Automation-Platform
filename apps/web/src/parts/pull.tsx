'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Check, RefreshCw } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { feel } from '@/lib/phone';
import s from './pull.module.css';

const FAR = 76;
/** Pulling the page down loads it again. The further it is pulled, the harder it gets, and the block fills up. */
export function Pull({ area }: { area: RefObject<HTMLElement | null> }) {
  const client = useQueryClient();
  const box = useRef<HTMLDivElement>(null);
  const [is, setIs] = useState<'idle' | 'ready' | 'busy' | 'done'>('idle');
  useEffect(() => {
    const el = area.current;
    if (!el || !window.matchMedia('(pointer: coarse)').matches) return;
    let from: { x: number; y: number } | null = null;
    let way = 0;
    let busy = false;
    const put = (px: number, free = false) => { way = px; box.current?.style.setProperty('--pull', `${px}px`); box.current?.style.setProperty('--full', String(Math.min(1, px / FAR))); if (box.current) box.current.dataset.free = String(free); };
    const start = (e: TouchEvent) => {
      // Only from the very top, and not inside something that scrolls or opens by itself.
      const inside = (e.target as HTMLElement).closest('[role="region"], [role="dialog"], [class*="bar"], input, textarea');
      from = !busy && window.scrollY <= 0 && e.touches.length === 1 && !inside ? { x: e.touches[0]!.clientX, y: e.touches[0]!.clientY } : null;
    };
    const move = (e: TouchEvent) => {
      if (!from) return;
      const down = e.touches[0]!.clientY - from.y;
      if (Math.abs(e.touches[0]!.clientX - from.x) > Math.abs(down) || down < 0) { if (way === 0) from = null; else put(0, true); return; }
      const before = way >= FAR;
      put(down / (1 + down / 260));
      if (way >= FAR !== before) { feel(8); setIs(way >= FAR ? 'ready' : 'idle'); }
      if (e.cancelable && down > 6) e.preventDefault();
    };
    const end = () => {
      if (!from) return;
      from = null;
      if (way < FAR) { put(0, true); setIs('idle'); return; }
      busy = true;
      setIs('busy');
      put(FAR, true);
      void Promise.all([client.invalidateQueries(), new Promise((r) => setTimeout(r, 450))]).then(() => { setIs('done'); feel(12); setTimeout(() => { put(0, true); setIs('idle'); busy = false; }, 420); });
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => { el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end); };
  }, [area, client]);
  return (
    <div ref={box} className={s.pull} data-is={is}>
      <span aria-hidden="true">{is === 'done' ? <Check size={22} strokeWidth={3} /> : <RefreshCw size={20} />}</span>
      <p className="hidden-text" role="status">{is === 'busy' ? 'Loading again' : is === 'done' ? 'Up to date' : ''}</p>
    </div>
  );
}
