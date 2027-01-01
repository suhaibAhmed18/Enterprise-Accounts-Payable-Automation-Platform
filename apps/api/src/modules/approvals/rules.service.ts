import { Injectable } from '@nestjs/common';
import { type ApprovalFacts, type Approver, id as uuid, pickRule, type Rule, Rules, text, troubleIn } from '@apex/shared';
import { sql } from 'kysely';
import { z } from 'zod';
import type { Actor } from '../../core/actor.js';
import type { Trx } from '../../core/db.js';
import { grantsOfU } from '../../core/guard.js';
import { changedMeanwhile, conflict, forbidden, invalid, notFound } from '../../core/problem.js';
import { Work } from '../../core/work.js';
import { Flow } from '../invoices/flow.js';

export const GroupBody = z.object({ name: text('the name', 80), members: z.array(uuid).min(1, 'Choose at least one person.').max(200) });
export const DraftBody = z.object({ rules: Rules, note: z.string().trim().max(500).nullish().transform((v) => v || null), /** The version this draft was started from or saved as. */ version: z.number().int() });
export const TryBody = z.object({ rules: Rules });

/** Written by one person, published by another, and never changed afterwards. */
@Injectable()
export class RulesService {
  constructor(
    private readonly work: Work,
    private readonly flow: Flow,
  ) {}

  async overview() {
    const k = this.work.read;
    const [versions, groups] = await Promise.all([
      k.selectFrom('ruleVersions as r').leftJoin('users as c', 'c.id', 'r.createdBy').leftJoin('users as p', 'p.id', 'r.publishedBy').select(['r.id', 'r.version', 'r.state', 'r.rules', 'r.note', 'r.createdAt', 'r.createdBy as createdById', 'c.name as createdBy', 'r.publishedAt', 'p.name as publishedBy']).orderBy('r.version', 'desc').limit(50).execute(),
      this.groups(),
    ]);
    const draft = versions.find((v) => v.state === 'draft');
    return { live: versions.find((v) => v.state === 'live') ?? null, draft: draft ? { ...draft, trouble: await this.trouble(k, draft.rules as unknown as Rule[]) } : null, old: versions.filter((v) => v.state === 'old').map(({ rules: _, ...v }) => v), groups };
  }
  /** Everything a rule can point to, for the lists in the editor. Suppliers are looked up while somebody types, so only the ones in use are here. */
  async choices(who: Actor) {
    const k = this.work.read;
    const list = (table: 'branches' | 'departments') => k.selectFrom(`${table} as x` as 'branches as x').innerJoin('companies as c', 'c.id', 'x.companyId').select(['x.id', 'x.companyId', 'x.name', 'c.name as companyName']).where('x.active', '=', true).orderBy('c.name').orderBy('x.name').execute();
    const [companies, branches, departments, costCenters, accounts, people, groups, versions] = await Promise.all([
      k.selectFrom('companies').select(['id', 'name']).where('active', '=', true).orderBy('name').execute(),
      list('branches'),
      list('departments'),
      k.selectFrom('costCenters as x').innerJoin('companies as c', 'c.id', 'x.companyId').select(['x.id', 'x.companyId', 'x.code', 'x.name', 'c.name as companyName']).where('x.active', '=', true).orderBy('c.name').orderBy('x.code').execute(),
      k.selectFrom('accounts as x').innerJoin('companies as c', 'c.id', 'x.companyId').select(['x.id', 'x.companyId', 'x.number', 'x.name', 'c.name as companyName']).where('x.active', '=', true).orderBy('c.name').orderBy('x.number').execute(),
      k.selectFrom('users as u').select(['u.id', 'u.name', 'u.title', 'u.active', grantsOfU.as('grants')]).where((e) => e.exists(e.selectFrom('grants as g').select('g.role').whereRef('g.userId', '=', 'u.id').where('g.role', 'in', ['approver', 'controller', 'lead', 'purchasing']))).orderBy('u.name').execute(),
      this.groups(),
      k.selectFrom('ruleVersions').select('rules').where('state', 'in', ['live', 'draft']).execute(),
    ]);
    const rules = versions.flatMap((v) => v.rules as unknown as Rule[]);
    const used = [...new Set(rules.flatMap((r) => r.when.flatMap((c) => (c.field === 'supplier' ? c.values : []))))];
    const suppliers = used.length ? await k.selectFrom('suppliers').select(['id', 'name']).where('id', 'in', used).execute() : [];
    // The rules count for everybody, so everybody who may read them gets the names in them. Of other companies they see no more than that.
    const mine = who.companies('rules.view');
    const named = new Set(rules.flatMap((r) => [...r.when.flatMap((c) => ('values' in c ? c.values : [])), ...r.steps.flatMap((s) => s.approvers.flatMap((a) => ('id' in a ? a.id : [])))]));
    const only = <T extends { id: string }>(rows: T[], companyOf: (row: T) => (string | null)[]) => rows.filter((r) => mine === 'all' || named.has(r.id) || companyOf(r).some((c) => c === null || mine.includes(c)));
    return {
      companies: only(companies, (c) => [c.id]), branches: only(branches, (x) => [x.companyId]), departments: only(departments, (x) => [x.companyId]), costCenters: only(costCenters, (x) => [x.companyId]), accounts: only(accounts, (x) => [x.companyId]),
      suppliers, people: only(people, (p) => p.grants.map((g) => g.companyId)).map(({ grants: _, ...p }) => p), groups,
    };
  }
  async version(id: string) {
    const v = await this.work.read.selectFrom('ruleVersions').selectAll().where('id', '=', id).executeTakeFirst();
    if (!v) throw notFound('This version');
    return v;
  }

