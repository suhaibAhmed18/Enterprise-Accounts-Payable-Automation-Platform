/** Why somebody did not get in. For the audit trail and for administrators who test, never for a visitor. */
export const REASONS = {
  canceled: 'The sign-in was canceled at the provider.',
  refused: 'The provider refused the sign-in. Its own sign-in log says why.',
  unreachable: 'The provider could not be reached, or its answer could not be read. Check the addresses.',
  secret: 'The provider does not accept the client secret. It may be wrong or expired.',
  late: 'The sign-in took too long, was already used, or was started in another browser.',
  time: 'The answer was too old or not valid yet. Check the clocks of both servers.',
  signature: 'The answer was not signed with a key of this provider, or a part of it is missing.',
  weak: 'The answer was signed with an outdated method. Choose SHA-256 at the provider.',
  format: 'The answer was not built as it should be.',
  encrypted: 'The answer was encrypted. Turn off token encryption at the provider, the connection itself is encrypted already.',
  issuer: 'The answer came from another provider than the one that is set up here.',
  audience: 'The answer was meant for another application.',
  address: 'The answer was meant for another address.',
  mismatch: 'The answer does not belong to the sign-in that was started.',
  replayed: 'This answer was used before.',
  tenant: 'The account belongs to another Microsoft directory.',
  subject: 'The provider did not say who this is in a way that stays the same. It has to send a lasting id.',
  guest: 'This is a guest in the Microsoft directory, and Microsoft does not vouch for the email address.',
  no_acct: 'Microsoft did not say whether this is a member or a guest. Add the optional claim "acct" in Microsoft Entra.',
  unvouched: 'The provider does not vouch for the email address, or sent none.',
  domain: 'The email address is not in one of the allowed domains.',
  unknown: 'Nobody here has this email address.',
  switched_off: 'This person is switched off.',
  other_linked: 'This person is already connected to another account at the provider. Disconnect it first in People.',
  other_person: 'Somebody else signed in at the provider.',
  no_time: 'The provider did not say when the person signed in.',
  not_fresh: 'The provider did not ask the person to sign in again.',
  switched: 'This way to sign in is switched off.',
  fault: 'Something went wrong in Apex AP. The log of the server says more.',
} as const;
export type Reason = keyof typeof REASONS;

export class Refusal extends Error {
  constructor(readonly reason: Reason) {
    super(REASONS[reason]);
  }
}

const NOBODY = new Set<Reason>(['guest', 'no_acct', 'unvouched', 'domain', 'unknown', 'switched_off', 'other_linked', 'tenant', 'subject', 'other_person']);
/** All that a visitor learns. Everything about the account looks the same, so nobody can find out who is here or switched off. */
export type Outcome = 'ok' | 'canceled' | 'late' | 'nobody' | 'no_time' | 'failed';
export const outcomeOf = (reason: Reason): Outcome =>
  reason === 'canceled' || reason === 'late' ? reason : NOBODY.has(reason) ? 'nobody' : reason === 'no_time' || reason === 'not_fresh' ? 'no_time' : 'failed';
