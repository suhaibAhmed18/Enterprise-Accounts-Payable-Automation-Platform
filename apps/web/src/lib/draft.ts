'use client';
import { useEffect, useRef, useState } from 'react';

const PREFIX = 'draft ';
/** Called when somebody signs out. The next person at this computer finds nothing. */
export const dropDrafts = (): void => { for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k); };

/** What is kept belongs to one person. When somebody else signs in, in the same tab, the rest goes. */
export function ownDrafts(person: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (sessionStorage.getItem(`${PREFIX}owner`) === person) return;
    dropDrafts();
    sessionStorage.setItem(`${PREFIX}owner`, person);
  } catch { /* Nothing can be kept then, so nothing has to go. */ }
}

/**
 * State that survives a reload, a closed dialog and a lost session, in this tab only. Nothing is sent to the server before somebody
 * saves it. The key holds the version of the record, so an old draft never lands on a newer one.
 */
export function useDraft<T>(key: string, initial: () => T): { value: T; set: (next: T | ((now: T) => T)) => void; /** It was there from before. */ back: boolean; drop: () => void; again: () => void } {
  const name = PREFIX + key;
  const [first] = useState(() => { try { const kept = sessionStorage.getItem(name); return kept ? { value: JSON.parse(kept) as T, back: true } : { value: initial(), back: false }; } catch { return { value: initial(), back: false }; } });
  const [value, setValue] = useState(first.value);
  const [back, setBack] = useState(first.back);
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) return;
    const t = setTimeout(() => { try { sessionStorage.setItem(name, JSON.stringify(value)); } catch { /* A full or forbidden store only means that nothing is kept. */ } }, 250);
    return () => clearTimeout(t);
  }, [name, value]);
  const drop = () => { touched.current = false; sessionStorage.removeItem(name); setBack(false); };
  return { value, back, drop, set: (next) => { touched.current = true; setValue(next); }, again: () => { drop(); setValue(initial()); } };
}
