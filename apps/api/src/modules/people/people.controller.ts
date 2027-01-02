import { Body, Controller, Delete, Get, HttpCode, Inject, Injectable, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AbsenceBody, conflictsIn, type Grant, id, page, PersonBody } from '@apex/shared';
import { sql } from 'kysely';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import type { Config } from '../../core/config.js';
import type { Trx } from '../../core/db.js';
import { grantsOfU, mustBeFresh, mustBeInside } from '../../core/guard.js';
import { conflict, forbidden, invalid, notFound, wrong } from '../../core/problem.js';
import { CONFIG } from '../../core/tokens.js';
import { changes, type Ctx, Work } from '../../core/work.js';
import { AuthService } from '../auth/auth.service.js';

type Person = z.output<typeof PersonBody>;
const PeopleQuery = page.extend({ search: z.string().trim().max(100).optional(), companyId: id.optional(), active: z.enum(['true', 'false', 'all']).default('true') });
const named = (g: Grant) => `${g.role} ${g.companyId ?? 'all'}`;

@Injectable()
export class PeopleService {
  constructor(
    private readonly work: Work,
    private readonly auth: AuthService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  private base(k: Work['read'] | Trx) {
    return k
      .selectFrom('users as u')
      .leftJoin('users as m', 'm.id', 'u.managerId')
      .select((e) => [
        'u.id', 'u.name', 'u.email', 'u.title', 'u.approvalLimit', 'u.managerId', 'm.name as managerName', 'u.conflictReason', 'u.active', 'u.removedAt', 'u.lastSeenAt',
        sql<boolean>`u.codes_on_at is not null`.as('codesOn'),
        sql<boolean>`u.password_hash is null and u.last_seen_at is null`.as('invited'),
        grantsOfU.as('grants'),
        sql<{ from: string; to: string; standInId: string | null; standInName: string | null } | null>`(select jsonb_build_object('from', a.first_day, 'to', a.last_day, 'standInId', a.stand_in_id, 'standInName', s.name)
          from app.absences a left join app.users s on s.id = a.stand_in_id where a.user_id = u.id and a.last_day >= app.today() order by a.first_day limit 1)`.as('absence'),
        e.lit(1).as('one'),
      ]);
  }

  async list(who: Actor, q: z.output<typeof PeopleQuery>) {
    const mine = who.companies('people.view');
    let base = this.base(this.work.read);
    if (q.active !== 'all') base = base.where('u.active', '=', q.active === 'true');
    if (q.search) base = base.where((e) => e.or([e('u.name', 'ilike', `%${q.search!.replace(/[%_\\]/g, '\\$&')}%`), e('u.email', 'ilike', `%${q.search!.replace(/[%_\\]/g, '\\$&')}%`)]));
    const companies = q.companyId ? [q.companyId] : mine === 'all' ? null : mine;
    if (q.companyId && mine !== 'all' && !mine.includes(q.companyId)) throw notFound('This company');
    // Somebody of one company sees their colleagues and the people who work for all companies.
    if (companies) base = base.where((e) => e.exists(e.selectFrom('grants as x').select('x.role').whereRef('x.userId', '=', 'u.id').where((o) => o.or([o('x.companyId', 'is', null), o('x.companyId', 'in', companies)]))));
    const [rows, count] = await Promise.all([
      base.orderBy('u.name').orderBy('u.id').limit(q.size).offset((q.page - 1) * q.size).execute(),
      this.work.read.selectFrom(base.clearSelect().select('u.id').as('all')).select((e) => e.fn.countAll<number>().as('n')).executeTakeFirstOrThrow(),
    ]);
    return { rows: rows.map(({ one: _, ...r }) => this.shown(who, r)), total: count.n, page: q.page, size: q.size };
  }
  /** Colleagues need to know who somebody is and what they decide. The rest is for the person, for administrators and for those who check them. */
  private shown<T extends { id: string; lastSeenAt: unknown; codesOn: unknown; conflictReason: unknown }>(who: Actor, row: T): T {
    return row.id === who.id || who.somewhere('people.edit') || who.somewhere('audit.view') ? row : { ...row, lastSeenAt: null, codesOn: null, conflictReason: null };
  }

  private async load(k: Work['read'] | Trx, personId: string) {
    const row = await this.base(k).where('u.id', '=', personId).executeTakeFirst();
    if (!row) throw notFound('This person');
    const { one: _, ...rest } = row;
    return rest;
  }

  async one(who: Actor, personId: string) {
    const row = await this.load(this.work.read, personId);
    const mine = who.companies('people.view');
    if (mine !== 'all' && !row.grants.some((g) => g.companyId === null || mine.includes(g.companyId))) throw notFound('This person');
    return this.shown(who, row);
  }

  /** Nobody can give or take a role in a company that they do not look after themselves. */
  private mayGrant(who: Actor, before: readonly Grant[], after: readonly Grant[]): void {
    const was = new Set(before.map(named));
    const is = new Set(after.map(named));
    for (const g of [...before.filter((x) => !is.has(named(x))), ...after.filter((x) => !was.has(named(x)))])
      if (!who.may('people.edit', g.companyId)) throw forbidden('You can give roles only in the companies that you look after.');
  }
  private mustFit(body: Person): void {
    const clash = conflictsIn(body.grants)[0];
    if (clash && !body.conflictReason) throw wrong('conflictReason', `These roles should not belong to one person. ${clash.risk} Change them, or write down why it is needed here.`);
  }

  async add(who: Actor, body: Person) {
    this.mayGrant(who, [], body.grants);
    this.mustFit(body);
    return this.write(() =>
      this.work.run(who, async (ctx) => {
        const { grants, ...fields } = body;
        const row = await ctx.trx.insertInto('users').values(fields).returning(['id', 'email', 'name']).executeTakeFirstOrThrow();
        await ctx.trx.insertInto('grants').values(grants.map((g) => ({ ...g, userId: row.id }))).execute();
        ctx.audit({ action: 'person.added', entity: 'person', entityId: row.id, label: row.name, data: { email: row.email, grants: grants.map(named), approvalLimit: body.approvalLimit, conflictReason: body.conflictReason } });
        await this.auth.invite(ctx, row);
        return { id: row.id };
      }),
    );
  }

  async change(who: Actor, personId: string, body: Person) {
    this.mustFit(body);
    return this.write(() =>
      this.work.run(who, async (ctx) => {
        await ctx.trx.selectFrom('users').select('id').where('id', '=', personId).forUpdate().execute();
        const before = await this.load(ctx.trx, personId);
        // Changing anything about a person of all companies takes somebody of all companies.
        if (!before.grants.some((g) => who.may('people.edit', g.companyId)) && !who.may('people.edit', null)) throw notFound('This person');
        if (before.removedAt) throw conflict('The details of this person were removed. Add them as a new person.');
        this.mayGrant(who, before.grants, body.grants);
        const { grants, ...fields } = body;
        const diff = changes({ ...before, grants: before.grants.map(named).sort() }, { ...fields, grants: grants.map(named).sort() });
        if (!Object.keys(diff).length) return { id: personId };
        if (personId === who.id && (diff.grants || diff.approvalLimit)) throw forbidden('Nobody changes their own roles or limit. Ask another administrator.');
        // With this address somebody could take over the account, and the limit counts in all of their companies.
        if ((diff.email || diff.approvalLimit) && !before.grants.every((g) => who.may('people.edit', g.companyId))) throw forbidden('This person also works for companies that you do not look after. Ask an administrator of all companies.');
        await ctx.trx.updateTable('users').set(fields).where('id', '=', personId).execute();
        if (diff.grants) {
          await ctx.trx.deleteFrom('grants').where('userId', '=', personId).execute();
          await ctx.trx.insertInto('grants').values(grants.map((g) => ({ ...g, userId: personId }))).execute();
          await this.keepAnAdmin(ctx);
        }
        if (diff.email) {
          await ctx.trx.deleteFrom('mailTokens').where('userId', '=', personId).execute();
          ctx.mail(before.email, 'Your sign-in address was changed', `${who.name} changed the address of your Apex AP account to ${body.email}.\n\nIf you did not expect this, tell your administrator now.`);
        }
        ctx.audit({ action: 'person.changed', entity: 'person', entityId: personId, label: body.name, data: diff });
        return { id: personId };
      }),
    );
  }

  private async keepAnAdmin(ctx: Ctx): Promise<void> {
    // Two administrators who remove each other at the same moment must not both succeed.
    await sql`select pg_advisory_xact_lock(hashtext('apex administrators'))`.execute(ctx.trx);
    const left = await ctx.trx.selectFrom('grants as g').innerJoin('users as u', 'u.id', 'g.userId').select('u.id').where('g.role', '=', 'admin').where('g.companyId', 'is', null).where('u.active', '=', true).executeTakeFirst();
    if (!left) throw invalid('At least one active administrator of all companies has to remain.');
  }

  async setActive(who: Actor, personId: string, active: boolean) {
    if (personId === who.id) throw forbidden('You cannot switch off your own account.');
    await this.work.run(who, async (ctx) => {
      await ctx.trx.selectFrom('users').select('id').where('id', '=', personId).forUpdate().execute();
      const before = await this.load(ctx.trx, personId);
      if (!before.grants.every((g) => who.may('people.edit', g.companyId))) throw before.grants.some((g) => who.may('people.view', g.companyId)) ? forbidden('This person also works for companies that you do not look after.') : notFound('This person');
      if (before.active === active) return;
      if (before.removedAt) throw conflict('The details of this person were removed. Add them as a new person.');
      await ctx.trx.updateTable('users').set({ active }).where('id', '=', personId).execute();
      if (!active) {
        // Out at once, on every device.
        await ctx.trx.deleteFrom('sessions').where('userId', '=', personId).execute();
        await ctx.trx.deleteFrom('mailTokens').where('userId', '=', personId).execute();
        await this.keepAnAdmin(ctx);
      }
      ctx.audit({ action: active ? 'person.switched_on' : 'person.switched_off', entity: 'person', entityId: personId, label: before.name });
    });
  }

  /** For somebody who left, when nobody has to know any more who it was. What they decided stays, under a name that says nothing. */
  async removeDetails(who: Actor, personId: string) {
    await this.work.run(who, async (ctx) => {
      await ctx.trx.selectFrom('users').select('id').where('id', '=', personId).forUpdate().execute();
      const person = await this.load(ctx.trx, personId);
      if (!person.grants.every((g) => who.may('people.edit', g.companyId))) throw person.grants.some((g) => who.may('people.view', g.companyId)) ? forbidden('This person also works for companies that you do not look after.') : notFound('This person');
      if (person.active) throw conflict('Switch this person off first.');
      if (person.removedAt) return;
      const code = personId.slice(-6);
      for (const table of ['sessions', 'mailTokens', 'recoveryCodes', 'absences', 'identities'] as const) await ctx.trx.deleteFrom(table).where('userId', '=', personId).execute();
      await ctx.trx.deleteFrom('mails').where('toAddress', '=', person.email).execute();
      await ctx.trx.updateTable('users').set({ name: `Former colleague ${code}`, email: `${personId}@removed.invalid`, title: null, passwordHash: null, conflictReason: null, approvalLimit: null, managerId: null, codesOnAt: null, codesSecret: null, codesLastStep: null, lastSeenAt: null, removedAt: new Date() }).where('id', '=', personId).execute();
      // Without the old name. The entries from before keep it, because nobody can change them.
      ctx.audit({ action: 'person.details_removed', entity: 'person', entityId: personId, label: `Former colleague ${code}` });
    });
  }

  private async mayHelp(who: Actor, personId: string) {
    const person = await this.load(this.work.read, personId);
    if (!person.active || !person.grants.every((g) => who.may('people.edit', g.companyId))) throw notFound('This person');
    return person;
  }
  async inviteAgain(who: Actor, personId: string) {
    const person = await this.mayHelp(who, personId);
    if (!person.invited) throw invalid(`${person.name} has already joined.`);
    await this.work.run(who, async (ctx) => {
      await this.auth.invite(ctx, person);
      ctx.audit({ action: 'person.invited_again', entity: 'person', entityId: personId, label: person.name });
    });
  }
  /** For somebody who lost their phone and the recovery codes. */
  async resetCodes(who: Actor, personId: string) {
    if (personId === who.id) throw forbidden('Ask another administrator.');
    const person = await this.mayHelp(who, personId);
    await this.work.run(who, async (ctx) => {
      await this.auth.stopCodes(ctx, personId, person.name);
      await ctx.trx.deleteFrom('sessions').where('userId', '=', personId).execute();
      ctx.mail(person.email, 'Your sign-in codes were reset', `${who.name} turned off the sign-in codes of your account. Set them up again after your next sign-in.\n\nIf you did not ask for this, tell your administrator now.`);
    });
  }

  // ------------------------------------------------ being away
  async setAbsence(who: Actor, personId: string, body: z.output<typeof AbsenceBody> | null) {
    const person = await this.load(this.work.read, personId);
    if (personId !== who.id && !person.grants.some((g) => who.may('people.edit', g.companyId))) throw notFound('This person');
    // Everybody may say when they are away. Saying it for somebody else gives their decisions to a third person, and that is administration.
    if (personId !== who.id) { mustBeInside(who, this.config); mustBeFresh(who); }
    // A stand-in decides in every company of the person, so arranging that for somebody else takes the rights over all of them.
    if (personId !== who.id && !person.grants.every((g) => who.may('people.edit', g.companyId))) throw forbidden('This person also works for companies that you do not look after. Ask them, or an administrator of all companies.');
    if (body?.standInId === personId) throw wrong('standInId', 'Choose somebody else.');
    if (personId !== who.id && body?.standInId === who.id) throw wrong('standInId', 'You cannot make yourself the stand-in of somebody else. Choose another person.');
    if (body?.standInId) {
      const other = await this.work.read.selectFrom('users').select('active').where('id', '=', body.standInId).executeTakeFirst();
      if (!other?.active) throw wrong('standInId', 'This person does not work here any more.');
    }
    await this.work.run(who, async (ctx) => {
      await ctx.trx.deleteFrom('absences').where('userId', '=', personId).where('lastDay', '>=', sql<string>`app.today()`).execute();
      if (body) await ctx.trx.insertInto('absences').values({ userId: personId, firstDay: body.from, lastDay: body.to, standInId: body.standInId }).execute();
      ctx.audit({ action: body ? 'person.away' : 'person.back', entity: 'person', entityId: personId, label: person.name, data: body ?? {} });
    });
  }

  private async write<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const { code, constraint } = err as { code?: string; constraint?: string };
      if (code === '23505' && constraint === 'users_email') throw conflict('Somebody with this email address is already here. They may be switched off.');
      if (code === '23503') throw invalid('The company or manager you chose no longer exists.');
      if (code === '23514') throw invalid('Nobody can be their own manager.');
      throw err;
    }
  }
}

