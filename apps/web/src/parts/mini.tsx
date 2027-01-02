'use client';
import { useEffect, useRef, useState } from 'react';
import s from './mini.module.css';

/** On a phone the large title scrolls away, and a small one takes its place. Put it right behind the large one. */
export function Mini({ title }: { title: string }) {
  const at = useRef<HTMLSpanElement>(null);
  const [small, setSmall] = useState(false);
  useEffect(() => {
    if (!at.current) return;
    const watch = new IntersectionObserver(([e]) => setSmall(!e!.isIntersecting && e!.boundingClientRect.top < 0));
    watch.observe(at.current);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <span ref={at} className={s.at} data-behind-title="" />
      {/* A press brings the top back, like the clock of an iPhone does. */}
      <div className={`${s.mini} lit`} data-on={small} aria-hidden="true" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>{title}</div>
    </>
  );
}
