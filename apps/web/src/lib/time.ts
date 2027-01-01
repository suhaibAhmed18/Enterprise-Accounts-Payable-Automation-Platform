'use client';
import { useSession } from './session';

const LOOKS = {
  /** Jan 7, 2027, 9:12 AM */
  short: { dateStyle: 'medium', timeStyle: 'short' },
  /** With seconds and the name of the time zone, for the audit trail. */
  exact: { dateStyle: 'long', timeStyle: 'long' },
  day: { dateStyle: 'medium' },
} as const;

/** Times as they are where the organization works, so that two people who talk about 9:12 mean the same moment. */
export function useTime() {
  const { me } = useSession();
  return (at: string, look: keyof typeof LOOKS = 'short') => new Date(at).toLocaleString('en-US', { ...LOOKS[look], timeZone: me.timeZone });
}

/** "3 days", "6 hours", "just now". */
export function sayAge(since: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - new Date(since).getTime()) / 60_000));
  const say = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (minutes < 2) return 'a moment';
  if (minutes < 60) return say(minutes, 'minute');
  if (minutes < 48 * 60) return minutes < 24 * 60 ? say(Math.floor(minutes / 60), 'hour') : say(1, 'day');
  return say(Math.floor(minutes / 1440), 'day');
}