  /** What the rules themselves get wrong, and people or groups that no longer exist. */
  private async trouble(k: Work['read'] | Trx, rules: Rule[]) {
    const out = troubleIn(rules);
    const people = new Set((await k.selectFrom('users').select('id').where('active', '=', true).execute()).map((u) => u.id));
    const groups = new Map((await sql<{ id: string; n: number }>`select g.id, count(u.id)::int as n from app.approver_groups g left join app.approver_group_members m on m.group_id = g.id left join app.users u on u.id = m.user_id and u.active group by g.id`.execute(k)).rows.map((g) => [g.id, g.n]));
    const bad = (a: Approver) => (a.kind === 'person' && !people.has(a.id) ? 'Somebody in the step "%" no longer works here.' : a.kind === 'group' && !groups.get(a.id) ? 'A group in the step "%" is empty or was deleted.' : null);
    for (const r of rules) for (const s of r.steps) for (const a of s.approvers) { const m = bad(a); if (m) out.push({ ruleId: r.id, serious: true, message: m.replace('%', s.name) }); }
    return out;
  }

  async saveDraft(who: Actor, body: z.output<typeof DraftBody>) {
    who.must('rules.edit', null, 'Approval rules count for all companies, so only a finance controller of all companies can change them.');
    return this.work.run(who, async (ctx) => {
      await sql`select pg_advisory_xact_lock(hashtext('apex rules'))`.execute(ctx.trx);
      const draft = await ctx.trx.selectFrom('ruleVersions').select(['id', 'version']).where('state', '=', 'draft').executeTakeFirst();
      const last = await ctx.trx.selectFrom('ruleVersions').select((e) => e.fn.max('version').as('v')).executeTakeFirst();
      const expected = draft?.version ?? Number(last?.v ?? 0);
      if (body.version !== expected) throw changedMeanwhile();
      const values = { rules: JSON.stringify(body.rules), note: body.note, createdBy: who.person, createdAt: new Date() };
      // A new id each time it is saved: whoever publishes it names the draft that they have read, not one that was changed a moment later.
      const row = draft
        ? await ctx.trx.updateTable('ruleVersions').set({ ...values, id: sql<string>`uuidv7()` }).where('id', '=', draft.id).returning(['id', 'version']).executeTakeFirstOrThrow()
        : await ctx.trx.insertInto('ruleVersions').values({ ...values, state: 'draft', version: expected + 1 }).returning(['id', 'version']).executeTakeFirstOrThrow();
      ctx.audit({ action: 'rules.saved', entity: 'rules', entityId: row.id, label: `Version ${row.version}`, data: { rules: body.rules.map((r) => r.name), note: body.note } });
      return { ...row, trouble: await this.trouble(ctx.trx, body.rules) };
    });
  }
  async dropDraft(who: Actor) {
    who.must('rules.edit', null);
    await this.work.run(who, async (ctx) => {
      const gone = await ctx.trx.deleteFrom('ruleVersions').where('state', '=', 'draft').returning(['id', 'version']).executeTakeFirst();
      if (gone) ctx.audit({ action: 'rules.dropped', entity: 'rules', entityId: gone.id, label: `Version ${gone.version}` });
    });
  }

