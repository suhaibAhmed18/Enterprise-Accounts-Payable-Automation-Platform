'use client';
import { Check, ChevronsRight, Copy } from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { feel, ownsTouch } from '@/lib/phone';
import { Button, IconButton } from './button';
import s from './controls.module.css';
import { useMessages } from './toast';

/** Copies a text, and its icon turns into a tick. */
export function CopyButton({ value, label, short }: { value: string; /** What is copied, as in "Copy key". */ label: string; /** Only the icon, where the value stands right beside it. */ short?: boolean }) {
  const [done, setDone] = useState(false);
  const messages = useMessages();
  const back = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(back.current), []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      feel(12);
      setDone(true);
      clearTimeout(back.current);
      back.current = setTimeout(() => setDone(false), 2200);
    } catch {
      messages.failed('Your browser did not allow it. Select the text and copy it.');
    }
  };
  const icon = <span className={s.swap} data-done={done} aria-hidden="true"><Copy size={20} /><Check size={20} strokeWidth={3} /></span>;
  return (
    <>
      {short ? <IconButton look="quiet" label={done ? 'Copied' : label} icon={icon} onClick={() => void copy()} /> : <Button icon={icon} onClick={() => void copy()}>{done ? 'Copied' : label}</Button>}
      <span className="hidden-text" role="status">{done && 'Copied'}</span>
    </>
  );
}

const HOLD = 900;
/** For what cannot be undone. Whoever lets go early has done nothing. */
export function HoldButton({ children, calm, onDone }: { children: string; /** In the color of going on, when nothing is lost by it. */ calm?: boolean; onDone: () => void }) {
  const [held, setHeld] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const ended = useRef(0);
  const begin = () => {
    if (held) return;
    setHeld(true);
    timer.current = setTimeout(() => { setHeld(false); ended.current = Date.now(); feel(20); onDone(); }, HOLD);
  };
  const stop = () => { clearTimeout(timer.current); if (held) ended.current = Date.now(); setHeld(false); };
  useEffect(() => () => clearTimeout(timer.current), []);
  const key = (e: KeyboardEvent) => e.key === 'Enter' || e.key === ' ';
  return (
    <button
      type="button"
      className={`${s.button} ${s.hold} ${calm ? s.calm : ''}`}
      data-held={held}
      style={{ '--hold': `${HOLD}ms` } as CSSProperties}
      onPointerDown={(e) => { if (e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); begin(); } }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => { if (key(e)) { e.preventDefault(); if (!e.repeat) begin(); } }}
      onKeyUp={(e) => { if (key(e)) { e.preventDefault(); stop(); } }}
      onBlur={stop}
      // A screen reader presses without holding. It has read out what happens, so one press is enough there.
      onClick={(e) => { if (e.detail === 0 && Date.now() - ended.current > 400) onDone(); }}
    >
      {children}
    </button>
  );
}

/**
 * For a finger: slide the block to the end, or keep it pressed, and let go. Shorter than that, and nothing happens.
 * It counts when the finger leaves: until then one can still slide back.
 */
export function Slide({ children, busy, onDone }: { children: string; busy?: boolean; onDone: () => void }) {
  const box = useRef<HTMLButtonElement>(null);
  const from = useRef<{ x: number; room: number; held?: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const gone = useRef(false);
  const [free, setFree] = useState(true);
  const [there, setThere] = useState(false);
  const put = (way: number, room: number) => { box.current?.style.setProperty('--way', `${way}px`); box.current?.style.setProperty('--part', String(room ? way / room : 0)); };
  useEffect(() => () => clearTimeout(timer.current), []);
  // It did not work out, for example because somebody else was faster: the block goes back.
  const [was, setWas] = useState(busy);
  if (was !== busy) { setWas(busy); if (!busy) { setThere(false); setFree(true); } }
  useEffect(() => { if (!there && !from.current) { gone.current = false; put(0, 1); } }, [there]);
  useEffect(() => ownsTouch(box.current), []);
  const finish = (room: number) => {
    if (gone.current) return;
    gone.current = true;
    clearTimeout(timer.current);
    from.current = null;
    setFree(true);
    setThere(true);
    put(room, room);
    onDone();
  };
  const reach = (yes: boolean) => { if (yes && !there) feel(20); setThere(yes); };
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (busy || e.button !== 0) return;
    const room = e.currentTarget.clientWidth - 62;
    e.currentTarget.setPointerCapture(e.pointerId);
    from.current = { x: e.clientX, room };
    setFree(false);
    // Not every hand can drag, so keeping it pressed works too.
    timer.current = setTimeout(() => { if (!from.current) return; from.current.held = true; setFree(true); put(room, room); reach(true); }, 1400);
  };
  const move = (e: PointerEvent) => {
    if (!from.current || from.current.held) return;
    const way = Math.min(from.current.room, Math.max(0, e.clientX - from.current.x));
    if (way > 8) clearTimeout(timer.current);
    put(way, from.current.room);
    reach(way >= from.current.room * 0.94);
  };
  const back = () => { clearTimeout(timer.current); if (!from.current) return; from.current = null; setFree(true); setThere(false); put(0, 1); };
  const up = () => (from.current && there ? finish(from.current.room) : back());
  return (
    <button ref={box} type="button" className={s.slide} data-free={free} aria-busy={busy || undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={back} onContextMenu={(e) => e.preventDefault()} onClick={(e) => { if (e.detail === 0 && !busy) finish(e.currentTarget.clientWidth - 62); }}>
      <i aria-hidden="true">{there ? <Check size={26} strokeWidth={3} /> : <ChevronsRight size={26} />}</i>
      <span>{children}</span>
    </button>
  );
}