@ApiTags('People')
@Controller('people')
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get() @Access('people.view') list(@Who() who: Actor, @Query({ schema: PeopleQuery }) q: z.output<typeof PeopleQuery>) {
    return this.people.list(who, q);
  }
  @Get(':id') @Access('people.view') one(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    return this.people.one(who, person);
  }
  @Post() @Access('people.edit', { fresh: true }) add(@Who() who: Actor, @Body({ schema: PersonBody }) body: Person) {
    return this.people.add(who, body);
  }
  @Put(':id') @Access('people.edit', { fresh: true }) change(@Who() who: Actor, @Param('id', { schema: id }) person: string, @Body({ schema: PersonBody }) body: Person) {
    return this.people.change(who, person, body);
  }
  @Post(':id/remove-details') @HttpCode(204) @Access('people.edit', { fresh: true }) async removeDetails(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    await this.people.removeDetails(who, person);
  }
  @Post(':id/switch-off') @HttpCode(204) @Access('people.edit', { fresh: true }) async off(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    await this.people.setActive(who, person, false);
  }
  @Post(':id/switch-on') @HttpCode(204) @Access('people.edit', { fresh: true }) async on(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    await this.people.setActive(who, person, true);
  }
  @Post(':id/invite') @HttpCode(204) @Access('people.edit') async invite(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    await this.people.inviteAgain(who, person);
  }
  @Post(':id/reset-codes') @HttpCode(204) @Access('people.edit', { fresh: true }) async resetCodes(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    await this.people.resetCodes(who, person);
  }
  @Put(':id/absence') @HttpCode(204) @Access('person') async away(@Who() who: Actor, @Param('id', { schema: id }) person: string, @Body({ schema: AbsenceBody }) body: z.output<typeof AbsenceBody>) {
    await this.people.setAbsence(who, person, body);
  }
  @Delete(':id/absence') @HttpCode(204) @Access('person') async back(@Who() who: Actor, @Param('id', { schema: id }) person: string) {
    await this.people.setAbsence(who, person, null);
  }
}
