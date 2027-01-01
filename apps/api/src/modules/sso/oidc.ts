import { Inject, Injectable } from '@nestjs/common';
import * as client from 'openid-client';
import type { Config } from '../../core/config.js';
import { Vault } from '../../core/crypto.js';
import { Problem } from '../../core/problem.js';
import { Reach } from '../../core/reach.js';
import { CONFIG } from '../../core/tokens.js';
import { type Claims, fromEntra, fromOpenId, type Proven } from './identity.js';
import { addresses, type EntraSettings, issuerOf, type OpenIdSettings, type ProviderRow, providerSecret, settingsOf, SKEW_SECONDS } from './provider.js';
import { type Reason, Refusal } from './reasons.js';

/** What we keep while somebody is at the provider. */
interface Kept {
  nonce: string;
  verifier: string;
}
const HOUR = 3_600_000;
/** Numbers that only matter to the machines. */
const NOISE = new Set(['aio', 'at_hash', 'c_hash', 'exp', 'iat', 'nbf', 'nonce', 'rh', 'sid', 'uti', 'jti', 'ver']);

@Injectable()
export class OpenId {
  readonly #known = new Map<string, { version: number; until: number; config: client.Configuration }>();

  constructor(
    private readonly vault: Vault,
    private readonly reach: Reach,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Checks every address first, also those that the provider itself names, because our server calls them. */
  private readonly fetch: client.CustomFetch = async (url, options) => {
    await this.reach.url(url, 'issuer');
    return fetch(url, options as RequestInit);
  };

  private async connect(p: ProviderRow): Promise<client.Configuration> {
    const known = this.#known.get(p.id);
    if (known && known.version === p.version && known.until > Date.now()) return known.config;
    const s = settingsOf<EntraSettings | OpenIdSettings>(p);
    const issuer = issuerOf(s);
    const secret = this.vault.open(p.secret!, providerSecret(p.id));
    const auth: client.ClientAuth = (as, c, body, headers) =>
      (as.token_endpoint_auth_methods_supported?.includes('client_secret_post') ? client.ClientSecretPost(secret) : client.ClientSecretBasic(secret))(as, c, body, headers);
    const config = await client.discovery(new URL(issuer), s.clientId, { [client.clockTolerance]: SKEW_SECONDS }, auth, {
      [client.customFetch]: this.fetch,
      timeout: 10,
      execute: [
        // Without this the library trusts the connection and never looks at the signature of the ID token.
        client.enableNonRepudiationChecks,
        ...(this.config.ALLOW_PRIVATE_HOSTS ? [client.allowInsecureRequests] : []),
      ],
    });
    this.#known.set(p.id, { version: p.version, until: Date.now() + HOUR, config });
    return config;
  }

  /** The address to send the browser to, and what to keep until it is back. */
  async begin(p: ProviderRow, state: string, again: boolean): Promise<{ url: string; kept: string }> {
    const config = await this.connect(p);
    const verifier = client.randomPKCECodeVerifier();
    const nonce = client.randomNonce();
    const url = client.buildAuthorizationUrl(config, {
      redirect_uri: addresses(this.config.APP_URL).redirect,
      scope: 'openid profile email',
      state,
      nonce,
      code_challenge: await client.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      // Entra answers max_age=0 with a token that is already too old. There the time comes from the optional claim auth_time.
      ...(again ? { prompt: 'login', ...(settingsOf<EntraSettings | OpenIdSettings>(p).service === 'entra' ? {} : { max_age: '0' }) } : {}),
    });
    await this.reach.url(url.href, 'issuer');
    return { url: url.href, kept: JSON.stringify({ nonce, verifier } satisfies Kept) };
  }

  /** `query` is what stands behind the question mark of our redirect address. */
  async finish(p: ProviderRow, query: string, state: string, kept: string): Promise<Proven> {
    const { nonce, verifier } = JSON.parse(kept) as Kept;
    const config = await this.connect(p);
    const back = new URL(addresses(this.config.APP_URL).redirect);
    back.search = query;
    // Checks the state, the issuer, the audience, the times, the nonce and the signature.
    const tokens = await client.authorizationCodeGrant(config, back, { expectedState: state, expectedNonce: nonce, pkceCodeVerifier: verifier, idTokenExpected: true });
    const claims = tokens.claims() as Claims;
    const s = settingsOf<EntraSettings | OpenIdSettings>(p);
    // The library lets every directory of Microsoft in when the description of the provider is the one for all of them.
    if (claims.iss !== config.serverMetadata().issuer || (s.service === 'entra' && claims.iss !== issuerOf(s))) throw new Refusal('issuer');
    let about = claims;
    if (s.service === 'openid' && claims.email_verified === undefined && config.serverMetadata().userinfo_endpoint)
      // Some providers, such as Okta, keep the address out of the ID token. Both halves have to come from the same answer.
      about = (await client.fetchUserInfo(config, tokens.access_token, String(claims.sub))) as Claims;
    const who = s.service === 'entra' ? fromEntra(claims, s.tenantId) : fromOpenId(claims, about);
    return {
      ...who,
      issuer: String(claims.iss),
      name: typeof (claims.name ?? about.name) === 'string' ? String(claims.name ?? about.name) : null,
      at: typeof claims.auth_time === 'number' ? new Date(claims.auth_time * 1000) : null,
      until: null,
      claims: Object.entries({ ...about, ...claims }).filter(([k]) => !NOISE.has(k)).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]),
    };
  }
}

/** The library puts tokens and claims into its errors, so only a word of ours leaves this file. */
export function whyNot(err: unknown): Reason | null {
  if (err instanceof client.AuthorizationResponseError) return err.error === 'access_denied' ? 'canceled' : 'refused';
  if (err instanceof client.WWWAuthenticateChallengeError) return 'secret';
  if (err instanceof client.ResponseBodyError) return ['invalid_client', 'unauthorized_client'].includes(err.error) ? 'secret' : err.error === 'invalid_grant' ? 'late' : 'refused';
  const { code, cause } = err as { code?: string; cause?: { cause?: { claim?: string } } };
  const fromLibrary = err instanceof client.ClientError || err instanceof Problem || (err instanceof TypeError && (code !== undefined || err.message === 'fetch failed'));
  if (!fromLibrary) return null;
  switch (code) {
    case 'OAUTH_JWT_TIMESTAMP_CHECK_FAILED': return 'time';
    case 'OAUTH_JWT_CLAIM_COMPARISON_FAILED': return ({ iss: 'issuer', aud: 'audience', azp: 'audience' } as const)[cause?.cause?.claim ?? ''] ?? 'mismatch';
    case 'OAUTH_JSON_ATTRIBUTE_COMPARISON_FAILED': return 'issuer';
    case 'OAUTH_KEY_SELECTION_FAILED':
    case 'OAUTH_UNSUPPORTED_OPERATION':
    case 'OAUTH_INVALID_RESPONSE': return 'signature';
    default: return 'unreachable';
  }
}
