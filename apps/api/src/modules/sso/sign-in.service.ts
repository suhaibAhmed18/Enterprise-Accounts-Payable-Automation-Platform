import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { type Selectable, sql } from 'kysely';
import { Actor } from '../../core/actor.js';
import type { Req } from '../../core/access.js';
import type { Config } from '../../core/config.js';
import { equal, newToken, sha256, Vault } from '../../core/crypto.js';
import type { Trx } from '../../core/db.js';
import type { SignInAttempts } from '../../core/db-types.js';
import { notFound, Problem } from '../../core/problem.js';
import { CONFIG, LOG, type Log } from '../../core/tokens.js';
import { type Ctx, Work } from '../../core/work.js';
import { Attempts } from '../auth/attempts.js';
import { Sessions } from '../auth/sessions.js';
import { isAllowed, type Proven } from './identity.js';
import { OpenId, whyNot } from './oidc.js';
import type { ProviderRow } from './provider.js';
import { type Outcome, outcomeOf, type Reason, REASONS, Refusal } from './reasons.js';
import { Saml, whySamlNot } from './saml.js';
import { type TestResult, tell } from './tell.js';

type Attempt = Selectable<SignInAttempts>;
interface User {
  id: string;
  name: string;
}
const MINUTES = 10;
/** Company accounts are switched off over there. So a session does not outlive the day, however busy it is. */
const SESSION_HOURS = 12;
/** These say nothing about the person, so they do not slow down the office where they sit. */
const NOT_THEIRS = new Set<Reason>(['canceled', 'late', 'unreachable', 'secret', 'refused', 'switched', 'fault']);
const sealedFor = (id: string) => `sign-in-attempt ${id}`;
/** Only ever a page of ours. Put behind our own address, it cannot lead anywhere else. */
const safe = (next: unknown) => (typeof next === 'string' && next.length < 1000 && /^\/(?![/\\])[\x21-\x7e]*$/.test(next) && !next.startsWith('/sign-in') && !next.startsWith('/api') ? next : '/');
const text = (v: unknown) => (typeof v === 'string' ? v : '');

@Injectable()
export class CompanySignIn {
  constructor(
    private readonly work: Work,
    private readonly vault: Vault,
    private readonly sessions: Sessions,
    private readonly attempts: Attempts,
    private readonly openId: OpenId,
    private readonly saml: Saml,
    @Inject(CONFIG) private readonly config: Config,
    @Inject(LOG) private readonly log: Log,
  ) {}

  // ------------------------------------------------ going there
  /** Everything that the sign-in page has to know. */
  async ways(): Promise<{ providers: { id: string; name: string }[]; passwords: boolean }> {
    const [providers, { passwordSignIn }] = await Promise.all([
      this.work.read.selectFrom('signInProviders').select(['id', 'name']).where('active', '=', true).orderBy('name').execute(),
      this.work.read.selectFrom('settings').select('passwordSignIn').executeTakeFirstOrThrow(),
    ]);
    return { providers, passwords: passwordSignIn };
  }

  async signIn(req: Req, reply: FastifyReply, providerId: string, next: unknown) {
    const p = await this.work.read.selectFrom('signInProviders').selectAll().where('id', '=', providerId).where('active', '=', true).executeTakeFirst();
    if (!p) throw notFound('This way to sign in');
    return this.begin(req, reply, p, { purpose: 'sign_in', next: safe(next) });
  }
  /** "Confirm that it is you" for somebody without a password here. Always at the provider that they came from. */
  async confirm(req: Req, reply: FastifyReply, who: Actor) {
    const p = await this.work.read.selectFrom('sessions as s').innerJoin('signInProviders as p', 'p.id', 's.providerId').selectAll('p').where('s.id', '=', who.session!.id).where('p.active', '=', true).executeTakeFirst();
    if (!p) throw new Problem(409, 'no_provider', 'This session was not started with a company account.');
    return this.begin(req, reply, p, { purpose: 'confirm', userId: who.person, sessionId: who.session!.id });
  }
  async test(req: Req, reply: FastifyReply, who: Actor, providerId: string) {
    who.must('settings.edit', null);
    const p = await this.work.read.selectFrom('signInProviders').selectAll().where('id', '=', providerId).executeTakeFirst();
    if (!p) throw notFound('This provider');
    return this.begin(req, reply, p, { purpose: 'test', userId: who.person, sessionId: who.session!.id });
  }