  /** Whether there is somebody else who could do what this person may not do alone. */
  private async another(trx: Trx, who: Actor): Promise<boolean> {
    return (await trx.selectFrom('grants as g').innerJoin('users as u', 'u.id', 'g.userId').select('u.id').where('g.role', '=', 'controller').where('g.companyId', 'is', null).where('u.active', '=', true).where('u.id', '<>', who.person).executeTakeFirst()) !== undefined;
  }

  async publish(who: Actor, draftId: string) {
    who.must('rules.edit', null, 'Only a finance controller of all companies can publish rules.');
    await this.work.run(who, async (ctx) => {
      await sql`select pg_advisory_xact_lock(hashtext('apex rules'))`.execute(ctx.trx);
      const draft = await ctx.trx.selectFrom('ruleVersions').selectAll().where('id', '=', draftId).where('state', '=', 'draft').forUpdate().executeTakeFirst();
      if (!draft) throw conflict('Somebody changed, published or dropped this draft in the meantime. Load the page again to see what it says now.');
      // Otherwise one person could write a rule that sends everything to themselves.
      if (draft.createdBy === who.id && (await this.another(ctx.trx, who))) throw forbidden('You wrote these rules, so another finance controller has to publish them.');
      const bad = (await this.trouble(ctx.trx, draft.rules as unknown as Rule[])).find((t) => t.serious);
      if (bad) throw invalid(bad.message);
      await ctx.trx.updateTable('ruleVersions').set({ state: 'old' }).where('state', '=', 'live').execute();
      await ctx.trx.updateTable('ruleVersions').set({ state: 'live', publishedBy: who.person, publishedAt: new Date() }).where('id', '=', draft.id).execute();
      ctx.audit({ action: 'rules.published', entity: 'rules', entityId: draft.id, label: `Version ${draft.version}`, data: { rules: draft.rules, alone: draft.createdBy === who.id } });
      // Approvals that run keep their rules. Only invoices that found nobody try again.
      await this.flow.again(ctx, sql<boolean>`exists (select 1 from app.problems p where p.invoice_id = i.id and p.kind = 'approver' and p.state = 'open')`, true);
    });
  }

  /** Plays the rules against the invoices of the last 90 days: who would have been asked, and what changes. */
  async tryOut(who: Actor, rules: Rule[]) {
    const mine = who.companies('invoices.view');
    const k = this.work.read;
    const kept = (await k.selectFrom('ruleVersions').select('rules').where('state', '=', 'live').executeTakeFirst())?.rules;
    // The database keeps the parts of a rule in an order of its own. Read again, they can be compared.
    const live = kept ? Rules.parse(kept) : undefined;
    const rows = (await sql<ApprovalFacts & { id: string; number: string; supplierName: string; currency: string; total: string }>`
      select i.id, i.number, s.name as supplier_name, i.currency, i.total, case when i.currency = c.currency then i.total end as amount, i.company_id as company, i.branch_id as branch, i.department_id as department, i.supplier_id as supplier, i.order_id is not null as has_order,
        exists (select 1 from app.problems p where p.invoice_id = i.id and p.state = 'accepted') as accepted,
        coalesce((select jsonb_agg(distinct l.cost_center_id) from app.invoice_lines l where l.invoice_id = i.id and l.cost_center_id is not null), '[]') as cost_centers,
        coalesce((select jsonb_agg(distinct l.account_id) from app.invoice_lines l where l.invoice_id = i.id and l.account_id is not null), '[]') as accounts
      from app.invoices i join app.suppliers s on s.id = i.supplier_id join app.companies c on c.id = i.company_id
      where i.total is not null and i.state <> 'rejected' and i.received_at > now() - interval '90 days' ${mine === 'all' ? sql`` : sql`and i.company_id = any(${mine}::uuid[])`}
      order by i.received_at desc limit 5000`.execute(k)).rows;
    const counts = new Map<string, number>();
    const changed: { id: string; number: string; supplierName: string; amount: string; currency: string; before: string | null; after: string | null }[] = [];
    let without = 0;
    for (const f of rows) {
      const after = pickRule(rules, f);
      if (after) counts.set(after.id, (counts.get(after.id) ?? 0) + 1); else without += 1;
      const before = live ? pickRule(live, f) : null;
      if (live && JSON.stringify(before?.steps) !== JSON.stringify(after?.steps) && changed.length < 50) changed.push({ id: f.id, number: f.number, supplierName: f.supplierName, amount: f.total, currency: f.currency, before: before?.name ?? null, after: after?.name ?? null });
    }
    return { invoices: rows.length, without, perRule: rules.map((r) => ({ ruleId: r.id, invoices: counts.get(r.id) ?? 0 })), changed, trouble: await this.trouble(k, rules) };
  }

