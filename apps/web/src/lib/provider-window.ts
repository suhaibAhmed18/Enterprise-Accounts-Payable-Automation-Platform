'use client';
import { useEffect, useRef, useState } from 'react';
import { ApiError } from './api';

/** How it went at the provider. More than this nobody learns here. An administrator finds the reason in the audit trail. */
export type Outcome = 'ok' | 'canceled' | 'late' | 'nobody' | 'no_time' | 'failed';
const WORDS: Record<Exclude<Outcome, 'ok'>, string> = {
  canceled: 'The sign-in was canceled. You can start again.',
  late: 'That took too long, or the page was opened twice. Start again.',
  nobody: 'Your company account works, but it does not open anything in Apex AP. Ask your administrator to add you.',
  no_time: 'Your company account did not ask you to sign in again, so this step cannot be confirmed. Tell your administrator.',
  failed: 'Signing in with your company account did not work. Try again, or tell your administrator.',
};
export const sayOutcome = (outcome: string | null): string | null => (outcome && outcome !== 'ok' ? (Object.hasOwn(WORDS, outcome) ? WORDS[outcome as keyof typeof WORDS] : WORDS.failed) : null);

/** In the small window somebody confirms who they are, so "nobody" means that they used another account. */
export const sayInWindow = (outcome: string | null): string | null => (outcome === 'nobody' ? 'That was another account than the one you work with here. Use the same one.' : sayOutcome(outcome));

const CHANNEL = 'apex-provider-window';
interface Arrival {
  attempt: string;
  outcome: Outcome;
}
/**
 * The small window tells the page that it is done. Our pages are cut off from every window of another website, and the small one was
 * at the provider in between, so it cannot talk to its opener. A channel reaches only pages with exactly our address.
 */
export const announce = (arrival: Arrival) => {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(arrival);
  channel.close();
};

/** Opens the page of the provider in a small window and waits for it, while this page stays as it is. */
export function useProviderWindow(start: () => Promise<{ id: string; url: string }>, back: (outcome: Outcome, attempt: string) => void) {
  const [state, setState] = useState<'idle' | 'starting' | 'waiting'>('idle');
  const [blocked, setBlocked] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const channel = useRef<BroadcastChannel>(null);
  const stop = () => {
    channel.current?.close();
    channel.current = null;
  };
  useEffect(() => stop, []);

  const show = (url: string) => {
    const opened = window.open(url, '', 'popup,width=560,height=760');
    setBlocked(opened ? undefined : url);
    setState('waiting');
  };
  return {
    state,
    problem,
    /** The browser did not open the window by itself, so the person has to press once more. */
    blocked: blocked === undefined ? undefined : () => show(blocked),
    reset: () => {
      stop();
      setState('idle');
      setBlocked(undefined);
      setProblem(undefined);
    },
    open: async () => {
      stop();
      setProblem(undefined);
      setState('starting');
      try {
        const { id, url } = await start();
        channel.current = new BroadcastChannel(CHANNEL);
        channel.current.onmessage = ({ origin, data }: MessageEvent<Arrival>) => {
          if (origin !== location.origin || data?.attempt !== id) return;
          stop();
          setState('idle');
          setProblem(sayInWindow(data.outcome) ?? undefined);
          back(data.outcome, id);
        };
        show(url);
      } catch (err) {
        setState('idle');
        // They closed "Confirm that it is you" themselves, so nothing needs explaining.
        if (!(err instanceof ApiError && err.code === 'confirm')) setProblem(err instanceof ApiError ? err.message : sayOutcome('failed')!);
      }
    },
  };
}