  private async begin(req: Req, reply: FastifyReply, p: ProviderRow, what: { purpose: 'sign_in' | 'confirm' | 'test'; next?: string; userId?: string; sessionId?: string }): Promise<{ id: string; url: string }> {
    await this.attempts.mayTry(this.key(req));
    const [id, state, browser] = [randomUUID(), newToken(), newToken()];
    // A test asks for a new sign-in too, because that shows whether "confirm that it is you" will work.
    const again = what.purpose !== 'sign_in';
    const { url, kept } = await (p.kind === 'oidc' ? this.openId : this.saml).begin(p, state, again).catch((err) => {
      const reason = this.why(err, p);
      // Somebody who signs in learns only that it does not work. An administrator who tests learns why.
      throw new Problem(502, 'provider', what.purpose === 'test' ? REASONS[reason] : `${p.name} cannot be reached at the moment. Try again in a few minutes.`);
    });
    await this.work.read.insertInto('signInAttempts').values({ id, providerId: p.id, stateHash: sha256(state), browserHash: sha256(browser), sealed: this.vault.seal(kept, sealedFor(id)), ...what }).execute();
    void reply.setCookie(this.cookie(state), browser, { ...this.cookieOptions, maxAge: MINUTES * 60 });
    return { id, url };
  }

  // ------------------------------------------------ coming back
  /** OpenID Connect: the provider sends the browser to our address. */
  async fromOpenId(req: Req, reply: FastifyReply): Promise<string> {
    const query = req.query as Record<string, unknown>;
    const a = await this.take(req, reply, text(query.state), 'sent', 'done');
    if (!a) return this.page({ problem: 'late' });
    return this.end(req, reply, a, async (p) => {
      if (p.kind !== 'oidc') throw new Refusal('mismatch');
      return this.openId.finish(p, req.url.slice(req.url.indexOf('?') + 1), text(query.state), this.vault.open(a.sealed, sealedFor(a.id)));
    });
  }

  /**
   * SAML: the page of the provider posts to us. Browsers leave our cookies out of that, so the answer is checked and kept here,
   * and the browser has to come once more to show its cookie. Until then nobody is signed in.
   */
  async fromSaml(req: Req): Promise<string> {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const state = text(body.RelayState);
    const a = await this.move(state, 'sent', 'answered');
    if (!a) return this.page({ problem: 'late' });
    const p = await this.provider(a);
    let answer: { proven?: Proven; reason?: Reason };
    try {
      if (p.kind !== 'saml') throw new Refusal('mismatch');
      answer = { proven: await this.saml.finish(p, text(body.SAMLResponse), this.vault.open(a.sealed, sealedFor(a.id)), a.createdAt) };
    } catch (err) {
      answer = { reason: this.why(err, p) };
    }
    await this.work.read.updateTable('signInAttempts').set({ answer: this.vault.seal(JSON.stringify(answer), sealedFor(a.id)) }).where('id', '=', a.id).execute();
    return `${this.config.APP_URL}/api/auth/sso/finish?state=${encodeURIComponent(state)}`;
  }
  async finishSaml(req: Req, reply: FastifyReply): Promise<string> {
    const a = await this.take(req, reply, text((req.query as Record<string, unknown>).state), 'answered', 'done');
    if (!a?.answer) return this.page({ problem: 'late' });
    const { proven, reason } = JSON.parse(this.vault.open(a.answer, sealedFor(a.id))) as { proven?: Proven; reason?: Reason };
    return this.end(req, reply, a, async () => {
      if (!proven) throw new Refusal(reason ?? 'fault');
      return { ...proven, at: proven.at && new Date(proven.at), until: proven.until && new Date(proven.until) };
    });
  }

