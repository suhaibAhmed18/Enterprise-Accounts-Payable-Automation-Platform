import { Inject, Injectable } from '@nestjs/common';
import { type Me, PERMISSIONS, type SignInStep } from '@apex/shared';
import type { Grant } from '@apex/shared';
import { sql } from 'kysely';
import { Actor, SYSTEM } from '../../core/actor.js';
import type { Config } from '../../core/config.js';
import { newToken, sha256, Vault } from '../../core/crypto.js';
import { type Trx } from '../../core/db.js';
import { FRESH_MINUTES, IDLE_HOURS } from '../../core/guard.js';
import { invalid, Problem, signInFirst, wrong } from '../../core/problem.js';
import { CONFIG } from '../../core/tokens.js';
import { type Ctx, Work } from '../../core/work.js';
import { Attempts } from './attempts.js';
import { matchingStep, newSecret, recoveryCodes, setupLink } from './codes.js';
import { checkPassword, hashPassword, mustBeGood } from './passwords.js';
import { Sessions } from './sessions.js';

interface Visitor {
  ip: string | null;
  agent?: string;
}
// The same words for an unknown address, a wrong password and a person who left.
const WRONG = () => new Problem(401, 'wrong_login', 'The email address or the password is not right.');
const WRONG_CODE = () => wrong('code', 'This code is not right, or it was already used. Wait for the next one.');

