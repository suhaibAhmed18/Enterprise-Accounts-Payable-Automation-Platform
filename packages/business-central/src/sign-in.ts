import { z } from 'zod';
import { BcError } from './errors.js';
import { exchange, retryAfterMs } from './exchange.js';
import { parseExact } from './json.js';
import { patiently, type Timing } from './patience.js';
import type { BcSettings } from './types.js';

const tokenAnswer = z.object({ access_token: z.string().min(1), expires_in: z.coerce.number().positive() });
const refusalAnswer = z.object({ error_description: z.string() });

const SCOPE = 'https://api.businesscentral.dynamics.com/.default';
const RENEW_EARLY_MS = 5 * 60_000;

/** What Microsoft's most common refusals mean for the administrator. */
const reasons: [RegExp, string][] = [
  [/AADSTS7000222/, 'The client secret has expired. Create a new one in Microsoft Entra and enter it in Apex AP.'],
  [/AADSTS7000215/, 'The client secret is wrong. Enter the value of the secret, not its ID.'],
  [/AADSTS700016/, 'Microsoft Entra does not know this client ID. Check the client ID and the tenant ID.'],
  [/AADSTS90002|AADSTS900023/, 'Microsoft Entra does not know this tenant ID. Check it.'],
];

/** Signs in with client credentials and keeps the token until shortly before it ends. */
export class SignIn {
  readonly #settings: BcSettings;
  readonly #timing: Timing;
  #token?: { value: string; until: number };
  #pending?: Promise<string>;

  constructor(settings: BcSettings, timing: Timing) {
    this.#settings = settings;
    this.#timing = timing;
  }

  async token(): Promise<string> {
    if (this.#token && this.#timing.now() < this.#token.until) return this.#token.value;
    // Many calls can need a token at once. They all wait for the same request.
    this.#pending ??= patiently(this.#timing, () => this.#request()).finally(() => {
      this.#pending = undefined;
    });
    return this.#pending;
  }

  /** Call this after a 401. A token that another call has renewed meanwhile stays. */
  drop(value: string): void {
    if (this.#token?.value === value) this.#token = undefined;
  }

  async #request(): Promise<string> {
    const { tenantId, clientId, clientSecret, loginUrl, timeoutMs } = this.#settings;
    const url = new URL(
      `${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
      withSlash(loginUrl ?? 'https://login.microsoftonline.com'),
    );
    const answer = await exchange(
      this.#settings.fetch ?? fetch,
      url,
      {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: clientId,
          client_secret: clientSecret,
          scope: SCOPE,
        }),
      },
      timeoutMs ?? 60_000,
    );
    if (answer.status !== 200) throw this.#refused(answer.status, answer.headers, answer.text);

    const token = tokenAnswer.safeParse(readJson(answer.text));
    if (!token.success) {
      throw new BcError('sign_in', `${url.host} answered the sign-in in a way that Apex AP does not understand. Check the login address.`);
    }
    const lifeMs = token.data.expires_in * 1000;
    this.#token = {
      value: token.data.access_token,
      until: this.#timing.now() + lifeMs - Math.min(RENEW_EARLY_MS, lifeMs / 10),
    };
    return this.#token.value;
  }

  #refused(status: number, headers: Headers, text: string): BcError {
    if (status === 429 || status >= 500) {
      const waitMs = retryAfterMs(headers, this.#timing.now());
      return new BcError('busy', 'The sign-in service of Microsoft is busy. Apex AP tries again later.', {
        ...(waitMs === undefined ? {} : { waitMs }),
        details: { status: String(status) },
      });
    }
    const refusal = refusalAnswer.safeParse(readJson(text));
    const said = refusal.success ? refusal.data.error_description : '';
    const reason = reasons.find(([pattern]) => pattern.test(said))?.[1];
    return new BcError(
      'sign_in',
      `Microsoft refused the sign-in. ${reason ?? 'Check the tenant ID, the client ID and the client secret.'}`,
      // Only the code of the error: the description can repeat what was sent.
      { details: { status: String(status), error: /AADSTS\d+/.exec(said)?.[0] ?? 'unknown' } },
    );
  }
}

export const withSlash = (url: string): string => (url.endsWith('/') ? url : `${url}/`);

export function readJson(text: string): unknown {
  try {
    return parseExact(text);
  } catch {
    return undefined;
  }
}
