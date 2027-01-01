import { Controller, Get, Injectable, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { day, id as uuid, INVOICE_STATES, type InvoiceState, PROBLEM_KINDS, type ProblemKind } from '@apex/shared';
import type { FastifyReply } from 'fastify';
import { type RawBuilder, sql } from 'kysely';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { Database } from '../../core/db.js';
import { Work } from '../../core/work.js';

const Period = z.object({ from: day, to: day, companyId: uuid.optional() }).refine((v) => v.from <= v.to, { path: ['to'], message: 'The last day is before the first one.' });
const Export = z.object({ from: day, to: day, companyId: uuid.optional(), what: z.enum(['invoices', 'problems', 'approvals']) });
type Scope = z.output<typeof Period>;

/** A cell that starts like a formula would run in Excel. Suppliers choose their own names, so this matters. */
export const cell = (value: unknown): string => {
  if (value === null || value === undefined) return '';
  const raw = value instanceof Date ? value.toISOString() : String(value);
  const text = /^[=+\-@\t\r]/.test(raw) && !/^-?\d+(\.\d+)?$/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

@Injectable()
export class ReportsService {
  constructor(
    private readonly db: Database,
    private readonly work: Work,
  ) {}

  /** Invoices that arrived in the period, in companies that this person may see. Days are days where the organization works. */
  private scope(who: Actor, q: Scope): RawBuilder<boolean> {
    if (q.companyId) who.see('reports.view', q.companyId, 'This company');
    const mine = who.companies('reports.view');
    const zone = sql`(select time_zone from app.settings)`;
    return sql<boolean>`i.received_at >= (${q.from}::date)::timestamp at time zone ${zone} and i.received_at < (${q.to}::date + 1)::timestamp at time zone ${zone}
      ${q.companyId ? sql`and i.company_id = ${q.companyId}` : mine === 'all' ? sql`` : sql`and i.company_id = any(${mine}::uuid[])`}`;
  }

  async overview(who: Actor, q: Scope) {
    const scope = this.scope(who, q);
    const k = this.db.k;
    const [total, months, kinds, suppliers, approvers, aging] = await Promise.all([
      sql<{ arrived: number; posted: number; rejected: number; open: number; amount: string; untouched: number; done: number; hoursToApproval: string | null; hoursToPosted: string | null }>`
        select count(*)::int as arrived, count(*) filter (where state = 'posted')::int as posted, count(*) filter (where state = 'rejected')::int as rejected, count(*) filter (where state not in ('posted', 'rejected'))::int as open,
          coalesce(sum(total) filter (where state <> 'rejected' and currency = 'USD'), 0) as amount,
          count(*) filter (where approved_at is not null)::int as done,
          -- Nobody corrected anything and nothing was ever wrong.
          count(*) filter (where approved_at is not null and not exists (select 1 from app.problems p where p.invoice_id = i.id and p.kind not in ('approver', 'export')))::int as untouched,
          round((percentile_cont(0.5) within group (order by extract(epoch from approved_at - received_at) / 3600) filter (where approved_at is not null))::numeric, 1) as hours_to_approval,
          round((percentile_cont(0.5) within group (order by extract(epoch from posted_at - received_at) / 3600) filter (where posted_at is not null))::numeric, 1) as hours_to_posted
        from app.invoices i where ${scope}`.execute(k).then((r) => r.rows[0]!),
      sql<{ month: string; arrived: number; amount: string }>`
        select to_char(date_trunc('month', i.received_at at time zone (select time_zone from app.settings)), 'YYYY-MM') as month, count(*)::int as arrived, coalesce(sum(total) filter (where state <> 'rejected' and currency = 'USD'), 0) as amount
        from app.invoices i where ${scope} group by 1 order by 1`.execute(k).then((r) => r.rows),
      sql<{ kind: ProblemKind; count: number; open: number; accepted: number; hours: string | null }>`
        select p.kind, count(*)::int as count, count(*) filter (where p.state = 'open')::int as open, count(*) filter (where p.state = 'accepted')::int as accepted,
          round((percentile_cont(0.5) within group (order by extract(epoch from p.ended_at - p.opened_at) / 3600) filter (where p.ended_at is not null))::numeric, 1) as hours
        from app.problems p join app.invoices i on i.id = p.invoice_id where ${scope} group by p.kind order by 2 desc`.execute(k).then((r) => r.rows),
      sql<{ id: string; name: string; invoices: number; amount: string; problems: number }>`
        select s.id, s.name, count(*)::int as invoices, coalesce(sum(i.total), 0) as amount, count(*) filter (where exists (select 1 from app.problems p where p.invoice_id = i.id and p.kind not in ('approver', 'export', 'coding', 'unsure')))::int as problems
        from app.invoices i join app.suppliers s on s.id = i.supplier_id where ${scope} and i.state <> 'rejected' and i.currency = 'USD' group by s.id order by 4 desc limit 15`.execute(k).then((r) => r.rows),
      sql<{ id: string; name: string; decided: number; waiting: number; hours: string | null }>`
        select u.id, u.name, count(*) filter (where t.state in ('approved', 'rejected'))::int as decided, count(*) filter (where t.state = 'open')::int as waiting,
          round((percentile_cont(0.5) within group (order by extract(epoch from t.decided_at - t.created_at) / 3600) filter (where t.state in ('approved', 'rejected')))::numeric, 1) as hours
        from app.approval_tasks t join app.approval_steps x on x.id = t.step_id join app.approvals a on a.id = x.approval_id join app.invoices i on i.id = a.invoice_id join app.users u on u.id = t.user_id
        where ${scope} and t.state in ('approved', 'rejected', 'open') group by u.id order by 3 desc limit 30`.execute(k).then((r) => r.rows),
      sql<{ days: string; invoices: number; amount: string }>`
        select case when d < 3 then '0' when d < 8 then '3' when d < 15 then '8' else '15' end as days, count(*)::int as invoices, coalesce(sum(total), 0) as amount
        from (select i.total, extract(day from now() - i.received_at) as d from app.invoices i where ${scope} and i.state not in ('posted', 'rejected')) x group by 1 order by min(d)`.execute(k).then((r) => r.rows),
    ]);
    return { total, months, kinds: kinds.map((x) => ({ ...x, name: PROBLEM_KINDS[x.kind].name })), suppliers, approvers, aging };
  }

  async *rows(who: Actor, q: z.output<typeof Export>): AsyncGenerator<string> {
    const scope = this.scope(who, q);
    const heads = {
      invoices: ['Company', 'Supplier', 'Invoice number', 'Invoice date', 'Due date', 'Order', 'Currency', 'Subtotal', 'Freight', 'Sales tax', 'Total', 'State', 'Arrived', 'Approved', 'Posted', 'Number in the ERP', 'Reason for rejection'],
      problems: ['Company', 'Supplier', 'Invoice number', 'Problem', 'State', 'Opened', 'Ended', 'Ended by', 'Reason'],
      approvals: ['Company', 'Supplier', 'Invoice number', 'Total', 'Currency', 'Rule', 'Step', 'Person', 'Instead of', 'Decision', 'Asked', 'Decided', 'Comment'],
    };
    const from = sql`from app.invoices i join app.companies c on c.id = i.company_id left join app.suppliers s on s.id = i.supplier_id`;
    const select = {
      invoices: (after: string) => sql<Record<string, unknown>>`select i.id as at, c.name as c1, coalesce(s.name, i.supplier_name) as c2, i.number as c3, i.invoice_date as c4, i.due_date as c5, i.order_number as c6, i.currency as c7, i.subtotal as c8, i.freight as c9, i.tax as c10, i.total as c11, i.state as c12, i.received_at as c13, i.approved_at as c14, i.posted_at as c15, i.erp_number as c16, i.ended_reason as c17 ${from} where ${scope} and i.id > ${after}::uuid order by i.id limit 1000`,
      problems: (after: string) => sql<Record<string, unknown>>`select p.id as at, c.name as c1, coalesce(s.name, i.supplier_name) as c2, i.number as c3, p.kind as c4, p.state as c5, p.opened_at as c6, p.ended_at as c7, u.name as c8, p.reason as c9 ${from} join app.problems p on p.invoice_id = i.id left join app.users u on u.id = p.ended_by where ${scope} and p.id > ${after}::uuid order by p.id limit 1000`,
      approvals: (after: string) => sql<Record<string, unknown>>`select t.id as at, c.name as c1, s.name as c2, i.number as c3, i.total as c4, i.currency as c5, a.rule_name as c6, x.name as c7, u.name as c8, o.name as c9, t.state as c10, t.created_at as c11, t.decided_at as c12, t.comment as c13 ${from} join app.approvals a on a.invoice_id = i.id join app.approval_steps x on x.approval_id = a.id join app.approval_tasks t on t.step_id = x.id join app.users u on u.id = t.user_id left join app.users o on o.id = t.instead_of where ${scope} and t.state <> 'skipped' and t.id > ${after}::uuid order by t.id limit 1000`,
    };
    const head = heads[q.what];
    // The mark at the start makes Excel read names with accents correctly.
    yield `\ufeff${head.map(cell).join(',')}\r\n`;
    const words = (v: unknown, i: number) => (q.what === 'invoices' && i === 11 ? INVOICE_STATES[v as InvoiceState] : q.what === 'problems' && i === 3 ? PROBLEM_KINDS[v as ProblemKind].name : q.what === 'problems' && i === 4 ? { open: 'Open', gone: 'Put right', accepted: 'Accepted' }[v as 'open'] : v);
    for (let after = '00000000-0000-0000-0000-000000000000'; ; ) {
      const { rows } = await select[q.what](after).execute(this.db.k);
      if (!rows.length) return;
      yield rows.map((r) => `${head.map((_, i) => cell(words(r[`c${i + 1}`], i))).join(',')}\r\n`).join('');
      after = String(rows.at(-1)!.at);
    }
  }

  async note(who: Actor, q: z.output<typeof Export>): Promise<void> {
    await this.work.run(who, async (ctx) => ctx.audit({ action: 'report.exported', entity: 'report', companyId: q.companyId ?? null, label: q.what, data: { from: q.from, to: q.to } }));
  }
}

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get() @Access('reports.view') overview(@Who() who: Actor, @Query({ schema: Period }) q: Scope) {
    return this.reports.overview(who, q);
  }
  @Get('export') @Access('reports.view') async export(@Who() who: Actor, @Query({ schema: Export }) q: z.output<typeof Export>, @Res({ passthrough: false }) reply: FastifyReply) {
    await this.reports.note(who, q);
    const { Readable } = await import('node:stream');
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', `attachment; filename="apex-ap-${q.what}-${q.from}-to-${q.to}.csv"`).send(Readable.from(this.reports.rows(who, q)));
  }
}
