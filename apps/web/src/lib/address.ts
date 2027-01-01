'use client';
import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';

/** State that stands in the address, so that a link shows somebody else the same list, and going back does too. */
export function useAddress(name: string, initial: string): [string, (value: string) => void] {
  const there = useSearchParams().get(name) ?? initial;
  const [value, setValue] = useState(there);
  const [seen, setSeen] = useState(there);
  const wrote = useRef(0);
  // The address changed from outside, for example by a press on the menu. What we wrote ourselves arrives a moment later and is old by then.
  if (there !== seen) {
    setSeen(there);
    // eslint-disable-next-line react-hooks/refs, react-hooks/purity
    if (there !== value && Date.now() - wrote.current > 700) setValue(there);
  }
  const set = (next: string) => {
    setValue(next);
    wrote.current = Date.now();
    const q = new URLSearchParams(location.search);
    if (next === initial || !next) q.delete(name);
    else q.set(name, next);
    const text = q.toString();
    history.replaceState(history.state, '', text ? `?${text}` : location.pathname);
  };
  return [value, set];
}
