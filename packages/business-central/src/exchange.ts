import { BcError } from './errors.js';

export interface Answer {
  status: number;
  headers: Headers;
  text: string;
}

const firstCause = (error: unknown): string => {
  const { cause, name } = error as { cause?: { code?: unknown }; name?: string };
  return typeof cause?.code === 'string' ? cause.code : (name ?? 'unknown');
};

/** One request. Throws only when there is no complete answer, and never repeats what was sent. */
export async function exchange(
  send: typeof fetch,
  url: URL,
  request: RequestInit,
  timeoutMs: number,
): Promise<Answer> {
  try {
    // A redirect would take the sign-in and the invoice to an address that nobody entered.
    const response = await send(url, { ...request, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
    return { status: response.status, headers: response.headers, text: await response.text() };
  } catch (error) {
    const cause = firstCause(error);
    const message =
      cause === 'TimeoutError'
        ? `${url.host} did not answer within ${Math.round(timeoutMs / 1000)} seconds. Apex AP tries again later.`
        : `${url.host} can not be reached. Check the internet connection of the server and the firewall.`;
    throw new BcError('unreachable', message, { details: { cause } });
  }
}

/** Retry-After is either a number of seconds or a date. */
export function retryAfterMs(headers: Headers, now: number): number | undefined {
  const value = headers.get('retry-after')?.trim();
  if (!value) return undefined;
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now;
  return Number.isNaN(ms) ? undefined : Math.max(ms, 0);
}
