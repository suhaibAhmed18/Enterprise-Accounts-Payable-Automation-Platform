import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type CacheProvider, generateServiceProviderMetadata, type Profile, SAML, SamlStatusError, ValidateInResponseTo } from '@node-saml/node-saml';
import { DOMParser } from '@xmldom/xmldom';
import type { Config } from '../../core/config.js';
import { Database } from '../../core/db.js';
import { CONFIG } from '../../core/tokens.js';
import { fromSaml, type Proven } from './identity.js';
import { addresses, type ProviderRow, type SamlSettings, settingsOf, SKEW_SECONDS } from './provider.js';
import { type Reason, Refusal } from './reasons.js';

const BEARER = 'urn:oasis:names:tc:SAML:2.0:cm:bearer';
// SHA-1 can be forged, and HMAC would take our copy of the public certificate for a secret.
const STRONG = new Set([
  'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
  'http://www.w3.org/2001/04/xmldsig-more#rsa-sha512',
  'http://www.w3.org/2007/05/xmldsig-more#sha256-rsa-MGF1',
  'http://www.w3.org/2001/04/xmlenc#sha256',
  'http://www.w3.org/2001/04/xmlenc#sha512',
]);

/** One element of the assertion as node-saml reads it, after the signature was checked. */
interface Part {
  $?: Record<string, string>;
  _?: string;
  [child: string]: unknown;
}
const parts = (of: Part | undefined, name: string) => (of?.[name] ?? []) as Part[];

