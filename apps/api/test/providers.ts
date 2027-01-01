// A small OpenID Connect provider and a small SAML provider with real keys, and a browser that keeps cookies like a real one.
import { createHash, generateKeyPairSync, type KeyObject, randomBytes, randomUUID, sign } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inflateRawSync } from 'node:zlib';
import { exportJWK, SignJWT, UnsecuredJWT } from 'jose';
import { SignedXml } from 'xml-crypto';
import type { Client, World } from './world.js';

export const APP = 'http://localhost:4620';

// ------------------------------------------------ the browser
export class Browser {
  readonly jar = new Map<string, string>();
  readonly ip = `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.9`;
  constructor(private readonly w: World, from?: Client) {
    if (from?.cookie) this.jar.set(...(from.cookie.split('=') as [string, string]));
  }
  /** `foreign`: another website makes the browser do it. Our cookies are SameSite=Lax, so they stay at home unless it is a link. */
  async send(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown, { foreign = false, headers = {} as Record<string, string> } = {}) {
    const path = url.startsWith(APP) ? url.slice(APP.length) : `/api/${url}`;
    const cookie = foreign && method !== 'GET' ? '' : [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await this.w.app.inject({
      method, url: path, remoteAddress: this.ip, payload: body as object,
      headers: { ...(foreign ? { origin: 'https://login.elsewhere.test', 'sec-fetch-site': 'cross-site' } : { 'x-apex': '1', origin: APP }), ...(cookie ? { cookie } : {}), ...headers },
    });
    for (const c of [res.headers['set-cookie'] ?? []].flat()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(c)!;
      if (value && !/expires=Thu, 01 Jan 1970/i.test(c)) this.jar.set(name!, value);
      else this.jar.delete(name!);
    }
    return { status: res.statusCode, body: res.headers['content-type']?.toString().includes('json') ? res.json() : res.body, to: res.headers.location?.toString() ?? '', headers: res.headers };
  }
  async ok(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) {
    const r = await this.send(method, url, body);
    if (r.status >= 300) throw new Error(`${method} ${url} answered ${r.status}: ${JSON.stringify(r.body)}`);
    return r.body;
  }
  start = async (providerId: string, next?: string): Promise<string> => (await this.ok('POST', 'auth/sso/start', { providerId, next })).url;
  /** Who is signed in here, or null. */
  async me() {
    const r = await this.send('GET', 'auth/me');
    return r.status === 200 ? r.body : null;
  }
  /** The page of a SAML provider posts its form, and our server sends the browser on. */
  async post(form: Record<string, string>) {
    const first = await this.send('POST', 'auth/sso/saml', new URLSearchParams(form).toString(), { foreign: true, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    return first.to.includes('/finish?') ? this.send('GET', first.to, undefined, { foreign: true }) : first;
  }
}

// ------------------------------------------------ OpenID Connect
export interface Tweak {
  claims?: Record<string, unknown>;
  /** How the token is signed: with another key that has the same name, not at all, or with the public key as a password. */
  sign?: 'stranger' | 'none' | 'hmac';
  header?: Record<string, unknown>;
  userinfo?: Record<string, unknown>;
}
export class FakeOpenId {
  readonly secret = `secret-${randomUUID()}`;
  readonly clientId: string = randomUUID();
  readonly key = generateKeyPairSync('rsa', { modulusLength: 2048 });
  readonly #stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
  readonly #codes = new Map<string, { asked: URLSearchParams; claims: Record<string, unknown>; tweak: Tweak }>();
  readonly #users = new Map<string, Record<string, unknown>>();
  #server!: Server;
  /** How often each address was called. */
  readonly calls: string[] = [];
  url = '';
  /** What the description of the provider says, when it lies. */
  lies: Record<string, unknown> = {};

  constructor(readonly path = '') {}
  get issuer() { return `${this.url}${this.path}`; }

  async listen(): Promise<this> {
    this.#server = createServer(async (req, res) => {
      const at = new URL(req.url!, this.url);
      this.calls.push(at.pathname);
      const say = (status: number, body: object) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
      if (at.pathname === `${this.path}/.well-known/openid-configuration`)
        return say(200, { issuer: this.issuer, authorization_endpoint: `${this.url}/authorize`, token_endpoint: `${this.url}/token`, jwks_uri: `${this.url}/keys`, userinfo_endpoint: `${this.url}/userinfo`, response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256', 'HS256', 'none'], token_endpoint_auth_methods_supported: ['client_secret_post'], ...this.lies });
      if (at.pathname === '/keys') return say(200, { keys: [{ ...(await exportJWK(this.key.publicKey)), kid: 'one', use: 'sig', alg: 'RS256' }] });
      if (at.pathname === '/userinfo') return say(200, this.#users.get(req.headers.authorization?.slice(7) ?? '') ?? {});
      if (at.pathname !== '/token') return say(404, {});
      let text = '';
      for await (const chunk of req) text += chunk;
      const body = new URLSearchParams(text);
      if (body.get('client_id') !== this.clientId || body.get('client_secret') !== this.secret) return say(401, { error: 'invalid_client', error_description: 'AADSTS7000215: Invalid client secret provided.' });
      const code = this.#codes.get(body.get('code') ?? '');
      this.#codes.delete(body.get('code') ?? '');
      const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url');
      if (!code || code.asked.get('code_challenge') !== challenge || code.asked.get('redirect_uri') !== body.get('redirect_uri')) return say(400, { error: 'invalid_grant' });
      const now = Math.floor(Date.now() / 1000);
      const claims: Record<string, unknown> = { iss: this.issuer, aud: this.clientId, iat: now, nbf: now, exp: now + 3600, nonce: code.asked.get('nonce'), ...code.claims, ...code.tweak.claims };
      const token = randomUUID();
      this.#users.set(token, { sub: code.claims.sub, ...code.tweak.userinfo });
      // A claim that is undefined is left out.
      say(200, { access_token: token, token_type: 'Bearer', expires_in: 3600, id_token: await this.#token(JSON.parse(JSON.stringify(claims)), code.tweak) });
    });
    await new Promise<void>((done) => this.#server.listen(0, '127.0.0.1', done));
    this.url = `http://127.0.0.1:${(this.#server.address() as AddressInfo).port}`;
    return this;
  }
  async #token(claims: Record<string, unknown>, { sign: how, header }: Tweak): Promise<string> {
    if (how === 'none') return new UnsecuredJWT(claims).encode();
    if (how === 'hmac') return new SignJWT(claims).setProtectedHeader({ alg: 'HS256', kid: 'one' }).sign(Buffer.from(this.key.publicKey.export({ type: 'spki', format: 'pem' })));
    return new SignJWT(claims).setProtectedHeader({ alg: 'RS256', kid: 'one', ...header }).sign(how === 'stranger' ? this.#stranger.privateKey : this.key.privateKey);
  }
  /** The person signs in at the provider. Returns the address that the browser is sent to. */
  signIn(url: string, claims: Record<string, unknown>, tweak: Tweak = {}): string {
    const asked = new URL(url).searchParams;
    if (asked.get('client_id') !== this.clientId || asked.get('code_challenge_method') !== 'S256') throw new Error(`The provider does not understand ${url}`);
    const code = randomUUID();
    this.#codes.set(code, { asked, claims: { ...(asked.has('prompt') || asked.has('max_age') ? { auth_time: Math.floor(Date.now() / 1000) } : {}), ...claims }, tweak });
    return `${asked.get('redirect_uri')}?${new URLSearchParams({ code, state: asked.get('state')! })}`;
  }
  stop() { this.#server.close(); this.#server.closeAllConnections(); }
}

/** Somebody in a directory of Microsoft Entra ID, as its tokens describe them when the optional claims are set up. */
export const member = (tid: string, name: string, address: string, more: Record<string, unknown> = {}) => ({ sub: randomBytes(20).toString('base64url'), oid: randomUUID(), tid, name, preferred_username: address, acct: 0, ver: '2.0', ...more });

// ------------------------------------------------ SAML
const RSA256 = 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
const C14N = 'http://www.w3.org/2001/10/xml-exc-c14n#';
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const utc = (ms: number) => new Date(ms).toISOString();

/** What the provider says about one sign-in. Every part can be wrong. */
export interface Said {
  nameId?: string;
  format?: string;
  attributes?: Record<string, string | string[]>;
  issuer?: string;
  audience?: string | null;
  recipient?: string | null;
  destination?: string | null;
  inResponseTo?: string | null;
  method?: string;
  from?: number;
  until?: number;
  signedInAt?: number | null;
  sessionUntil?: number;
  id?: string;
  /** Changes the text before it is signed. */
  before?: (xml: string) => string;
  sign?: boolean;
  signResponse?: boolean;
  key?: KeyObject;
  method2?: { signature?: string; digest?: string; hmac?: string };
}
export class FakeSaml {
  readonly entityId = `https://idp.test/${randomUUID()}`;
  readonly signInUrl = 'http://127.0.0.1:9/saml/sign-in';
  readonly key = generateKeyPairSync('rsa', { modulusLength: 2048 });
  readonly certificate = selfSigned(this.key, 'Northfield SAML');

  read(url: string) {
    const q = new URL(url).searchParams;
    const xml = inflateRawSync(Buffer.from(q.get('SAMLRequest')!, 'base64')).toString();
    return { xml, relay: q.get('RelayState')!, id: /\sID="([^"]+)"/.exec(xml)![1]!, acs: /AssertionConsumerServiceURL="([^"]+)"/.exec(xml)![1]!, sp: /<saml:Issuer[^>]*>([^<]+)</.exec(xml)![1]! };
  }
  assertion(asked: { id: string; acs: string; sp: string }, s: Said): string {
    const now = Date.now();
    const irt = s.inResponseTo === undefined ? asked.id : s.inResponseTo;
    const until = utc(s.until ?? now + 300_000);
    const to = s.recipient === undefined ? asked.acs : s.recipient;
    const audience = s.audience === undefined ? asked.sp : s.audience;
    const attributes = Object.entries(s.attributes ?? {}).map(([n, v]) => `<saml:Attribute Name="${esc(n)}">${[v].flat().map((x) => `<saml:AttributeValue>${esc(x)}</saml:AttributeValue>`).join('')}</saml:Attribute>`).join('');
    return `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${s.id ?? `_${randomUUID()}`}" Version="2.0" IssueInstant="${utc(now)}"><saml:Issuer>${esc(s.issuer ?? this.entityId)}</saml:Issuer><saml:Subject><saml:NameID Format="${s.format ?? 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent'}">${esc(s.nameId ?? randomUUID())}</saml:NameID><saml:SubjectConfirmation Method="${s.method ?? 'urn:oasis:names:tc:SAML:2.0:cm:bearer'}"><saml:SubjectConfirmationData NotOnOrAfter="${until}"${to ? ` Recipient="${to}"` : ''}${irt ? ` InResponseTo="${irt}"` : ''}/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${utc(s.from ?? now - 1000)}" NotOnOrAfter="${until}">${audience ? `<saml:AudienceRestriction><saml:Audience>${audience}</saml:Audience></saml:AudienceRestriction>` : ''}</saml:Conditions>${s.signedInAt === null ? '' : `<saml:AuthnStatement AuthnInstant="${utc(s.signedInAt ?? now)}"${s.sessionUntil ? ` SessionNotOnOrAfter="${utc(s.sessionUntil)}"` : ''}><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:Password</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement>`}${attributes ? `<saml:AttributeStatement>${attributes}</saml:AttributeStatement>` : ''}</saml:Assertion>`;
  }
  wrap(asked: { id: string; acs: string }, inner: string, s: Said = {}): string {
    const irt = s.inResponseTo === undefined ? asked.id : s.inResponseTo;
    const to = s.destination === undefined ? asked.acs : s.destination;
    return `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" ID="_${randomUUID()}" Version="2.0" IssueInstant="${utc(Date.now())}"${to ? ` Destination="${to}"` : ''}${irt ? ` InResponseTo="${irt}"` : ''}><saml:Issuer xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion">${esc(s.issuer ?? this.entityId)}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>${inner}</samlp:Response>`;
  }
  sign(xml: string, element: 'Assertion' | 'Response', s: Said = {}): string {
    const sig = new SignedXml({ privateKey: s.method2?.hmac ?? (s.key ?? this.key.privateKey).export({ type: 'pkcs8', format: 'pem' }), signatureAlgorithm: s.method2?.signature ?? RSA256, canonicalizationAlgorithm: C14N });
    if (s.method2?.hmac) sig.enableHMAC();
    sig.addReference({ xpath: `//*[local-name(.)='${element}']`, digestAlgorithm: s.method2?.digest ?? 'http://www.w3.org/2001/04/xmlenc#sha256', transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', C14N] });
    sig.computeSignature(xml, { location: { reference: `//*[local-name(.)='${element}']/*[local-name(.)='Issuer']`, action: 'after' } });
    return sig.getSignedXml();
  }
  /** The whole answer as text. */
  xml(url: string, s: Said = {}): string {
    const asked = this.read(url);
    let xml = this.assertion(asked, s);
    if (s.before) xml = s.before(xml);
    if (s.sign !== false) xml = this.sign(xml, 'Assertion', s);
    xml = this.wrap(asked, xml, s);
    return s.signResponse ? this.sign(xml, 'Response', s) : xml;
  }
  /** The form that the page of the provider posts. */
  form(url: string, s: Said | string = {}): { SAMLResponse: string; RelayState: string } {
    return { SAMLResponse: Buffer.from(typeof s === 'string' ? s : this.xml(url, s)).toString('base64'), RelayState: this.read(url).relay };
  }
}

/** A certificate for a key, written by hand, because Node.js can read them but not make them. */
export function selfSigned({ publicKey, privateKey }: { publicKey: KeyObject; privateKey: KeyObject }, name: string, days = 365): string {
  const tlv = (tag: number, ...of: Buffer[]) => {
    const body = Buffer.concat(of);
    const n = body.length;
    return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), body]);
  };
  const seq = (...of: Buffer[]) => tlv(0x30, ...of);
  const time = (ms: number) => tlv(0x17, Buffer.from(`${new Date(ms).toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`));
  const who = seq(tlv(0x31, seq(Buffer.from('0603550403', 'hex'), tlv(0x0c, Buffer.from(name)))));
  const how = seq(Buffer.from('06092a864886f70d01010b0500', 'hex'));
  const tbs = seq(tlv(0xa0, tlv(0x02, Buffer.from([2]))), tlv(0x02, Buffer.concat([Buffer.from([1]), randomBytes(8)])), how, who, seq(time(Date.now() - 86_400_000 * 2), time(Date.now() + 86_400_000 * days)), who, publicKey.export({ type: 'spki', format: 'der' }));
  const der = seq(tbs, how, tlv(0x03, Buffer.from([0]), sign('sha256', tbs, privateKey)));
  return `-----BEGIN CERTIFICATE-----\n${der.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----`;
}