@Injectable()
export class AuthService {
  constructor(
    private readonly work: Work,
    private readonly vault: Vault,
    private readonly sessions: Sessions,
    private readonly attempts: Attempts,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  async signIn(email: string, password: string, from: Visitor): Promise<{ token: string; step: SignInStep }> {
    const user = await this.work.read.selectFrom('users').selectAll().where('email', '=', email).executeTakeFirst();
    // Counted apart where somebody has signed in before. Otherwise a stranger with five wrong passwords every quarter of an hour
    // could keep anybody out whose address they know.
    const keys = [(await this.hasComeFrom(user?.id, from.ip)) ? `user ${email} ${from.ip}` : `user ${email}`, `ip ${from.ip}`];
    await this.attempts.mayTry(...keys);
    await this.attempts.take(keys[0]!, 5);
    const settings = await this.work.read.selectFrom('settings').selectAll().executeTakeFirstOrThrow();
    const fits = await checkPassword(user?.active ? user.passwordHash : null, password);
    if (!user || !fits) {
      await this.attempts.failed(keys[1]!, 40);
      throw WRONG();
    }
    await this.attempts.worked(keys[0]!);
    if (!(await this.mayUsePassword(this.work.read, user.id))) throw new Problem(403, 'use_sso', 'Your organization signs in through its company account. Use the button for it.');
    const complete = !user.codesOnAt;
    const token = await this.work.run(new Actor('person', user.id, user.name, [], from.ip), async (ctx) => {
      if (complete) ctx.audit({ action: 'person.signed_in', entity: 'person', entityId: user.id, label: user.name });
      return this.sessions.open(ctx.trx, { userId: user.id, complete, ...from });
    });
    return { token, step: { next: !complete ? 'code' : settings.codesRequired ? 'set-up-codes' : 'done' } };
  }

  private async hasComeFrom(userId: string | undefined, ip: string | null): Promise<boolean> {
    const { rows } = await sql`select 1 from app.audit_log where actor_id = ${userId ?? null} and action = 'person.signed_in' and ip = ${ip}::inet and at > now() - interval '30 days' limit 1`.execute(this.work.read);
    return rows.length > 0;
  }

  /** Administrators keep their password as the way back in when the company sign-in is broken. */
  private async mayUsePassword(k: Work['read'] | Trx, userId: string): Promise<boolean> {
    const { passwordSignIn } = await k.selectFrom('settings').select('passwordSignIn').executeTakeFirstOrThrow();
    return passwordSignIn || (await k.selectFrom('grants').select('role').where('userId', '=', userId).where('role', '=', 'admin').executeTakeFirst()) !== undefined;
  }

  async secondStep(actor: Actor, code: string, from: Visitor): Promise<string> {
    if (!actor.session || actor.session.complete) throw signInFirst();
    const key = `code ${actor.id}`;
    await this.attempts.take(key, 5);
    const token = await this.work.run(actor, async (ctx) => {
      if (!(await this.useCode(ctx, actor.person, code))) return null;
      await ctx.trx.deleteFrom('sessions').where('id', '=', actor.session!.id).execute();
      ctx.audit({ action: 'person.signed_in', entity: 'person', entityId: actor.id, label: actor.name, data: { withCode: true } });
      return this.sessions.open(ctx.trx, { userId: actor.person, complete: true, ...from });
    });
    if (!token) throw WRONG_CODE();
    await this.attempts.worked(key);
    return token;
  }

  /** Takes a code of the app or a recovery code. Each works once. */
  private async useCode(ctx: Ctx, userId: string, code: string): Promise<boolean> {
    const user = await ctx.trx.selectFrom('users').select(['codesSecret', 'codesOnAt', 'codesLastStep', 'name', 'email']).where('id', '=', userId).forUpdate().executeTakeFirst();
    if (!user?.codesSecret || !user.codesOnAt) return false;
    if (/^\d{6}$/.test(code)) {
      const step = matchingStep(this.vault.open(user.codesSecret, `codes ${userId}`), code);
      if (step === null || (user.codesLastStep !== null && step <= Number(user.codesLastStep))) return false;
      await ctx.trx.updateTable('users').set({ codesLastStep: step }).where('id', '=', userId).execute();
      return true;
    }
    const used = await ctx.trx.deleteFrom('recoveryCodes').where('userId', '=', userId).where('codeHash', '=', this.vault.mac(code.toUpperCase(), `recovery ${userId}`)).returning('userId').executeTakeFirst();
    if (!used) return false;
    const left = await ctx.trx.selectFrom('recoveryCodes').select((e) => e.fn.countAll<number>().as('n')).where('userId', '=', userId).executeTakeFirstOrThrow();
    ctx.audit({ action: 'person.used_recovery_code', entity: 'person', entityId: userId, label: user.name, data: { left: left.n } });
    ctx.mail(user.email, 'A recovery code was used to sign in', `Somebody signed in to your account with a recovery code. ${left.n} codes are left.\n\nIf this was not you, tell your administrator now.`);
    return true;
  }

  async signOut(actor: Actor): Promise<void> {
    await this.work.read.deleteFrom('sessions').where('id', '=', actor.session!.id).execute();
  }

  async me(actor: Actor): Promise<Me> {
    const [user, settings, session, companies] = await Promise.all([
      this.work.read.selectFrom('users').select(['id', 'name', 'email', 'codesOnAt']).where('id', '=', actor.person).executeTakeFirstOrThrow(),
      this.work.read.selectFrom('settings').select(['codesRequired', 'timeZone', 'privacyContact']).executeTakeFirstOrThrow(),
      this.work.read.selectFrom('sessions as s').leftJoin('signInProviders as p', 'p.id', 's.providerId').select(['s.signedInWith', 'p.name as provider']).where('s.id', '=', actor.session!.id).executeTakeFirstOrThrow(),
      this.work.read.selectFrom('companies').select(['id', 'name']).where('active', '=', true).orderBy('name').execute(),
    ]);
    const all = actor.grants.some((g: Grant) => g.companyId === null);
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      grants: [...actor.grants],
      can: PERMISSIONS.filter((p) => actor.somewhere(p)),
      codesOn: user.codesOnAt !== null,
      codesRequired: settings.codesRequired,
      signedInWith: session.signedInWith as Me['signedInWith'],
      provider: session.provider,
      timeZone: settings.timeZone,
      privacyContact: settings.privacyContact,
      companies: all ? companies : companies.filter((c) => actor.grants.some((g: Grant) => g.companyId === c.id)),
    };
  }