  /** Takes an attempt that this very browser started. Whoever lures somebody else into their own sign-in does not have that cookie. */
  private async take(req: Req, reply: FastifyReply, state: string, from: string, to: string): Promise<Attempt | null> {
    const browser = state && req.cookies[this.cookie(state)];
    if (!browser) return null;
    void reply.clearCookie(this.cookie(state), this.cookieOptions);
    return this.move(state, from, to, sha256(browser));
  }
  /** One statement, so that of two copies only one goes on. */
  private async move(state: string, from: string, to: string, browser?: Uint8Array): Promise<Attempt | null> {
    if (!state || state.length > 100) return null;
    let q = this.work.read.updateTable('signInAttempts').set({ stage: to }).where('stateHash', '=', sha256(state)).where('stage', '=', from).where('expiresAt', '>', new Date());
    if (browser) q = q.where('browserHash', '=', Buffer.from(browser));
    const a = await q.returningAll().executeTakeFirst();
    return a && (!browser || equal(a.browserHash, browser)) ? a : null;
  }
  private provider(a: Attempt): Promise<ProviderRow> {
    return this.work.read.selectFrom('signInProviders').selectAll().where('id', '=', a.providerId).executeTakeFirstOrThrow();
  }

  /** Turns what the provider said into a session, a fresh confirmation or the result of a test. Returns where the browser goes. */
  private async end(req: Req, reply: FastifyReply, a: Attempt, prove: (p: ProviderRow) => Promise<Proven>): Promise<string> {
    const p = await this.provider(a);
    let proven: Proven | undefined;
    try {
      proven = await prove(p);
      if (a.purpose === 'test') return await this.endTest(req, a, p, { proven });
      // It may have been switched off while the person was typing their password.
      if (!p.active) throw new Refusal('switched');
      if (a.purpose === 'confirm') {
        await this.endConfirm(req, a, p, proven);
        return this.page({ attempt: a.id, outcome: 'ok' });
      }
      this.sessions.give(reply, await this.endSignIn(req, p, proven));
      return `${this.config.APP_URL}${safe(a.next)}`;
    } catch (err) {
      const reason = this.why(err, p);
      if (a.purpose === 'test') return this.endTest(req, a, p, { reason });
      await this.refused(req, p, reason, proven);
      return a.purpose === 'confirm' ? this.page({ attempt: a.id, outcome: outcomeOf(reason) }) : this.page({ problem: outcomeOf(reason), next: a.next });
    } finally {
      if (a.purpose !== 'test') await this.work.read.deleteFrom('signInAttempts').where('id', '=', a.id).execute();
    }
  }

  private async endSignIn(req: Req, p: ProviderRow, proven: Proven): Promise<string> {
    const user = await this.work.run(this.machine(req), (ctx) => this.find(ctx, p, proven));
    return this.work.run(new Actor('person', user.id, user.name, [], req.ip), async (ctx) => {
      // Whoever switches the provider off waits for this line, or this line waits for them. So no session is left over.
      const still = await ctx.trx.selectFrom('signInProviders').select('id').where('id', '=', p.id).where('active', '=', true).forShare().executeTakeFirst();
      if (!still) throw new Refusal('switched');
      await ctx.trx.updateTable('identities').set({ lastUsedAt: new Date() }).where('providerId', '=', p.id).where('userId', '=', user.id).execute();
      const isAdmin = await ctx.trx.selectFrom('grants').select('role').where('userId', '=', user.id).where('role', '=', 'admin').where('companyId', 'is', null).executeTakeFirst();
      if (isAdmin) await sql`update app.sign_in_providers set admin_used_at = now() where id = ${p.id}`.execute(ctx.trx);
      ctx.audit({ action: 'person.signed_in', entity: 'person', entityId: user.id, label: user.name, data: { provider: p.name } });
      const latest = new Date(Date.now() + SESSION_HOURS * 3_600_000);
      return this.sessions.open(ctx.trx, {
        userId: user.id, complete: true, with: p.kind as 'oidc' | 'saml', providerId: p.id, ip: req.ip, agent: req.headers['user-agent'],
        expiresAt: proven.until && proven.until < latest ? proven.until : latest,
        // The provider may have let them in without asking anything. Then the next sensitive step asks.
        confirmedAt: proven.at ? new Date(Math.min(proven.at.getTime(), Date.now())) : new Date(0),
      });
    });
  }

