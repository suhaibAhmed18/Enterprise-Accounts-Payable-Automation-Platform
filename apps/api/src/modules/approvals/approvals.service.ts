import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { type ApprovalFacts, type Approver, assign, type Candidate, type Finding, pickRule, type Rule, showMoney, type Step } from '@apex/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import { ApproveBody, RejectBody } from '@apex/shared';
import type { Actor } from '../../core/actor.js';
import type { Config } from '../../core/config.js';
import type { Trx } from '../../core/db.js';
import { changedMeanwhile, conflict, forbidden, invalid, notFound } from '../../core/problem.js';
import { CONFIG } from '../../core/tokens.js';
import { type Ctx, Work } from '../../core/work.js';
import { Owners } from '../invoices/owners.js';

const sayDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric' });

@Injectable()
export class ApprovalsService {
  /** Checks an invoice once more. Set by the invoices module, which knows how. */
  recheck: (ctx: Ctx, invoiceId: string) => Promise<void> = async () => {};

  constructor(
    private readonly work: Work,
    private readonly owners: Owners,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Everything that an approver decides about. When any of it changes, they have to decide again. */
  private async facts(trx: Trx, invoiceId: string, accepted: boolean) {
    const v = await trx.selectFrom('invoices as i').innerJoin('suppliers as s', 's.id', 'i.supplierId').innerJoin('companies as c', 'c.id', 'i.companyId').select(['i.id', 'i.number', 'i.companyId', 'c.name as companyName', 'c.currency as companyCurrency', 'i.branchId', 'i.departmentId', 'i.supplierId', 's.name as supplierName', 'i.total', 'i.tax', 'i.freight', 'i.currency', 'i.invoiceDate', 'i.dueDate', 'i.orderId', 'i.bankMac', 'i.state', 'i.version']).where('i.id', '=', invoiceId).executeTakeFirstOrThrow();
    const lines = await trx.selectFrom('invoiceLines').select(['description', 'quantity', 'unitPrice', 'amount', 'accountId', 'costCenterId']).where('invoiceId', '=', invoiceId).orderBy('lineNo').execute();
    const facts: ApprovalFacts = { amount: v.currency === v.companyCurrency ? v.total! : null, company: v.companyId, branch: v.branchId, department: v.departmentId, supplier: v.supplierId!, costCenters: lines.flatMap((l) => l.costCenterId ?? []), accounts: lines.flatMap((l) => l.accountId ?? []), hasOrder: v.orderId !== null, accepted };
    const fingerprint = createHash('sha256').update(JSON.stringify([v.number, v.companyId, v.supplierId, v.branchId, v.departmentId, v.total, v.tax, v.freight, v.currency, v.invoiceDate, v.dueDate, v.orderId, v.bankMac?.toString('hex'), lines])).digest('hex');
    return { v, facts, fingerprint };
  }

  async cancel(ctx: Ctx, invoiceId: string): Promise<void> {
    const open = await ctx.trx.updateTable('approvals').set({ state: 'canceled', endedAt: new Date() }).where('invoiceId', '=', invoiceId).where('state', '=', 'open').returning('id').execute();
    for (const a of open) await sql`update app.approval_tasks t set state = 'skipped', decided_at = now() from app.approval_steps s where s.id = t.step_id and s.approval_id = ${a.id} and t.state = 'open'`.execute(ctx.trx);
  }

  /** Starts the approval when there is none, goes on when there is one, and starts again when the invoice changed. */
  async ensure(ctx: Ctx, invoiceId: string, accepted: boolean): Promise<void> {
    const { v, facts, fingerprint } = await this.facts(ctx.trx, invoiceId, accepted);
    let open = await ctx.trx.selectFrom('approvals').selectAll().where('invoiceId', '=', invoiceId).where('state', '=', 'open').executeTakeFirst();
    if (open && open.fingerprint !== fingerprint) {
      await this.cancel(ctx, invoiceId);
      ctx.audit({ action: 'invoice.approval_restarted', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number });
      open = undefined;
    }
    if (!open) {
      const live = await ctx.trx.selectFrom('ruleVersions').select(['id', 'rules', 'version']).where('state', '=', 'live').executeTakeFirst();
      const rule = live && pickRule(live.rules as unknown as Rule[], facts);
      if (!live || !rule) return this.stuck(ctx, v, { head: 'There are no approval rules yet.', why: 'Without rules nobody can be asked, so this invoice waits.', next: 'A finance controller publishes approval rules.' });
      open = await ctx.trx.insertInto('approvals').values({ invoiceId, ruleVersionId: live.id, ruleName: rule.name, fingerprint }).returningAll().executeTakeFirstOrThrow();
      await ctx.trx.insertInto('approvalSteps').values(rule.steps.map((s, position) => ({ approvalId: open!.id, position, name: s.name, need: s.need }))).execute();
      ctx.audit({ action: 'invoice.approval_started', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number, data: { rule: rule.name, version: live.version } });
    }
    if (v.state !== 'approval') await ctx.trx.updateTable('invoices').set({ state: 'approval' }).where('id', '=', invoiceId).execute();
    await this.proceed(ctx, open.id, v, facts);
  }

  private async proceed(ctx: Ctx, approvalId: string, v: Awaited<ReturnType<ApprovalsService['facts']>>['v'], facts: ApprovalFacts): Promise<void> {
    const approval = await ctx.trx.selectFrom('approvals as a').innerJoin('ruleVersions as r', 'r.id', 'a.ruleVersionId').select(['a.ruleName', 'r.rules']).where('a.id', '=', approvalId).executeTakeFirstOrThrow();
    const rule = (approval.rules as unknown as Rule[]).find((r) => r.name === approval.ruleName)!;
    for (;;) {
      const step = await ctx.trx.selectFrom('approvalSteps').selectAll().where('approvalId', '=', approvalId).where('state', '<>', 'done').orderBy('position').limit(1).executeTakeFirst();
      if (!step) return this.finish(ctx, approvalId, v);
      const answer = await this.ask(ctx, rule.steps[step.position]!, step, v, facts);
      if (answer === 'done') {
        await ctx.trx.updateTable('approvalTasks').set({ state: 'skipped', decidedAt: new Date() }).where('stepId', '=', step.id).where('state', '=', 'open').execute();
        await ctx.trx.updateTable('approvalSteps').set({ state: 'done' }).where('id', '=', step.id).execute();
        continue;
      }
      if (answer !== 'waiting') return this.stuck(ctx, v, answer);
      await ctx.trx.updateTable('problems').set({ state: 'gone', endedAt: new Date() }).where('invoiceId', '=', v.id).where('kind', '=', 'approver').where('state', '=', 'open').execute();
      return;
    }
  }

  /**
   * Brings the tasks of a step in line with who can decide today, and says how far the step is. Counts who is still missing, not
   * which tasks are left: somebody who is away has no task, and a step where everybody has to agree must still wait for them.
   */
  private async ask(ctx: Ctx, wanted: Step, step: { id: string; state: string; name: string }, v: { id: string; companyId: string; total: string | null; number: string | null; supplierName: string; currency: string; companyCurrency: string }, facts: ApprovalFacts): Promise<'done' | 'waiting' | Record<string, unknown>> {
    const tasks = await ctx.trx.selectFrom('approvalTasks').select(['id', 'userId', 'insteadOf', 'state']).where('stepId', '=', step.id).orderBy('createdAt').execute();
    const yes = tasks.filter((t) => t.state === 'approved');
    if (yes.length && wanted.need === 'one') return 'done';

    const passed = new Map(tasks.filter((t) => t.state === 'passed').map((t) => [t.userId, tasks.findLast((n) => n.insteadOf === t.userId && n.state !== 'passed')?.userId ?? tasks.findLast((n) => n.insteadOf === t.userId)?.userId]));
    const follow = (id: string) => { let now = id; for (let i = 0; i < 10; i += 1) { const next = passed.get(now); if (!next || next === now) break; now = next; } return now; };
    const covered = new Set(yes.flatMap((t) => [t.userId, t.insteadOf]));
    const missing = [...new Set((await this.meant(ctx.trx, wanted.approvers, facts)).map(follow))].filter((m) => !covered.has(m));
    const people = await this.people(ctx.trx, v, missing);
    const found = assign(missing, people, facts.amount, 'one');
    // Where everybody has to agree, each has one voice: somebody who has agreed already cannot do it again for a colleague who is away.
    const twice = found.tasks.filter((n) => wanted.need === 'all' && n.insteadOf && yes.some((t) => t.userId === n.userId));
    const able = found.tasks.filter((n) => !twice.includes(n));
    const out = [...found.out, ...twice.map((n) => ({ userId: n.insteadOf!, why: 'away' as const }))];
    // Without these two kinds of people a step for everybody cannot end. The others have nothing to say here any more.
    const blocking = wanted.need === 'all' ? out.filter((o) => o.why === 'away' || o.why === 'limit') : [];
    // First of all, whoever may not decide any more is not asked any more, also when nobody is left.
    const standing = tasks.filter((t) => t.state === 'open');
    for (const t of standing) if (!able.some((n) => n.userId === t.userId)) await ctx.trx.updateTable('approvalTasks').set({ state: 'skipped', decidedAt: new Date() }).where('id', '=', t.id).execute();
    if (!able.length && !blocking.length) return yes.length ? 'done' : this.nobody(out, people, step.name, v);

    for (const n of able) {
      if (standing.some((t) => t.userId === n.userId)) continue;
      const from = tasks.find((t) => t.state === 'passed' && follow(t.userId) === n.userId);
      await ctx.trx.insertInto('approvalTasks').values({ stepId: step.id, userId: n.userId, insteadOf: n.insteadOf ?? from?.userId ?? null }).execute();
      await this.tell(ctx, n.userId, v, n.insteadOf ? people.get(n.insteadOf)?.name : undefined);
    }
    if (step.state !== 'open') await ctx.trx.updateTable('approvalSteps').set({ state: 'open', openedAt: new Date() }).where('id', '=', step.id).execute();
    return blocking.length ? this.nobody(blocking, people, step.name, v) : 'waiting';
  }

  private async tell(ctx: Ctx, userId: string, v: { id: string; number: string | null; supplierName: string; total: string | null; currency: string }, insteadOf?: string): Promise<void> {
    const to = await ctx.trx.selectFrom('users').select(['name', 'email']).where('id', '=', userId).executeTakeFirstOrThrow();
    ctx.mail(to.email, `Please approve: ${v.supplierName}, ${showMoney(v.total!, v.currency)}`, `Hello ${to.name},\n\ninvoice ${v.number} from ${v.supplierName} over ${showMoney(v.total!, v.currency)} is waiting for your decision${insteadOf ? `, because you stand in for ${insteadOf}` : ''}.\n\n${this.config.APP_URL}/approvals/${v.id}`);
  }

  private async meant(trx: Trx, approvers: readonly Approver[], f: ApprovalFacts): Promise<string[]> {
    const out: string[] = [];
    for (const a of approvers) {
      if (a.kind === 'person') out.push(a.id);
      if (a.kind === 'group') out.push(...(await trx.selectFrom('approverGroupMembers').select('userId').where('groupId', '=', a.id).orderBy('userId').execute()).map((r) => r.userId));
      if (a.kind === 'role') out.push(...(await trx.selectFrom('grants').select('userId').distinct().where('role', '=', a.role).where((e) => e.or([e('companyId', 'is', null), e('companyId', '=', f.company)])).orderBy('userId').execute()).map((r) => r.userId));
      if (a.kind === 'departmentManager' && f.department) { const d = await trx.selectFrom('departments').select('managerId').where('id', '=', f.department).executeTakeFirst(); if (d?.managerId) out.push(d.managerId); }
    }
    return out;
  }

  private async people(trx: Trx, v: { id: string; companyId: string }, ids: string[]): Promise<Map<string, Candidate>> {
    if (!ids.length) return new Map();
    // Stand-ins are needed too, and one level is enough: nobody stands in for a stand-in.
    const rows = await sql<{ id: string; name: string; active: boolean; belongs: boolean; limit: string | null; until: string | null; standIn: string | null; hands: boolean }>`
      with wanted as (select unnest(${ids}::uuid[]) as id), every as (select id from wanted union select a.stand_in_id from app.absences a join wanted w on w.id = a.user_id where a.stand_in_id is not null)
      select u.id, u.name, u.active, u.approval_limit as limit, a.last_day as until, a.stand_in_id as stand_in,
        exists (select 1 from app.grants g where g.user_id = u.id and g.role in ('approver', 'controller', 'lead', 'purchasing') and (g.company_id is null or g.company_id = ${v.companyId})) as belongs,
        exists (select 1 from app.invoice_hands h where h.invoice_id = ${v.id} and h.user_id = u.id) as hands
      from every e join app.users u on u.id = e.id
      left join lateral (select last_day, stand_in_id from app.absences where user_id = u.id and app.today() between first_day and last_day order by last_day desc limit 1) a on true`.execute(trx);
    return new Map(rows.rows.map((r) => [r.id, { id: r.id, name: r.name, active: r.active, belongs: r.belongs, limit: r.limit, hands: r.hands, away: r.until ? { until: r.until, standIn: r.standIn } : null }]));
  }

  private nobody(out: { userId: string; why: string }[], people: Map<string, Candidate>, step: string, v: { supplierName: string; currency: string; companyCurrency: string }) {
    const name = (id: string) => people.get(id)?.name ?? 'Somebody';
    const away = out.find((o) => o.why === 'away');
    const say = (o: { userId: string; why: string }) => ({ left: 'no longer works here', not_here: 'has no role for approving in this company', limit: v.currency === v.companyCurrency ? 'has a lower limit' : `has a limit in ${v.companyCurrency}, and this invoice is in ${v.currency}`, hands: 'entered or changed this invoice themselves', away: `is away until ${sayDay(people.get(o.userId)?.away?.until ?? '2000-01-01')} and has no stand-in who can decide` })[o.why as 'left'];
    const head = away ? `Nobody can approve ${v.supplierName} until ${sayDay(people.get(away.userId)!.away!.until)}.` : `Nobody can approve this invoice from ${v.supplierName}.`;
    const why = out.length ? `${out.slice(0, 4).map((o) => `${name(o.userId)} ${say(o)}`).join('. ')}.` : `The step "${step}" has nobody in it.`;
    return { head, why, next: away ? 'Choose somebody who decides in the meantime.' : 'A finance controller changes the rule, or chooses somebody who may decide.' };
  }
  private async stuck(ctx: Ctx, v: { id: string; companyId: string; state?: string }, facts: Record<string, unknown>): Promise<void> {
    const f: Finding = { kind: 'approver', key: String(facts.head), field: null, facts };
    if (v.state !== 'approval') await ctx.trx.updateTable('invoices').set({ state: 'approval' }).where('id', '=', v.id).execute();
    const open = await ctx.trx.selectFrom('problems').select(['id', 'key']).where('invoiceId', '=', v.id).where('kind', '=', 'approver').where('state', '=', 'open').executeTakeFirst();
    if (open?.key === f.key) return;
    if (open) await ctx.trx.updateTable('problems').set({ state: 'gone', endedAt: new Date() }).where('id', '=', open.id).execute();
    const owner = await this.owners.choose(ctx.trx, 'approver', v.companyId);
    await ctx.trx.insertInto('problems').values({ invoiceId: v.id, kind: 'approver', key: f.key, grouping: 'waiting', field: 'total', facts: JSON.stringify(facts), ...owner }).execute();
  }

  private async finish(ctx: Ctx, approvalId: string, v: { id: string; companyId: string; number: string | null }): Promise<void> {
    await ctx.trx.updateTable('approvals').set({ state: 'approved', endedAt: new Date() }).where('id', '=', approvalId).execute();
    await ctx.trx.updateTable('problems').set({ state: 'gone', endedAt: new Date() }).where('invoiceId', '=', v.id).where('state', '=', 'open').execute();
    await ctx.trx.updateTable('invoices').set({ state: 'posting', approvedAt: new Date() }).where('id', '=', v.id).execute();
    ctx.audit({ action: 'invoice.approved', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number });
    ctx.job('post', { invoiceId: v.id }, { key: v.id });
  }

  // ------------------------------------------------ deciding
  private async mine(ctx: Ctx, who: Actor, invoiceId: string, version: number) {
    const v = await ctx.trx.selectFrom('invoices').select(['id', 'companyId', 'number', 'state', 'version']).where('id', '=', invoiceId).forUpdate().executeTakeFirst();
    if (!v) throw notFound('This invoice');
    who.see('invoices.view', v.companyId, 'This invoice');
    if (v.state !== 'approval') throw conflict('This invoice is not waiting for a decision any more.');
    if (v.version !== version) throw changedMeanwhile();
    const task = await this.taskOf(ctx, who, invoiceId);
    if (!task) throw forbidden('This invoice is not waiting for you.');
    if (await ctx.trx.selectFrom('invoiceHands').select('userId').where('invoiceId', '=', invoiceId).where('userId', '=', who.person).executeTakeFirst()) throw forbidden('You entered or changed this invoice, so somebody else has to approve it.');
    return { v, task };
  }
  private taskOf(ctx: Ctx, who: Actor, invoiceId: string) {
    return ctx.trx.selectFrom('approvalTasks as t').innerJoin('approvalSteps as s', 's.id', 't.stepId').innerJoin('approvals as a', 'a.id', 's.approvalId').select(['t.id', 't.stepId', 's.name as step', 'a.id as approvalId', 't.insteadOf'])
      .where('a.invoiceId', '=', invoiceId).where('a.state', '=', 'open').where('s.state', '=', 'open').where('t.state', '=', 'open').where('t.userId', '=', who.person).forUpdate('t').executeTakeFirst();
  }

  async approve(who: Actor, invoiceId: string, body: z.output<typeof ApproveBody>): Promise<void> {
    const done = await this.work.run(who, async (ctx) => {
      const { v, task: seen } = await this.mine(ctx, who, invoiceId, body.version);
      // The task can be an hour old. Since then somebody may have lost a role or got a lower limit, the supplier may have been
      // blocked, or another invoice used up the order. All of it has to be right at the very moment of the decision.
      await this.recheck(ctx, invoiceId);
      const task = await this.taskOf(ctx, who, invoiceId);
      // What was found stays, so this does not end with an error here. Another approval means that something changed which they have not seen.
      if (task?.approvalId !== seen.approvalId) return false;
      await ctx.trx.updateTable('approvalTasks').set({ state: 'approved', decidedAt: new Date(), comment: body.comment }).where('id', '=', task.id).execute();
      ctx.audit({ action: 'invoice.step_approved', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number, data: { step: task.step, comment: body.comment, ...(task.insteadOf ? { insteadOf: task.insteadOf } : {}) } });
      const accepted = await ctx.trx.selectFrom('problems').select('id').where('invoiceId', '=', v.id).where('state', '=', 'accepted').executeTakeFirst();
      const { v: full, facts } = await this.facts(ctx.trx, v.id, Boolean(accepted));
      await this.proceed(ctx, task.approvalId, full, facts);
      return true;
    });
    if (!done) throw conflict('Something changed since this was sent to you, so your decision was not saved. Load the page again to see what it is.');
  }

  async reject(who: Actor, invoiceId: string, body: z.output<typeof RejectBody>): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const { v, task } = await this.mine(ctx, who, invoiceId, body.version);
      await ctx.trx.updateTable('approvalTasks').set({ state: 'rejected', decidedAt: new Date(), comment: body.reason }).where('id', '=', task.id).execute();
      await sql`update app.approval_tasks t set state = 'skipped', decided_at = now() from app.approval_steps s where s.id = t.step_id and s.approval_id = ${task.approvalId} and t.state = 'open'`.execute(ctx.trx);
      await ctx.trx.updateTable('approvals').set({ state: 'rejected', endedAt: new Date() }).where('id', '=', task.approvalId).execute();
      await ctx.trx.updateTable('problems').set({ state: 'gone', endedAt: new Date() }).where('invoiceId', '=', v.id).where('state', '=', 'open').execute();
      await ctx.trx.updateTable('invoices').set({ state: 'rejected', endedReason: body.reason, version: v.version + 1 }).where('id', '=', v.id).execute();
      ctx.audit({ action: 'invoice.rejected', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number, data: { step: task.step, reason: body.reason } });
    });
  }

  /** To a colleague, by the approver, or by a finance controller when the approver cannot be reached. */
  async pass(who: Actor, invoiceId: string, from: string, to: string, note: string | null): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await ctx.trx.selectFrom('invoices as i').innerJoin('suppliers as s', 's.id', 'i.supplierId').innerJoin('companies as c', 'c.id', 'i.companyId').select(['i.id', 'i.companyId', 'i.number', 'i.state', 'i.total', 'i.currency', 'c.currency as companyCurrency', 's.name as supplierName']).where('i.id', '=', invoiceId).forUpdate('i').executeTakeFirst();
      if (!v) throw notFound('This invoice');
      who.see('invoices.view', v.companyId, 'This invoice');
      const controls = who.may('rules.edit', v.companyId);
      if (from !== who.id && !controls) throw forbidden('Only the approver or a finance controller can pass this on.');
      // Otherwise one finance controller could take every decision alone, whatever the rules say.
      if (from !== who.id && to === who.id) throw forbidden('You cannot give a decision of somebody else to yourself. Choose another person.');
      const step = await ctx.trx.selectFrom('approvalSteps as s').innerJoin('approvals as a', 'a.id', 's.approvalId').select(['s.id', 's.name', 's.state']).where('a.invoiceId', '=', invoiceId).where('a.state', '=', 'open').where('s.state', '<>', 'done').orderBy('s.position').limit(1).executeTakeFirst();
      if (!step) throw conflict('This invoice is not waiting for a decision any more.');
      const person = (await this.people(ctx.trx, v, [to])).get(to);
      const { tasks } = assign([to], person ? new Map([[to, person]]) : new Map(), v.currency === v.companyCurrency ? v.total : null, 'one');
      if (tasks[0]?.userId !== to) throw invalid(`${person?.name ?? 'This person'} cannot decide this invoice: they are away, have a lower limit, no role in this company, or changed it themselves.`);
      if (await ctx.trx.selectFrom('approvalTasks').select('id').where('stepId', '=', step.id).where('userId', '=', to).where('state', '=', 'approved').executeTakeFirst()) throw invalid(`${person?.name} has already agreed here. Choose somebody else.`);
      const task = await ctx.trx.selectFrom('approvalTasks').select('id').where('stepId', '=', step.id).where('userId', '=', from).where('state', '=', 'open').executeTakeFirst();
      if (!task && !controls) throw conflict('This invoice is not waiting for you.');
      if (task) await ctx.trx.updateTable('approvalTasks').set({ state: 'passed', decidedAt: new Date(), comment: note }).where('id', '=', task.id).execute();
      // Somebody who is away has no open task. The passing is written down all the same.
      else await ctx.trx.insertInto('approvalTasks').values({ stepId: step.id, userId: from, state: 'passed', decidedAt: new Date(), comment: note }).execute();
      if (!(await ctx.trx.selectFrom('approvalTasks').select('id').where('stepId', '=', step.id).where('userId', '=', to).where('state', '=', 'open').executeTakeFirst())) {
        await ctx.trx.insertInto('approvalTasks').values({ stepId: step.id, userId: to, insteadOf: from }).execute();
        await this.tell(ctx, to, v);
      }
      if (step.state !== 'open') await ctx.trx.updateTable('approvalSteps').set({ state: 'open', openedAt: new Date() }).where('id', '=', step.id).execute();
      await ctx.trx.updateTable('problems').set({ state: 'gone', endedAt: new Date(), endedBy: who.id }).where('invoiceId', '=', v.id).where('kind', '=', 'approver').where('state', '=', 'open').execute();
      ctx.audit({ action: 'invoice.passed', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number, data: { step: step.name, from, to, note } });
    });
  }

  /** Somebody who moved to another company takes nothing along. */
  private seen(who: Actor) {
    const mine = who.companies('invoices.view');
    return mine === 'all' ? sql<boolean>`true` : sql<boolean>`i.company_id = any(${mine}::uuid[])`;
  }
  /** The invoices that wait for this person, the oldest first. */
  async waitingFor(who: Actor) {
    return this.work.read.selectFrom('approvalTasks as t').innerJoin('approvalSteps as s', 's.id', 't.stepId').innerJoin('approvals as a', 'a.id', 's.approvalId').innerJoin('invoices as i', 'i.id', 'a.invoiceId').innerJoin('suppliers as p', 'p.id', 'i.supplierId').innerJoin('companies as c', 'c.id', 'i.companyId').leftJoin('users as u', 'u.id', 't.insteadOf')
      .select(['i.id', 'i.number', 'i.total', 'i.currency', 'i.dueDate', 'i.invoiceDate', 'p.name as supplierName', 'c.name as companyName', 's.name as step', 't.createdAt as since', 'u.name as insteadOf', 'i.version'])
      .where('t.userId', '=', who.person).where('t.state', '=', 'open').where('s.state', '=', 'open').where('a.state', '=', 'open').where(this.seen(who)).orderBy('t.createdAt').execute();
  }
  async decidedBy(who: Actor) {
    return this.work.read.selectFrom('approvalTasks as t').innerJoin('approvalSteps as s', 's.id', 't.stepId').innerJoin('approvals as a', 'a.id', 's.approvalId').innerJoin('invoices as i', 'i.id', 'a.invoiceId').innerJoin('suppliers as p', 'p.id', 'i.supplierId').innerJoin('companies as c', 'c.id', 'i.companyId')
      .select(['i.id', 'i.number', 'i.total', 'i.currency', 'i.state as invoiceState', 'p.name as supplierName', 'c.name as companyName', 't.state', 't.decidedAt', 't.comment']).where('t.userId', '=', who.person).where(sql<boolean>`t.state in ('approved', 'rejected')`).where(this.seen(who)).orderBy('t.decidedAt', 'desc').limit(50).execute();
  }

  async stepsOf(k: Work['read'] | Trx, invoiceId: string) {
    const a = await k.selectFrom('approvals as a').innerJoin('ruleVersions as r', 'r.id', 'a.ruleVersionId').select(['a.id', 'a.ruleName', 'a.state', 'a.startedAt', 'a.endedAt', 'r.version']).where('a.invoiceId', '=', invoiceId).where('a.state', '<>', 'canceled').orderBy('a.startedAt', 'desc').limit(1).executeTakeFirst();
    if (!a) return null;
    const steps = await k.selectFrom('approvalSteps').select(['id', 'name', 'need', 'state', 'position']).where('approvalId', '=', a.id).orderBy('position').execute();
    const tasks = steps.length ? await k.selectFrom('approvalTasks as t').innerJoin('users as u', 'u.id', 't.userId').leftJoin('users as o', 'o.id', 't.insteadOf').select(['t.id', 't.stepId', 't.userId', 'u.name', 'o.name as insteadOf', 't.state', 't.comment', 't.decidedAt', 't.createdAt']).where('t.stepId', 'in', steps.map((s) => s.id)).orderBy('t.createdAt').execute() : [];
    return { ...a, steps: steps.map((s) => ({ ...s, tasks: tasks.filter((t) => t.stepId === s.id && t.state !== 'skipped') })) };
  }
}