  /** Before a sensitive step. Counts for the next 15 minutes. */
  async confirm(actor: Actor, given: { password?: string; code?: string }): Promise<{ minutes: number }> {
    const key = `confirm ${actor.id}`;
    // Whoever came through the company account confirms there. An old password from before must not be a way around it.
    const { signedInWith } = await this.work.read.selectFrom('sessions').select('signedInWith').where('id', '=', actor.session!.id).executeTakeFirstOrThrow();
    if (signedInWith !== 'password') throw invalid('You signed in with your company account. Confirm there that it is you.');
    await this.attempts.take(key, 5);
    const user = await this.work.read.selectFrom('users').select(['passwordHash', 'codesOnAt']).where('id', '=', actor.person).executeTakeFirstOrThrow();
    const byCode = given.code !== undefined && user.codesOnAt !== null;
    const good = byCode ? await this.work.run(actor, (ctx) => this.useCode(ctx, actor.person, given.code!)) : given.password !== undefined && (await checkPassword(user.passwordHash, given.password));
    if (!good) throw byCode ? WRONG_CODE() : wrong('password', 'This password is not right.');
    await this.attempts.worked(key);
    await this.work.read.updateTable('sessions').set({ confirmedAt: new Date() }).where('id', '=', actor.session!.id).execute();
    return { minutes: FRESH_MINUTES };
  }

  // ------------------------------------------------ passwords
  async forgot(email: string): Promise<void> {
    const user = await this.work.read.selectFrom('users').select(['id', 'name', 'passwordHash']).where('email', '=', email).where('active', '=', true).executeTakeFirst();
    if (!user || !(await this.mayUsePassword(this.work.read, user.id))) return;
    const recent = await this.work.read.selectFrom('mailTokens').select('createdAt').where('userId', '=', user.id).where('createdAt', '>', new Date(Date.now() - 120_000)).executeTakeFirst();
    if (recent) return;
    await this.work.run(SYSTEM, async (ctx) => {
      // Somebody who never used their invitation simply gets it again.
      if (!user.passwordHash) return this.invite(ctx, { id: user.id, email, name: user.name });
      const token = await this.mailToken(ctx.trx, user.id, 'reset', 1);
      ctx.mail(email, 'Choose a new password for Apex AP', `Hello ${user.name},\n\nopen this link to choose a new password. It works for one hour and only once:\n\n${this.config.APP_URL}/new-password#${token}\n\nIf you did not ask for it, ignore this email. Your password stays as it is.`);
      ctx.audit({ action: 'person.asked_for_new_password', entity: 'person', entityId: user.id, label: user.name });
    });
  }

  private async mailToken(trx: Trx, userId: string, purpose: 'invite' | 'reset', hours: number): Promise<string> {
    const token = newToken();
    await trx.deleteFrom('mailTokens').where('userId', '=', userId).execute();
    await trx.insertInto('mailTokens').values({ tokenHash: sha256(token), userId, purpose, expiresAt: new Date(Date.now() + hours * 3_600_000) }).execute();
    return token;
  }

  async invite(ctx: Ctx, user: { id: string; email: string; name: string }): Promise<string> {
    const { name } = await ctx.trx.selectFrom('settings').select('name').executeTakeFirstOrThrow();
    const hello = `Hello ${user.name},\n\n${ctx.actor.kind === 'person' ? `${ctx.actor.name} added you` : 'you were added'} to ${name}, where your company checks and approves supplier invoices.`;
    const data = `\n\nWhich details about you are kept there, and why:\n\n${this.config.APP_URL}/privacy`;
    if (!(await this.mayUsePassword(ctx.trx, user.id))) {
      const page = `${this.config.APP_URL}/sign-in`;
      ctx.mail(user.email, `You are invited to ${name}`, `${hello}\n\nYou need no password of your own. Open this page and sign in with your company account:\n\n${page}${data}`);
      return page;
    }
    const token = await this.mailToken(ctx.trx, user.id, 'invite', 24 * 7);
    const link = `${this.config.APP_URL}/welcome#${token}`;
    ctx.mail(user.email, `You are invited to ${name}`, `${hello}\n\nOpen this link to choose your password. It works for seven days and only once:\n\n${link}${data}`);
    return link;
  }

