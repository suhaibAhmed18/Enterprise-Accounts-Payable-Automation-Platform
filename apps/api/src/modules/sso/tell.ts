import { ROLES, type Role } from '@apex/shared';
import type { Work } from '../../core/work.js';
import { isAllowed, type Proven } from './identity.js';
import type { ProviderRow } from './provider.js';
import { REASONS } from './reasons.js';

export interface TestResult {
  /** Good enough to be switched on. */
  good: boolean;
  findings: { good: boolean; text: string }[];
  claims: [name: string, value: string][];
}

/** Says in words what a test has shown, and what to do about what is missing. */
export async function tell(k: Work['read'], p: ProviderRow, who: Proven, startedAt: Date): Promise<TestResult> {
  const findings: TestResult['findings'] = [];
  const say = (good: boolean, text: string) => findings.push({ good, text });
  say(true, `${p.name} signed you in, and the answer is genuine.`);
  // Some providers can send nothing else, so this is a warning and no more.
  if (p.kind === 'saml' && /^\S+@\S+$/.test(who.subject)) say(false, 'The name ID is an email address. If it moves on to somebody else, that person gets this account. Choose a value that stays the same, if the provider has one.');
  const allowed = who.address !== null && isAllowed(who.address, p.domains);
  if (!who.address) say(false, REASONS[who.doubt ?? 'unvouched']);
  else if (!allowed) say(false, `The email address is ${who.address}. ${REASONS.domain}`);
  else say(true, `The email address is ${who.address}, and it counts.`);

  const linked = await k.selectFrom('identities as i').innerJoin('users as u', 'u.id', 'i.userId').select(['u.name', 'u.active']).where('i.providerId', '=', p.id).where('i.issuer', '=', who.issuer).where('i.subject', '=', who.subject).executeTakeFirst();
  const there = linked ?? (allowed ? await k.selectFrom('users as u').leftJoin('identities as i', (j) => j.onRef('i.userId', '=', 'u.id').on('i.providerId', '=', p.id)).select(['u.name', 'u.active', 'i.subject']).where('u.email', '=', who.address!).executeTakeFirst() : undefined);
  if (there && !there.active) say(false, `This is ${there.name}, who is switched off and stays out.`);
  else if (there && 'subject' in there && there.subject) say(false, `This is the address of ${there.name}. ${REASONS.other_linked}`);
  else if (there) say(true, `This is ${there.name}.`);
  else if (allowed) say(p.addPeople, p.addPeople ? `Nobody here has this address yet. At the first sign-in they are added as ${ROLES[p.addRole as Role].name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}.` : `${REASONS.unknown} Add the person in People first, or let new people be added by themselves.`);

  // Two minutes, because clocks differ.
  if (!who.at) say(false, `${REASONS.no_time} Without that, people cannot confirm that it is them before a sensitive step.${p.kind === 'oidc' ? ' In Microsoft Entra, add the optional claim "auth_time" to the ID token.' : ''}`);
  else if (who.at.getTime() < startedAt.getTime() - 120_000) say(false, `${REASONS.not_fresh} Without that, people cannot confirm that it is them before a sensitive step.`);
  else say(true, 'The provider asks for a new sign-in when we want one, and says when it happened.');
  return { good: allowed, findings, claims: who.claims.map(([name, value]) => [name, value.slice(0, 300)]) };
}
