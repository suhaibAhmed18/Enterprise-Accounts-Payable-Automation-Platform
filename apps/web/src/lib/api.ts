// Every call to the server goes through here.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Set by the dialog "Confirm it is you". Resolves to false when the person closes it. */
export const identity: { ask: (() => Promise<boolean>) | null } = { ask: null };

async function call<T>(method: string, path: string, body?: unknown, second = false): Promise<T> {
  const form = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(`/api/${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'x-apex': '1', ...(body !== undefined && !form ? { 'content-type': 'application/json' } : {}) },
      body: body === undefined ? undefined : form ? body : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'offline', 'The server cannot be reached. Check your connection and try again.');
  }
  if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
  const { error } = (await res.json().catch(() => ({}))) as { error?: { code: string; message: string; fields?: Record<string, string> } };
  const problem = new ApiError(res.status, error?.code ?? 'fault', error?.message ?? 'Something went wrong. Try again in a moment.', error?.fields);
  if (problem.code === 'confirm' && !second && identity.ask && (await identity.ask())) return call(method, path, body, true);
  const here = location.pathname + location.search;
  if (problem.code === 'sign_in' && !here.startsWith('/sign-in')) location.assign(`/sign-in?next=${encodeURIComponent(here)}`);
  if (problem.code === 'code') location.assign('/sign-in/code');
  if (problem.code === 'set_up_codes') location.assign('/sign-in/set-up-codes');
  throw problem;
}

export const api = {
  get: <T>(path: string) => call<T>('GET', path),
  post: <T = void>(path: string, body: unknown = {}) => call<T>('POST', path, body),
  put: <T = void>(path: string, body: unknown = {}) => call<T>('PUT', path, body),
  delete: <T = void>(path: string) => call<T>('DELETE', path),
};

/** "?page=2&search=rack" out of an object, without the empty ones. */
export const query = (values: Record<string, string | number | boolean | null | undefined>): string => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v !== null && v !== undefined && v !== '') q.set(k, String(v));
  const text = q.toString();
  return text ? `?${text}` : '';
};
/** Where to go after signing in. Only ever a page of ours. Browsers drop a tab from an address, so "/", a tab and "/evil.com" would lead away. */
export const safeNext = (next: string | null): string => (next && /^\/(?![/\\])[\x21-\x7e]*$/.test(next) && !next.startsWith('/sign-in') ? next : '/');