  // ------------------------------------------------ groups, such as "Directors"
  async groups() {
    return (await sql<{ id: string; name: string; members: { id: string; name: string; active: boolean }[] }>`select g.id, g.name, coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'active', u.active) order by u.name) filter (where u.id is not null), '[]') as members
      from app.approver_groups g left join app.approver_group_members m on m.group_id = g.id left join app.users u on u.id = m.user_id group by g.id order by g.name`.execute(this.work.read)).rows;
  }
  async saveGroup(who: Actor, groupId: string | null, body: z.output<typeof GroupBody>) {
    who.must('rules.edit', null, 'Only a finance controller of all companies can change groups.');
    const wanted = new Set(body.members);
    return this.work.run(who, async (ctx) => {
      await sql`select pg_advisory_xact_lock(hashtext('apex rules'))`.execute(ctx.trx);
      const had = groupId ? await ctx.trx.selectFrom('approverGroupMembers as m').innerJoin('users as u', 'u.id', 'm.userId').select(['u.id', 'u.active']).where('m.groupId', '=', groupId).execute() : [];
      if (wanted.has(who.person)) {
        // Joining a group is the same as getting the right to approve, so nobody lets themselves in.
        if (!had.some((m) => m.id === who.id)) throw forbidden('You cannot add yourself to a group of approvers. Ask another finance controller.');
        // Where the whole group has to agree, sending the others away is the same as deciding alone.
        const other = had.some((m) => m.active && !wanted.has(m.id)) || body.members.some((id) => !had.some((m) => m.id === id));
        if (other && (await this.another(ctx.trx, who))) throw forbidden('You belong to this group, so another finance controller has to change who is in it.');
      }
      const row = groupId ? await ctx.trx.updateTable('approverGroups').set({ name: body.name }).where('id', '=', groupId).returning('id').executeTakeFirst() : await ctx.trx.insertInto('approverGroups').values({ name: body.name }).returning('id').executeTakeFirst();
      if (!row) throw notFound('This group');
      await ctx.trx.deleteFrom('approverGroupMembers').where('groupId', '=', row.id).execute();
      await ctx.trx.insertInto('approverGroupMembers').values([...wanted].map((userId) => ({ groupId: row.id, userId }))).execute();
      const names = await ctx.trx.selectFrom('users').select('name').where('id', 'in', body.members).orderBy('name').execute();
      ctx.audit({ action: groupId ? 'group.changed' : 'group.added', entity: 'group', entityId: row.id, label: body.name, data: { members: names.map((n) => n.name) } });
      return { id: row.id };
    }).catch((err) => {
      if ((err as { code?: string }).code === '23505') throw conflict('There is already a group with this name.');
      if ((err as { code?: string }).code === '23503') throw invalid('Somebody you chose is no longer here.');
      throw err;
    });
  }
}
