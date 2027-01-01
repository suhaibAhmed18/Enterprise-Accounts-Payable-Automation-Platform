import type { z } from 'zod';
import { BcError } from './errors.js';
import { exchange, retryAfterMs, type Answer } from './exchange.js';
import { patiently, type Timing } from './patience.js';
import { refusal } from './refusals.js';
import { readJson, SignIn, withSlash } from './sign-in.js';
import type { BcSettings } from './types.js';
import { page } from './schemas.js';

export interface Options {
  /** Sent as JSON, or as it is when it is bytes. */
  body?: Record<string, unknown> | Uint8Array;
  etag?: string;
  headers?: Record<string, string>;
}

const PAGE_SIZE = 1000;

/** All traffic to one environment of Business Central. */
export class Connection {
  readonly #settings: BcSettings;
  readonly #timing: Timing;
  readonly #signIn: SignIn;
  readonly #root: URL;

  constructor(settings: BcSettings, timing: Timing) {
    this.#settings = settings;
    this.#timing = timing;
    this.#signIn = new SignIn(settings, timing);
    this.#root = apiRoot(settings);
    requireSafe(this.#root);
    if (settings.loginUrl) requireSafe(new URL(settings.loginUrl));
  }

  /** Reading changes nothing, so it is repeated after every temporary error. */
  async read<T>(path: string, schema: z.ZodType<T>, options: Options = {}): Promise<T> {
    return this.#readFrom(new URL(path, this.#root), schema, options);
  }

  async *pages<T>(path: string, item: z.ZodType<T>, options: Options = {}): AsyncGenerator<T> {
    const schema = page(item);
    const headers = { ...options.headers, Prefer: `odata.maxpagesize=${PAGE_SIZE}` };
    const seen = new Set<string>();
    for (let url: URL | undefined = new URL(path, this.#root); url; ) {
      seen.add(url.href);
      const { value, '@odata.nextLink': next }: z.infer<typeof schema> = await this.#readFrom(url, schema, { ...options, headers });
      yield* value;
      url = next === undefined ? undefined : this.#follow(next, seen);
    }
  }

  /**
   * Changes something. Only repeated when Business Central turned it away unread. After any other trouble the
   * error says `lookAgain`, because a repeat could do the work twice.
   */
  async write(method: 'POST' | 'PATCH' | 'DELETE', path: string, options: Options = {}): Promise<unknown> {
    const url = new URL(path, this.#root);
    try {
      const answer = await patiently(this.#timing, () => this.#once(method, url, options), (error) => error.notTaken);
      return readJson(answer.text);
    } catch (error) {
      if (!(error instanceof BcError) || error.code !== 'unreachable') throw error;
      throw new BcError('unreachable', error.message, { lookAgain: 'unclear', ...(error.details ? { details: error.details } : {}) });
    }
  }

  async #readFrom<T>(url: URL, schema: z.ZodType<T>, options: Options): Promise<T> {
    const answer = await patiently(this.#timing, () => this.#once('GET', url, options));
    return understand(schema, readJson(answer.text), url);
  }

  async #once(method: string, url: URL, options: Options): Promise<Answer> {
    let token = await this.#signIn.token();
    let answer = await this.#exchange(method, url, options, token);
    if (answer.status === 401) {
      // A 401 comes before any work is done, so this is safe for writes too.
      this.#signIn.drop(token);
      token = await this.#signIn.token();
      answer = await this.#exchange(method, url, options, token);
    }
    if (answer.status >= 200 && answer.status < 300) return answer;
    throw refusal(answer.status, answer.text, method !== 'GET', retryAfterMs(answer.headers, this.#timing.now()));
  }

  #exchange(method: string, url: URL, options: Options, token: string): Promise<Answer> {
    const { body, etag } = options;
    const bytes = body instanceof Uint8Array;
    return exchange(
      this.#settings.fetch ?? fetch,
      url,
      {
        method,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          // The texts of errors are read by machine, see refusals.ts.
          'Accept-Language': 'en-US',
          ...(body ? { 'Content-Type': bytes ? 'application/octet-stream' : 'application/json' } : {}),
          ...(etag ? { 'If-Match': etag } : {}),
        },
        ...(body ? { body: bytes ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) } : {}),
      },
      this.#settings.timeoutMs ?? 60_000,
    );
  }

  /** The next page is asked for with our token, so it must be on the server that the administrator entered. */
  #follow(next: string, seen: Set<string>): URL {
    const url = URL.canParse(next, this.#root.href) ? new URL(next, this.#root) : undefined;
    if (url?.origin !== this.#root.origin) {
      throw new BcError('rejected', 'Business Central pointed to another server for the rest of a list. Apex AP stopped reading. Check the address of Business Central.');
    }
    if (seen.has(url.href)) {
      throw new BcError('rejected', 'Business Central sent the same part of a list twice. Apex AP stopped reading. Try again later.');
    }
    return url;
  }
}

function apiRoot({ apiUrl, tenantId, environment }: BcSettings): URL {
  const server = withSlash(apiUrl ?? 'https://api.businesscentral.dynamics.com');
  if (server.endsWith('/api/v2.0/')) return new URL(server);
  return new URL(`v2.0/${encodeURIComponent(tenantId)}/${encodeURIComponent(environment)}/api/v2.0/`, server);
}

/** The secret and the invoices only travel encrypted, except to this same computer. */
function requireSafe(url: URL): void {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new BcError('unreachable', `The address ${url.origin} must start with https.`, { retry: false });
  }
}

export function understand<T>(schema: z.ZodType<T>, data: unknown, url?: URL): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const where = result.error.issues[0]?.path.join('.') ?? '';
  throw new BcError('rejected', 'Business Central answered in a way that Apex AP does not understand. Send this message to support.', {
    details: { where, ...(url ? { address: url.pathname } : {}) },
  });
}