  /** Who this is here. The id at the provider decides. The address counts only once, to connect the two. */
  private async find(ctx: Ctx, p: ProviderRow, who: Proven): Promise<User> {
    const linked = await ctx.trx.selectFrom('identities as i').innerJoin('users as u', 'u.id', 'i.userId').select(['u.id', 'u.name', 'u.active']).where('i.providerId', '=', p.id).where('i.issuer', '=', who.issuer).where('i.subject', '=', who.subject).executeTakeFirst();
    if (linked) {
      if (!linked.active) throw new Refusal('switched_off');
      return linked;
    }
    const address = this.mayConnect(p, who);
    const there = await ctx.trx.selectFrom('users').select(['id', 'name', 'email', 'active']).where('email', '=', address).forUpdate().executeTakeFirst();
    if (there && !there.active) throw new Refusal('switched_off');
    if (!there && !p.addPeople) throw new Refusal('unknown');
    if (there) {
      // An address can move on to somebody else. Then the account of the one before must not go with it.
      const other = await ctx.trx.selectFrom('identities').select(['subject', 'issuer']).where('providerId', '=', p.id).where('userId', '=', there.id).executeTakeFirst();
      if (other && (other.subject !== who.subject || other.issuer !== who.issuer)) throw new Refusal('other_linked');
      if (other) return there;
    }
    const user = there ?? (await this.add(ctx, p, who, address));
    await ctx.trx.insertInto('identities').values({ providerId: p.id, issuer: who.issuer, subject: who.subject, userId: user.id, address }).execute();
    ctx.audit({ action: 'person.connected', entity: 'person', entityId: user.id, label: user.name, data: { provider: p.name, address, subject: who.subject } });
    if (there) {
      // Whoever had an invitation has arrived.
      await ctx.trx.deleteFrom('mailTokens').where('userId', '=', user.id).execute();
      ctx.mail(address, `You can now sign in with ${p.name}`, `Your Apex AP account was just connected to your account at ${p.name}, because somebody signed in there with this email address.\n\nIf this was not you, tell your administrator now.`);
    }
    return user;
  }
  private mayConnect(p: ProviderRow, who: Proven): string {
    if (!who.address) throw new Refusal(who.doubt ?? 'unvouched');
    if (!isAllowed(who.address, p.domains)) throw new Refusal('domain');
    return who.address;
  }
  private async add(ctx: Ctx, p: ProviderRow, who: Proven, address: string): Promise<User> {
    const name = who.name?.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 120) || address;
    const user = await ctx.trx.insertInto('users').values({ name, email: address }).returning(['id', 'name']).executeTakeFirstOrThrow();
    await ctx.trx.insertInto('grants').values({ userId: user.id, role: p.addRole!, companyId: p.addCompanyId }).execute();
    ctx.audit({ action: 'person.added', entity: 'person', entityId: user.id, label: name, data: { email: address, grants: [`${p.addRole} ${p.addCompanyId ?? 'all'}`], from: p.name } });
    return user;
  }

  private async endConfirm(req: Req, a: Attempt, p: ProviderRow, who: Proven): Promise<void> {
    const mine = req.actor?.session?.id === a.sessionId;
    if (!mine) throw new Refusal('late');
    const linked = await this.work.read.selectFrom('identities').select('userId').where('providerId', '=', p.id).where('issuer', '=', who.issuer).where('subject', '=', who.subject).executeTakeFirst();
    if (linked?.userId !== a.userId) throw new Refusal('other_person');
    // The person holds the address in their browser and can take the wish for a new sign-in out of it. Only the time tells.
    if (!who.at) throw new Refusal('no_time');
    if (who.at.getTime() < a.createdAt.getTime() - 120_000) throw new Refusal('not_fresh');
    await this.work.run(req.actor!, async (ctx) => {
      await ctx.trx.updateTable('sessions').set({ confirmedAt: new Date() }).where('id', '=', a.sessionId!).where('providerId', '=', p.id).execute();
      ctx.audit({ action: 'person.confirmed', entity: 'person', entityId: a.userId, label: req.actor!.name, data: { provider: p.name } });
    });
  }

  private async endTest(req: Req, a: Attempt, p: ProviderRow, got: { proven?: Proven; reason?: Reason }): Promise<string> {
    const result = got.proven ? await tell(this.work.read as unknown as Trx, p, got.proven, a.createdAt) : ({ good: false, findings: [{ good: false, text: REASONS[got.reason!] }], claims: [] } satisfies TestResult);
    const who = new Actor('person', a.userId, req.actor?.name ?? 'An administrator', [], req.ip);
    await this.work.run(who, async (ctx) => {
      await ctx.trx.updateTable('signInAttempts').set({ answer: this.vault.seal(JSON.stringify(result), sealedFor(a.id)) }).where('id', '=', a.id).execute();
      // Only for the setup that was tested. Somebody may have changed it in the meantime.
      if (result.good) await ctx.trx.updateTable('signInProviders').set({ testedAt: new Date() }).where('id', '=', p.id).where('version', '=', p.version).execute();
      ctx.audit({ action: 'sign_in_provider.tested', entity: 'sign_in_provider', entityId: p.id, label: p.name, data: { worked: result.good, ...(got.reason ? { why: REASONS[got.reason] } : {}) } });
    });
    return this.page({ attempt: a.id, outcome: 'ok' });
  }
  /** What came back, for the administrator who tested. */
  async result(who: Actor, attemptId: string): Promise<TestResult | null> {
    who.must('settings.edit', null);
    const a = await this.work.read.selectFrom('signInAttempts').select(['id', 'answer', 'stage']).where('id', '=', attemptId).where('purpose', '=', 'test').where('userId', '=', who.person).where('expiresAt', '>', new Date()).executeTakeFirst();
    if (!a) throw notFound('This test');
    return a.stage === 'done' && a.answer ? (JSON.parse(this.vault.open(a.answer, sealedFor(a.id))) as TestResult) : null;
  }

  // ------------------------------------------------ small things
  private async refused(req: Req, p: ProviderRow, reason: Reason, who?: Proven): Promise<void> {
    if (!NOT_THEIRS.has(reason)) await this.attempts.failed(this.key(req), 40);
    await this.work.run(this.machine(req), async (ctx) => ctx.audit({ action: 'sign_in_provider.refused', entity: 'sign_in_provider', entityId: p.id, label: p.name, data: { why: REASONS[reason], ...(who ? { address: who.address, subject: who.subject } : {}) } }));
  }
  /** Never the error itself: libraries put tokens, assertions and claims into theirs. */
  private why(err: unknown, p: ProviderRow): Reason {
    const reason = err instanceof Refusal ? err.reason : ((p.kind === 'oidc' ? whyNot(err) : whySamlNot(err)) ?? 'fault');
    const { name, code, stack } = err as { name?: string; code?: string; stack?: string };
    if (reason === 'fault') this.log.error({ provider: p.id, name, code, at: stack?.split('\n').filter((l) => l.startsWith('    at ')).slice(0, 8) }, 'company sign-in failed');
    else this.log.info({ provider: p.id, reason, code }, 'company sign-in refused');
    return reason;
  }
  private page(to: { problem: Outcome; next?: string } | { attempt: string; outcome: Outcome }): string {
    if ('attempt' in to) return `${this.config.APP_URL}/sign-in/window?attempt=${to.attempt}&outcome=${to.outcome}`;
    return `${this.config.APP_URL}/sign-in?problem=${to.problem}${to.next && to.next !== '/' ? `&next=${encodeURIComponent(to.next)}` : ''}`;
  }
  private readonly key = (req: Req) => `sso ${req.ip}`;
  private readonly machine = (req: Req) => new Actor('system', null, 'Apex AP', [], req.ip);
  /** One cookie for each attempt, so that two tabs do not get in each other's way. */
  private cookie(state: string) {
    return `${this.config.secure ? '__Host-apex-go-' : 'apex-go-'}${state.slice(0, 10)}`;
  }
  private get cookieOptions() {
    return { path: '/', httpOnly: true, secure: this.config.secure, sameSite: 'lax' } as const;
  }
}