@Injectable()
export class Saml {
  constructor(
    private readonly db: Database,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  private build(p: ProviderRow, requestId: string, startedAt: Date, again = false): SAML {
    const s = settingsOf<SamlSettings>(p);
    const at = addresses(this.config.APP_URL);
    // Knows exactly one request, the one of this attempt. That it is used once is made sure where the attempt is taken.
    const request = async (id: string | null) => (id === requestId ? startedAt.toISOString() : null);
    const cacheProvider: CacheProvider = {
      saveAsync: async (_, value) => ({ value, createdAt: Date.now() }),
      getAsync: request,
      removeAsync: request,
      consumeAsync: request,
      saveIfAbsentAsync: async (key, _, until) => {
        const keyHash = createHash('sha256').update(`${p.id} ${key}`).digest();
        return (await this.db.k.insertInto('samlAssertions').values({ keyHash, expiresAt: new Date(until) }).onConflict((c) => c.doNothing()).returning('keyHash').executeTakeFirst()) !== undefined;
      },
    };
    return new SAML({
      issuer: at.metadata,
      audience: at.metadata,
      callbackUrl: at.answer,
      entryPoint: s.signInUrl,
      idpIssuer: s.entityId,
      // All of them count, so that a new certificate can be added before the provider starts to use it.
      idpCert: s.certificates,
      wantAssertionsSigned: true,
      // Entra signs only the assertion, unless somebody changes that.
      wantAuthnResponseSigned: false,
      validateInResponseTo: ValidateInResponseTo.always,
      rejectReplayedAssertions: true,
      acceptedClockSkewMs: SKEW_SECONDS * 1000,
      forceAuthn: again,
      // How somebody signs in is for the provider to decide. Asking for a password would lock out everybody with a key.
      disableRequestedAuthnContext: true,
      identifierFormat: null,
      generateUniqueId: () => requestId,
      cacheProvider,
    });
  }

  async begin(p: ProviderRow, state: string, again: boolean): Promise<{ url: string; kept: string }> {
    // XML does not allow an id that starts with a digit.
    const requestId = `_${createHash('sha256').update(`request ${state}`).digest('hex')}`;
    return { url: await this.build(p, requestId, new Date(), again).getAuthorizeUrlAsync(state, {}), kept: requestId };
  }

  async finish(p: ProviderRow, answer: string, requestId: string, startedAt: Date): Promise<Proven> {
    const at = addresses(this.config.APP_URL);
    look(Buffer.from(answer, 'base64').toString('utf8'), at.answer);
    const { profile } = await this.build(p, requestId, startedAt).validatePostResponseAsync({ SAMLResponse: answer });
    if (!profile) throw new Refusal('format');
    return this.read(p, profile, at.answer, requestId);
  }

  /** Reads only what the signature covers. */
  private read(p: ProviderRow, profile: Profile, here: string, requestId: string): Proven {
    const s = settingsOf<SamlSettings>(p);
    const a = (profile.getAssertion!() as { Assertion: Part }).Assertion;
    const subject = parts(a, 'Subject')[0];
    const names = parts(subject, 'NameID');
    // node-saml only warns when nobody was told to bring the assertion to us. One and the same confirmation has to fit in everything.
    const forUs = parts(subject, 'SubjectConfirmation').some((c) => {
      const d = parts(c, 'SubjectConfirmationData')[0]?.$;
      return c.$?.Method === BEARER && d?.Recipient === here && d.InResponseTo === requestId && Date.parse(d.NotOnOrAfter ?? '') + SKEW_SECONDS * 1000 > Date.now();
    });
    if (!forUs) throw new Refusal('address');
    if (names.length !== 1 || typeof names[0]!._ !== 'string') throw new Refusal('subject');

    const attributes: Record<string, string[]> = Object.create(null);
    for (const x of parts(a, 'AttributeStatement').flatMap((st) => parts(st, 'Attribute')))
      if (x.$?.Name) (attributes[x.$.Name] ??= []).push(...parts(x, 'AttributeValue').map((v) => v._).filter((v) => typeof v === 'string'));
    const nameId = { value: names[0]!._, format: names[0]!.$?.Format ?? null };
    const signedIn = parts(a, 'AuthnStatement')[0]?.$;
    const first = (...of: string[]) => of.map((n) => attributes[n]?.[0]).find((v) => v);
    return {
      ...fromSaml(s.entityId, nameId, attributes, s.emailFrom),
      issuer: s.entityId,
      name: first('http://schemas.microsoft.com/identity/claims/displayname', 'displayName', 'name', 'cn', 'urn:oid:2.16.840.1.113730.3.1.241') ?? null,
      at: dateOf(signedIn?.AuthnInstant),
      until: dateOf(signedIn?.SessionNotOnOrAfter),
      claims: [['NameID', nameId.value], ...(nameId.format ? [['NameID format', nameId.format] as [string, string]] : []), ...Object.entries(attributes).map(([k, v]) => [k, v.join(', ')] as [string, string])],
    };
  }

  /** What a provider needs to know about us. Nothing in it is secret. */
  metadata(): string {
    const at = addresses(this.config.APP_URL);
    return generateServiceProviderMetadata({ issuer: at.metadata, callbackUrl: at.answer, wantAssertionsSigned: true, identifierFormat: null });
  }
}

const dateOf = (text: string | undefined) => {
  const at = new Date(text ?? Number.NaN);
  return Number.isNaN(at.getTime()) ? null : at;
};

/** Before anything is believed: what no honest provider sends, and what attacks are made of. */
function look(xml: string, here: string): void {
  // A document type (external files, bombs), a comment inside a name, or a CDATA section. Parsers disagree about all three.
  if (xml.length > 400_000 || xml.includes('<!') || /<\?(?!xml\s)/.test(xml)) throw new Refusal('format');
  const fail = () => { throw new Refusal('format'); };
  const root = new DOMParser({ errorHandler: { warning: fail, error: fail, fatalError: fail } }).parseFromString(xml, 'text/xml')?.documentElement;
  if (!root || root.localName !== 'Response') throw new Refusal('format');
  const all = (name: string) => Array.from(root.getElementsByTagNameNS('*', name));
  if (all('EncryptedAssertion').length) throw new Refusal('encrypted');
  const assertions = all('Assertion');
  // One assertion, and nowhere else than where it belongs. Signature wrapping needs a second one.
  if (assertions.length > 1 || (assertions[0] && assertions[0].parentNode !== root)) throw new Refusal('format');
  for (const x of [...all('SignatureMethod'), ...all('DigestMethod')]) if (!STRONG.has(x.getAttribute('Algorithm') ?? '')) throw new Refusal('weak');
  const to = root.getAttribute('Destination');
  if (to && to !== here) throw new Refusal('address');
}

/** node-saml quotes the answer in its errors, so only a word of ours leaves this file. */
export function whySamlNot(err: unknown): Reason | null {
  if (!(err instanceof Error)) return null;
  const m = err.message;
  if (err instanceof SamlStatusError) return /AuthnFailed|RequestDenied/.test(err.xmlStatus) ? 'canceled' : 'refused';
  if (m.includes('has already been received')) return 'replayed';
  if (/signature/i.test(m)) return 'signature';
  if (/InResponseTo/.test(m)) return 'mismatch';
  if (/audience/i.test(m)) return 'audience';
  if (/issuer/i.test(m)) return 'issuer';
  if (/expired|not yet valid|valid subject confirmation/.test(m)) return 'time';
  return /^(Missing|Unable|Unknown|Cannot|Expected|Error parsing|The assertion)/.test(m) ? 'format' : null;
}
