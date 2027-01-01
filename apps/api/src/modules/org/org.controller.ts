import { Body, Controller, Get, Injectable, Param, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { BranchBody, CompanyBody, DepartmentBody, email, id, text } from '@apex/shared';
import { sql } from 'kysely';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { changedMeanwhile, conflict, invalid, notFound } from '../../core/problem.js';
import { changes, type Ctx, Work } from '../../core/work.js';
import { companySignInWorks } from '../sso/works.js';

const TAKEN: Record<string, string> = {
  companies_code: 'Another company has this code already.',
  companies_name: 'Another company has this name already.',
  branches_name: 'This company already has a branch with this name.',
  departments_name: 'This company already has a department with this name.',
};
export const SettingsBody = z.object({
  name: text('a name', 80),
  timeZone: z.string().refine((z) => Intl.supportedValuesOf('timeZone').includes(z) || z === 'UTC', 'Choose a time zone from the list.'),
  codesRequired: z.boolean(),
  passwordSignIn: z.boolean(),
  /** Whom people ask about their data. Left out when it stays as it is. */
  privacyContact: z.preprocess((v) => (v === '' ? null : v), email.nullable()).optional(),
  version: z.number().int().optional(),
});

/** A backup runs every day. After this many hours one is missing. */
export const LATE_HOURS = 30;

@Injectable()
export class OrgService {
  constructor(private readonly work: Work) {}

  /** Everything at once. Even a large group has only a few hundred of these. */
  async tree(who: Actor) {
    const mine = who.companies('org.view');
    const k = this.work.read;
    const only = <T extends { companyId?: string; id: string }>(rows: T[]) => (mine === 'all' ? rows : rows.filter((r) => mine.includes(r.companyId ?? r.id)));
    const [companies, branches, departments] = await Promise.all([
      k.selectFrom('companies').selectAll().orderBy('name').execute(),
      k.selectFrom('branches').selectAll().orderBy('name').execute(),
      k.selectFrom('departments as d').leftJoin('users as u', 'u.id', 'd.managerId').selectAll('d').select('u.name as managerName').orderBy('d.name').execute(),
    ]);
    return { companies: only(companies), branches: only(branches), departments: only(departments) };
  }

  async saveCompany(who: Actor, companyId: string | null, body: z.output<typeof CompanyBody>) {
    // A new company belongs to nobody yet, so only somebody who looks after all of them can add one.
    who.must('org.edit', companyId, companyId ? undefined : 'Only an administrator of all companies can add one.');
    return this.save(who, 'companies', 'company', companyId, body, null);
  }
  async saveBranch(who: Actor, branchId: string | null, body: z.output<typeof BranchBody>) {
    who.see('org.edit', body.companyId, 'This company');
    return this.save(who, 'branches', 'branch', branchId, body, body.companyId);
  }
  async saveDepartment(who: Actor, departmentId: string | null, body: z.output<typeof DepartmentBody>) {
    who.see('org.edit', body.companyId, 'This company');
    return this.save(who, 'departments', 'department', departmentId, body, body.companyId);
  }

  private async save(who: Actor, table: 'companies' | 'branches' | 'departments', entity: string, rowId: string | null, given: Record<string, unknown> & { name: string; version?: number }, companyId: string | null) {
    const { version, ...rest } = given;
    const body = rest as Record<string, unknown> & { name: string };
    try {
      return await this.work.run(who, async (ctx: Ctx) => {
        // The three tables share these columns. Kysely cannot follow a table name that changes, hence the plain types.
        const k = ctx.trx as unknown as { updateTable(t: string): any; insertInto(t: string): any; selectFrom(t: string): any };
        if (!rowId) {
          const row: { id: string } = await k.insertInto(table).values(body).returning('id').executeTakeFirstOrThrow();
          ctx.audit({ action: `${entity}.added`, entity, entityId: row.id, companyId: companyId ?? row.id, label: body.name, data: body });
          return { id: row.id };
        }
        const before = await k.selectFrom(table).selectAll().where('id', '=', rowId).forUpdate().executeTakeFirst();
        if (!before || (companyId && before.companyId !== companyId)) throw notFound('This entry');
        if (version !== undefined && version !== before.version) throw changedMeanwhile();
        const diff = changes(before, body);
        if (Object.keys(diff).length) {
          await k.updateTable(table).set({ ...body, version: before.version + 1 }).where('id', '=', rowId).execute();
          ctx.audit({ action: `${entity}.changed`, entity, entityId: rowId, companyId: companyId ?? rowId, label: body.name, data: diff });
        }
        return { id: rowId };
      });
    } catch (err) {
      const { constraint, code } = err as { constraint?: string; code?: string };
      if (code === '23505' && constraint && TAKEN[constraint]) throw conflict(TAKEN[constraint]);
      if (code === '23503') throw invalid('The branch or manager you chose no longer exists.');
      throw err;
    }
  }

  /** How far the setup has come, for administrators who start with an empty installation. */
  async start() {
    return (await sql<{ companies: number; people: number; controllers: number; connected: boolean; mailboxes: number; rules: boolean; invoices: number }>`select
      (select count(*)::int from app.companies where active) as companies,
      (select count(*)::int from app.users where active) as people,
      (select count(distinct g.user_id)::int from app.grants g join app.users u on u.id = g.user_id and u.active where g.role = 'controller' and g.company_id is null) as controllers,
      exists (select 1 from app.companies where active and connection_id is not null) as connected,
      (select count(*)::int from app.mailboxes where active) as mailboxes,
      exists (select 1 from app.rule_versions where state = 'live') as rules,
      (select count(*)::int from (select 1 from app.invoices limit 1) x) as invoices`.execute(this.work.read)).rows[0]!;
  }
  /** What the backup last did. Null when no backup was ever made. */
  async backups() {
    const last = (kind: 'backup' | 'check', good: boolean | null) => this.work.read.selectFrom('backups').select(['startedAt', 'endedAt', 'good', 'note', 'bytes']).where('kind', '=', kind).$if(good !== null, (q) => q.where('good', '=', good!)).orderBy('startedAt', 'desc').limit(1).executeTakeFirst().then((r) => r ?? null);
    const [latest, good, check] = await Promise.all([last('backup', null), last('backup', true), last('check', null)]);
    return { latest, good, check, late: Boolean(latest) && (!good || Date.now() - good.startedAt.getTime() > LATE_HOURS * 3_600_000) };
  }
  async settings() {
    const { one: _, updatedAt: __, data: ___, ...rest } = await this.work.read.selectFrom('settings').selectAll().executeTakeFirstOrThrow();
    return rest;
  }
  async saveSettings(who: Actor, { version, ...body }: z.output<typeof SettingsBody>) {
    who.must('settings.edit', null, 'Only an administrator of all companies can change this.');
    await this.work.run(who, async (ctx) => {
      const before = await ctx.trx.selectFrom('settings').selectAll().forUpdate().executeTakeFirstOrThrow();
      if (version !== undefined && version !== before.version) throw changedMeanwhile();
      const diff = changes(before, body);
      if (!Object.keys(diff).length) return;
      if (before.passwordSignIn && !body.passwordSignIn && !(await companySignInWorks(ctx.trx))) throw conflict('Nobody could sign in any more. Set up a company account below, switch it on, and sign in with it once as an administrator. Then switch off passwords.');
      await ctx.trx.updateTable('settings').set({ ...body, version: before.version + 1, updatedAt: new Date() }).execute();
      // Out at once, as when a company account is switched off. Administrators keep their password, see auth.service.ts.
      if (before.passwordSignIn && !body.passwordSignIn) await ctx.trx.deleteFrom('sessions').where('signedInWith', '=', 'password').where((e) => e.not(e.exists(e.selectFrom('grants as g').select('g.role').whereRef('g.userId', '=', 'sessions.userId').where('g.role', '=', 'admin')))).execute();
      ctx.audit({ action: 'settings.changed', entity: 'settings', label: body.name, data: diff });
    });
  }
}

@ApiTags('Companies')
@Controller()
export class OrgController {
  constructor(private readonly org: OrgService) {}

  @Get('org') @Access('org.view') tree(@Who() who: Actor) {
    return this.org.tree(who);
  }
  @Post('companies') @Access('org.edit') addCompany(@Who() who: Actor, @Body({ schema: CompanyBody }) body: z.output<typeof CompanyBody>) {
    return this.org.saveCompany(who, null, body);
  }
  @Put('companies/:id') @Access('org.edit') company(@Who() who: Actor, @Param('id', { schema: id }) row: string, @Body({ schema: CompanyBody }) body: z.output<typeof CompanyBody>) {
    return this.org.saveCompany(who, row, body);
  }
  @Post('branches') @Access('org.edit') addBranch(@Who() who: Actor, @Body({ schema: BranchBody }) body: z.output<typeof BranchBody>) {
    return this.org.saveBranch(who, null, body);
  }
  @Put('branches/:id') @Access('org.edit') branch(@Who() who: Actor, @Param('id', { schema: id }) row: string, @Body({ schema: BranchBody }) body: z.output<typeof BranchBody>) {
    return this.org.saveBranch(who, row, body);
  }
  @Post('departments') @Access('org.edit') addDepartment(@Who() who: Actor, @Body({ schema: DepartmentBody }) body: z.output<typeof DepartmentBody>) {
    return this.org.saveDepartment(who, null, body);
  }
  @Put('departments/:id') @Access('org.edit') department(@Who() who: Actor, @Param('id', { schema: id }) row: string, @Body({ schema: DepartmentBody }) body: z.output<typeof DepartmentBody>) {
    return this.org.saveDepartment(who, row, body);
  }
  @Get('settings') @Access('settings.edit') settings() {
    return this.org.settings();
  }
  @Get('start') @Access('settings.edit') start() {
    return this.org.start();
  }
  @Get('settings/backups') @Access('settings.edit') backups() {
    return this.org.backups();
  }
  @Put('settings') @Access('settings.edit', { fresh: true }) async saveSettings(@Who() who: Actor, @Body({ schema: SettingsBody }) body: z.output<typeof SettingsBody>) {
    await this.org.saveSettings(who, body);
    return this.org.settings();
  }
}
