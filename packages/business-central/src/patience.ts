import { BcError } from './errors.js';

/** Replaced in tests, so that they do not have to sit out the waiting times. */
export interface Timing {
  wait(ms: number): Promise<void>;
  now(): number;
}

export const realTiming: Timing = {
  wait: (ms) => new Promise((done) => setTimeout(done, ms)),
  now: () => Date.now(),
};

const ATTEMPTS = 4;
/** When Business Central asks for more than this, the caller's own queue is the better place to wait. */
const LONGEST_WAIT_MS = 60_000;

/** Grows with each attempt. The random half keeps many callers from coming back at the same moment. */
export function backoff(attempt: number): number {
  const full = Math.min(500 * 2 ** (attempt - 1), 30_000);
  return full / 2 + Math.random() * (full / 2);
}

export const waitsTooLong = (error: BcError): boolean => (error.waitMs ?? 0) > LONGEST_WAIT_MS;

/** Repeats work for as long as its error allows it. */
export async function patiently<T>(
  timing: Timing,
  work: () => Promise<T>,
  mayRepeat: (error: BcError) => boolean = (error) => error.retry,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof BcError) || !mayRepeat(error) || attempt === ATTEMPTS || waitsTooLong(error)) throw error;
      await timing.wait(error.waitMs ?? backoff(attempt));
    }
  }
}
