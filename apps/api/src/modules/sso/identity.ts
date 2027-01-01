import { email } from '@apex/shared';
import { SKEW_SECONDS } from './provider.js';
import { type Reason, Refusal } from './reasons.js';

/** What a provider has proven about the person who just signed in there. */
export interface Proven {
  issuer: string;
  /** Stays the same for as long as the account exists, and is never given to somebody else. */
  subject: string;
  /** An email address that the provider vouches for, or why there is none. Only used for the very first sign-in. */
  address: string | null;
  doubt: Reason | null;
  name: string | null;
  /** When they last showed a password or a key over there. */
  at: Date | null;
  /** When the provider wants the session to end. */
  until: Date | null;
  /** What came back, for an administrator who tests. */
  claims: [name: string, value: string][];
}
type Who = Pick<Proven, 'subject' | 'address' | 'doubt'>;
/** A moment in the past. One that is still to come would count as "just now" for ever. */
export const moment = (ms: number): Date | null => (ms > 0 && ms <= Date.now() + SKEW_SECONDS * 1000 ? new Date(ms) : null);
export type Claims = Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GOOGLE = 'https://accounts.google.com';
const isYes = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true';
const vouched = (v: unknown): Pick<Who, 'address' | 'doubt'> => {
  const address = email.safeParse(v);
  return address.success ? { address: address.data, doubt: null } : { address: null, doubt: 'unvouched' };
};
const domainOf = (address: string) => address.slice(address.lastIndexOf('@') + 1);
/** Exactly this domain. A subdomain can belong to somebody else. */
export const isAllowed = (address: string, domains: readonly string[]) => domains.includes(domainOf(address));

/** Control characters have no place in an id, and PostgreSQL cannot store all of them. */
export function lasting(subject: unknown): string {
  if (typeof subject !== 'string' || !subject.trim() || subject.length > 500 || /[\u0000-\u001f\u007f]/.test(subject)) throw new Refusal('subject');
  return subject;
}

/**
 * Microsoft Entra ID. The object id stays the same when the app registration is made again, `sub` does not.
 *
 * The claim `email` can hold anything that an administrator of some other directory typed in, which is how the attack "nOAuth"
 * takes over accounts. So it counts only together with `xms_edov`, which says that the owner of the domain was checked. Without
 * it the sign-in name counts, which always is in a domain of the directory, but only for members. A guest brings the name from home.
 */
export function fromEntra(c: Claims, tenantId: string): Who {
  if (String(c.tid).toLowerCase() !== tenantId.toLowerCase()) throw new Refusal('tenant');
  if (!UUID.test(String(c.oid))) throw new Refusal('subject');
  const subject = String(c.oid).toLowerCase();
  if (c.email !== undefined && isYes(c.xms_edov)) return { subject, ...vouched(c.email) };
  if (c.acct === undefined) return { subject, address: null, doubt: 'no_acct' };
  if (c.acct !== 0 && c.acct !== '0') return { subject, address: null, doubt: 'guest' };
  return { subject, ...vouched(c.preferred_username) };
}

/** Every other OpenID Connect provider has to say that it checked the address. */
export function fromOpenId(c: Claims, about: Claims = c): Who {
  const subject = lasting(c.sub);
  if (about.email_verified !== true) return { subject, address: null, doubt: 'unvouched' };
  const who = vouched(about.email);
  // Anybody can open a Google account with an address of a company. Only `hd` says that the company runs the account.
  if (c.iss === GOOGLE && who.address && String(c.hd).toLowerCase() !== domainOf(who.address)) return { subject, address: null, doubt: 'unvouched' };
  return { subject, ...who };
}

const MS = 'http://schemas.microsoft.com/identity/claims/';
const SOAP = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/';
const MAIL = ['email', 'mail', 'emailAddress', 'emailaddress', 'Email', 'EmailAddress', `${SOAP}emailaddress`, 'urn:oid:0.9.2342.19200300.100.1.3', 'urn:oid:1.2.840.113549.1.9.1'];
const TRANSIENT = 'urn:oasis:names:tc:SAML:2.0:nameid-format:transient';
const PERSISTENT = 'urn:oasis:names:tc:SAML:2.0:nameid-format:persistent';

/** SAML has no word for "checked". The signature of the provider that an administrator chose vouches for the address. */
export function fromSaml(issuer: string, nameId: { value: string; format: string | null }, attributes: Record<string, string[]>, emailFrom: string | null): Who {
  const only = (name: string) => (attributes[name]?.length === 1 ? attributes[name][0] : undefined);
  if (/^https:\/\/sts\.windows\.net\//.test(issuer)) {
    // The same rules as above. The name id of Entra is an email address by default, which can move on to somebody else.
    const id = only(`${MS}objectidentifier`);
    if (!id || !UUID.test(id)) throw new Refusal('subject');
    const subject = id.toLowerCase();
    const home = only(`${MS}identityprovider`);
    const acct = only('acct');
    if (home === undefined && acct === undefined) return { subject, address: null, doubt: 'no_acct' };
    if ((home !== undefined && home !== issuer) || (acct !== undefined && acct !== '0')) return { subject, address: null, doubt: 'guest' };
    return { subject, ...vouched(only(`${SOAP}name`)) };
  }
  // A new value at every sign-in says nothing about who it is.
  if (nameId.format === TRANSIENT) throw new Refusal('subject');
  const subject = lasting(nameId.value);
  if (emailFrom) return { subject, ...vouched(only(emailFrom)) };
  const named = MAIL.filter((name) => attributes[name]);
  if (named.length) return { subject, ...vouched(only(named[0]!)) };
  return { subject, ...vouched(nameId.format === PERSISTENT ? undefined : nameId.value) };
}