  /** What a link in an email is for, so that the page can greet the person. */
  async readToken(token: string): Promise<{ name: string; email: string; purpose: 'invite' | 'reset' }> {
    const row = await this.findToken(this.work.read, token);
    return { name: row.name, email: row.email, purpose: row.purpose as 'invite' | 'reset' };
  }
  private async findToken(k: Work['read'] | Trx, token: string) {
    const row = await k
      .selectFrom('mailTokens as t')
      .innerJoin('users as u', 'u.id', 't.userId')
      .select(['t.purpose', 'u.id', 'u.name', 'u.email', 'u.codesOnAt'])
      .where('t.tokenHash', '=', sha256(token))
      .where('t.expiresAt', '>', new Date())
      .where('u.active', '=', true)
      .executeTakeFirst();
    if (!row) throw invalid('This link was already used or is too old. Ask for a new one on the sign-in page.');
    // A link from before passwords were switched off would otherwise be a way around the company account.
    if (!(await this.mayUsePassword(k, row.id))) throw invalid('Your organization signs in through its company account. Use the button for it on the sign-in page.');
    return row;
  }

  async newPassword(token: string, password: string, from: Visitor): Promise<{ token: string; step: SignInStep }> {
    const hash = await hashPassword(password);
    return this.work.run(new Actor('system', null, 'Apex AP', [], from.ip), async (ctx) => {
      const row = await this.findToken(ctx.trx, token);
      mustBeGood(password, row);
      const gone = await ctx.trx.deleteFrom('mailTokens').where('tokenHash', '=', sha256(token)).returning('userId').executeTakeFirst();
      if (!gone) throw invalid('This link was already used.');
      await ctx.trx.updateTable('users').set({ passwordHash: hash }).where('id', '=', row.id).execute();
      // Whoever had the old password is out.
      await ctx.trx.deleteFrom('sessions').where('userId', '=', row.id).execute();
      await ctx.trx.deleteFrom('attempts').where('key', 'in', [`user ${row.email}`, `user ${row.email} ${from.ip}`]).execute();
      ctx.audit({ action: row.purpose === 'invite' ? 'person.joined' : 'person.new_password', entity: 'person', entityId: row.id, label: row.name });
      if (row.purpose === 'reset') ctx.mail(row.email, 'Your password was changed', 'The password of your Apex AP account was just changed.\n\nIf this was not you, tell your administrator now.');
      const { codesRequired } = await ctx.trx.selectFrom('settings').select('codesRequired').executeTakeFirstOrThrow();
      // The link proves the mailbox, not the phone: with codes on, the code is still asked for.
      const complete = !row.codesOnAt;
      return {
        token: await this.sessions.open(ctx.trx, { userId: row.id, complete, ...from }),
        step: { next: !complete ? 'code' : codesRequired ? 'set-up-codes' : 'done' } satisfies SignInStep,
      };
    });
  }

  async changePassword(actor: Actor, current: string, password: string): Promise<void> {
    const key = `confirm ${actor.id}`;
    await this.attempts.take(key, 5);
    const user = await this.work.read.selectFrom('users').select(['passwordHash', 'email', 'name']).where('id', '=', actor.person).executeTakeFirstOrThrow();
    if (!(await checkPassword(user.passwordHash, current))) throw wrong('current', 'This password is not right.');
    await this.attempts.worked(key);
    mustBeGood(password, user);
    const hash = await hashPassword(password);
    await this.work.run(actor, async (ctx) => {
      await ctx.trx.updateTable('users').set({ passwordHash: hash }).where('id', '=', actor.person).execute();
      await ctx.trx.deleteFrom('sessions').where('userId', '=', actor.person).where('id', '<>', actor.session!.id).execute();
      ctx.audit({ action: 'person.new_password', entity: 'person', entityId: actor.id, label: actor.name });
      ctx.mail(user.email, 'Your password was changed', 'The password of your Apex AP account was just changed, and all other devices were signed out.\n\nIf this was not you, tell your administrator now.');
    });
  }

  // ------------------------------------------------ codes
  async startCodes(actor: Actor): Promise<{ secret: string; link: string }> {
    const secret = newSecret();
    const user = await this.work.run(actor, async (ctx) => {
      const row = await ctx.trx.selectFrom('users').select(['email', 'codesOnAt']).where('id', '=', actor.person).forUpdate().executeTakeFirstOrThrow();
      if (row.codesOnAt) throw invalid('Codes are already on. Turn them off first to use another phone.');
      await ctx.trx.updateTable('users').set({ codesSecret: this.vault.seal(secret, `codes ${actor.id}`), codesLastStep: null }).where('id', '=', actor.person).execute();
      return row;
    });
    return { secret, link: setupLink(secret, user.email, 'Apex AP') };
  }

  async finishCodes(actor: Actor, code: string): Promise<{ recoveryCodes: string[] }> {
    return this.work.run(actor, async (ctx) => {
      const user = await ctx.trx.selectFrom('users').select(['codesSecret', 'codesOnAt']).where('id', '=', actor.person).forUpdate().executeTakeFirstOrThrow();
      if (!user.codesSecret || user.codesOnAt) throw invalid('Start again to get a new picture to scan.');
      const step = matchingStep(this.vault.open(user.codesSecret, `codes ${actor.id}`), code);
      if (step === null) throw WRONG_CODE();
      const codes = recoveryCodes();
      await ctx.trx.updateTable('users').set({ codesOnAt: new Date(), codesLastStep: step }).where('id', '=', actor.person).execute();
      await ctx.trx.deleteFrom('recoveryCodes').where('userId', '=', actor.person).execute();
      await ctx.trx.insertInto('recoveryCodes').values(codes.map((c) => ({ userId: actor.person, codeHash: this.vault.mac(c, `recovery ${actor.id}`) }))).execute();
      await ctx.trx.deleteFrom('sessions').where('userId', '=', actor.person).where('id', '<>', actor.session!.id).execute();
      ctx.audit({ action: 'person.codes_on', entity: 'person', entityId: actor.id, label: actor.name });
      return { recoveryCodes: codes };
    });
  }

  async stopCodes(ctx: Ctx, userId: string, name: string): Promise<void> {
    await ctx.trx.updateTable('users').set({ codesOnAt: null, codesSecret: null, codesLastStep: null }).where('id', '=', userId).execute();
    await ctx.trx.deleteFrom('recoveryCodes').where('userId', '=', userId).execute();
    ctx.audit({ action: 'person.codes_off', entity: 'person', entityId: userId, label: name });
  }
  async stopOwnCodes(actor: Actor): Promise<void> {
    const { codesRequired } = await this.work.read.selectFrom('settings').select('codesRequired').executeTakeFirstOrThrow();
    if (codesRequired) throw invalid('Your organization requires codes. Ask an administrator when you have a new phone.');
    await this.work.run(actor, (ctx) => this.stopCodes(ctx, actor.person, actor.name));
  }

  async devices(actor: Actor) {
    const rows = await this.work.read.selectFrom('sessions').select(['id', 'createdAt', 'seenAt', 'ip', 'agent']).where('userId', '=', actor.person).where('complete', '=', true).where('expiresAt', '>', new Date()).where('seenAt', '>', new Date(Date.now() - IDLE_HOURS * 3_600_000)).orderBy('seenAt', 'desc').execute();
    return rows.map((r) => ({ ...r, current: r.id === actor.session!.id }));
  }
  async endDevice(actor: Actor, id: string): Promise<void> {
    await this.work.read.deleteFrom('sessions').where('userId', '=', actor.person).where('id', '=', id).execute();
  }
}
