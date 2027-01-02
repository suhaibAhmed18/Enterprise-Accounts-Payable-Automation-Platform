import { Inject, Injectable } from '@nestjs/common';
import { ACCEPTABLE, type AskBody, explain, FOR_PURCHASING, GROUPS, type InvoiceBody, type InvoiceQuery, numberKey, PROBLEM_KINDS, type ProblemGroup, type ProblemKind, type ProblemQuery, type Words, type InvoiceState } from '@apex/shared';
import { type SelectQueryBuilder, sql } from 'kysely';
import type { z } from 'zod';
import type { Actor } from '../../core/actor.js';
import type { Config } from '../../core/config.js';
import { Vault } from '../../core/crypto.js';
import type { Trx } from '../../core/db.js';
import { cleanName, FileStore, type FileType } from '../../core/files.js';
import { asPdf } from '../../core/page.js';
import { changedMeanwhile, conflict, forbidden, invalid, notFound, wrong } from '../../core/problem.js';
import { CONFIG } from '../../core/tokens.js';
import { changes, type Ctx, Work } from '../../core/work.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { Flow } from './flow.js';

type Body = z.output<typeof InvoiceBody>;
const like = (t: string) => `%${t.replace(/[%_\\]/g, '\\$&')}%`;
const ROLE_WORDS: Record<string, string> = { clerk: 'The AP team', lead: 'The AP lead', purchasing: 'Purchasing', controller: 'Finance' };
const OPEN = sql<boolean>`i.state not in ('posted', 'rejected')`;
/** States in which the numbers may still change. */
const EDITABLE = ['checks', 'approval'];

@Injectable()
export class InvoicesService {
  constructor(
    private readonly work: Work,
    private readonly flow: Flow,
    private readonly files: FileStore,
    private readonly approvals: ApprovalsService,
    private readonly suppliers: SuppliersService,
    private readonly vault: Vault,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  // ------------------------------------------------ arriving
  /** Keeps the page and puts it in the queue for reading. */
  async add(ctx: Ctx, file: { name: string; bytes: Uint8Array }, from: { companyId: string; source: 'upload' | 'email' | 'api'; messageId?: string; sender?: string | null; departmentId?: string | null; branchId?: string | null; /** The page decides which of our companies is meant, and `companyId` counts only when it does not say. */ byPage?: boolean }): Promise<{ id: string; name: string }> {
    const by = ctx.actor.kind === 'person' ? ctx.actor.id : null;
    const kept = await this.files.add(ctx.trx, file.name, file.bytes, by);
    const { id } = await ctx.trx.insertInto('invoices').values({ companyId: from.companyId, source: from.source, messageId: from.messageId ?? null, sender: from.sender ?? null, fileId: kept.id, enteredBy: by, branchId: from.branchId ?? null, departmentId: from.departmentId ?? null, companyGiven: !(from.byPage ?? from.source === 'email') }).returning('id').executeTakeFirstOrThrow();
    if (by) await this.touched(ctx.trx, id, by);
    ctx.audit({ action: 'invoice.arrived', entity: 'invoice', entityId: id, companyId: from.companyId, label: cleanName(file.name), data: { source: from.source, file: cleanName(file.name), ...(from.sender ? { sender: from.sender } : {}) } });
    ctx.job('read', { invoiceId: id });
    return { id, name: file.name };
  }
  private async touched(trx: Trx, invoiceId: string, userId: string) {
    await trx.insertInto('invoiceHands').values({ invoiceId, userId }).onConflict((c) => c.doNothing()).execute();
  }

  async upload(who: Actor, companyId: string, files: { name: string; bytes: Uint8Array }[], byPage = false) {
    who.see('invoices.edit', companyId, 'This company');
    if (byPage && who.companies('invoices.edit') !== 'all') throw invalid('Choose the company. You do not work for all of them.', { companyId: 'Choose the company.' });
    const done: { name: string; id?: string; error?: string }[] = [];
    // One transaction each: a bad file must not keep the good ones out.
    for (const f of files) {
      try { done.push(await this.work.run(who, (ctx) => this.add(ctx, f, { companyId, source: 'upload', byPage }))); } catch (err) { if ((err as { code?: string }).code !== 'file') throw err; done.push({ name: f.name, error: (err as Error).message }); }
    }
    return { files: done };
  }

  // ------------------------------------------------ lists
  private base(who: Actor) {
    const mine = who.companies('invoices.view');
    const q = this.work.read.selectFrom('invoices as i').innerJoin('companies as c', 'c.id', 'i.companyId').leftJoin('suppliers as s', 's.id', 'i.supplierId').leftJoin('files as f', 'f.id', 'i.fileId').leftJoin('connections as x', 'x.id', 'c.connectionId');
    return mine === 'all' ? q : q.where('i.companyId', 'in', mine.length ? mine : ['00000000-0000-0000-0000-000000000000']);
  }

  /** First only which ones, then everything about those. A far page would otherwise work out every row before it. */
  async list(who: Actor, q: z.output<typeof InvoiceQuery>) {
    if (q.companyId) who.see('invoices.view', q.companyId, 'This company');
    const k = this.work.read;
    const mine = who.companies('invoices.view');
    let base = k.selectFrom('invoices as i');
    if (mine !== 'all') base = base.where('i.companyId', 'in', mine.length ? mine : ['00000000-0000-0000-0000-000000000000']);
    if (q.companyId) base = base.where('i.companyId', '=', q.companyId);
    if (q.supplierId) base = base.where('i.supplierId', '=', q.supplierId);
    // Written out, because an index that holds only the open ones is used only for exactly these words.
    if (q.state === 'open') base = base.where(OPEN);
    else if (q.state) base = base.where('i.state', '=', q.state);
    if (q.from) base = base.where('i.invoiceDate', '>=', q.from);
    if (q.to) base = base.where('i.invoiceDate', '<=', q.to);
    if (q.search) {
      const t = like(q.search);
      const money = /^\$?[\d,]+(\.\d{1,2})?$/.test(q.search) ? q.search.replace(/[$,]/g, '') : null;
      const suppliers = (await k.selectFrom('suppliers').select('id').where('name', 'ilike', t).limit(1000).execute()).map((s) => s.id);
      base = base.where((e) => e.or([e('i.number', 'ilike', t), e('i.supplierName', 'ilike', t), e('i.orderNumber', 'ilike', t), ...(suppliers.length ? [e('i.supplierId', 'in', suppliers)] : []), ...(money ? [e('i.total', '=', money)] : [])]));
    }
    const sorted = q.sort === 'due' ? base.orderBy('i.dueDate', (o) => o.asc().nullsLast()) : q.sort === 'total' ? base.orderBy('i.total', (o) => o.desc().nullsLast()) : base.orderBy('i.receivedAt', 'desc');
    const [ids, sums] = await Promise.all([
      sorted.orderBy('i.id', 'desc').select('i.id').limit(q.size).offset((q.page - 1) * q.size).execute().then((r) => r.map((x) => x.id)),
      base.select((e) => ['i.currency', e.fn.countAll<number>().as('n'), e.fn.sum<string | null>('i.total').as('t')]).groupBy('i.currency').execute(),
    ]);
    const rows = ids.length ? await k.selectFrom('invoices as i').innerJoin('companies as c', 'c.id', 'i.companyId').leftJoin('suppliers as s', 's.id', 'i.supplierId').leftJoin('files as f', 'f.id', 'i.fileId').where('i.id', 'in', ids)
      .select((e) => ['i.id', 'i.number', 'i.invoiceDate', 'i.dueDate', 'i.receivedAt', 'i.total', 'i.currency', 'i.state', 'i.companyId', 'c.name as companyName', e.fn.coalesce('s.name', 'i.supplierName').as('supplierName'), 'f.name as fileName',
        sql<{ kind: ProblemKind; ownerId: string | null; owner: string | null; ownerRole: string | null }[]>`(select jsonb_agg(jsonb_build_object('kind', p.kind, 'ownerId', p.owner_id, 'owner', u.name, 'ownerRole', p.owner_role) order by p.opened_at) from app.problems p left join app.users u on u.id = p.owner_id where p.invoice_id = i.id and p.state = 'open')`.as('problems'),
        sql<{ id: string; name: string }[]>`(select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name) order by u.name) from app.approval_tasks t join app.approval_steps x on x.id = t.step_id and x.state = 'open' join app.approvals a on a.id = x.approval_id and a.state = 'open' join app.users u on u.id = t.user_id where a.invoice_id = i.id and t.state = 'open')`.as('approvers')]).execute() : [];
    const byId = new Map(rows.map((r) => [r.id, { ...r, problems: r.problems ?? [], approvers: r.approvers ?? [] }]));
    return { rows: ids.flatMap((id) => byId.get(id) ?? []), total: sums.reduce((n, s) => n + s.n, 0), page: q.page, size: q.size, totals: Object.fromEntries(sums.filter((s) => s.t !== null).map((s) => [s.currency, s.t!])) as Record<string, string> };
  }

  async states(who: Actor, companyId?: string): Promise<Partial<Record<InvoiceState, number>>> {
    if (companyId) who.see('invoices.view', companyId, 'This company');
    const mine = who.companies('invoices.view');
    const rows = await this.work.read.selectFrom('invoices as i').select((e) => ['i.state', e.fn.countAll<number>().as('n')])
      .$if(mine !== 'all', (q) => q.where('i.companyId', 'in', mine.length ? (mine as string[]) : ['00000000-0000-0000-0000-000000000000']))
      .$if(Boolean(companyId), (q) => q.where('i.companyId', '=', companyId!))
      .groupBy('i.state').execute();
    return Object.fromEntries(rows.map((r) => [r.state, r.n]));
  }

  /** The invoices that are stuck, the longest wait first. One row for each invoice, with its most important problem. */
  async stuck(who: Actor, q: z.output<typeof ProblemQuery>) {
    if (q.companyId) who.see('invoices.view', q.companyId, 'This company');
    const narrow = <O>(b: SelectQueryBuilder<any, any, O>, group = q.group) => {
      let x = b.where((e: any) => e.exists(e.selectFrom('problems as p').select('p.id').whereRef('p.invoiceId', '=', 'i.id').where('p.state', '=', 'open').$if(Boolean(group), (y: any) => y.where('p.grouping', '=', group)).$if(Boolean(q.mine), (y: any) => y.where('p.ownerId', '=', who.id)).$if(q.olderThanDays !== undefined, (y: any) => y.where('p.openedAt', '<', sql`now() - make_interval(days => ${q.olderThanDays})`))));
      if (q.companyId) x = x.where('i.companyId', '=', q.companyId);
      return x;
    };
    const first = sql<Date>`(select min(p.opened_at) from app.problems p where p.invoice_id = i.id and p.state = 'open')`;
    const [rows, count, groups] = await Promise.all([
      narrow(this.base(who) as never).select((e: any) => ['i.id', 'i.number', 'i.total', 'i.currency', 'i.state', 'i.companyId', 'c.name as companyName', e.fn.coalesce('s.name', 'i.supplierName').as('supplierName'), 'f.name as fileName', 'x.kind as erpKind', first.as('since')]).orderBy(first).orderBy('i.id').limit(q.size).offset((q.page - 1) * q.size).execute() as unknown as Promise<{ id: string; number: string | null; total: string | null; currency: string; state: string; companyId: string; companyName: string; supplierName: string | null; fileName: string | null; erpKind: string | null; since: Date }[]>,
      narrow(this.base(who) as never).select((e: any) => [e.fn.countAll().as('n'), sql`coalesce(sum(i.total) filter (where i.currency = 'USD'), 0)`.as('usd')]).executeTakeFirstOrThrow() as unknown as Promise<{ n: number; usd: string }>,
      Promise.all((Object.keys(GROUPS) as ProblemGroup[]).map(async (g) => [g, Number(((await narrow(this.base(who) as never, g).select((e: any) => e.fn.countAll().as('n')).executeTakeFirstOrThrow()) as { n: number }).n)] as const)),
    ]);
    const problems = rows.length ? await this.problemsOf(rows.map((r) => r.id)) : [];
    return {
      rows: rows.map((r) => {
        const own = problems.filter((p) => p.invoiceId === r.id);
        const top = own.find((p) => !q.group || p.grouping === q.group) ?? own[0]!;
        return { ...r, problem: this.say(who, top, r), more: own.length - 1 };
      }),
      total: count.n, totalUsd: count.usd, page: q.page, size: q.size, groups: Object.fromEntries(groups) as Record<ProblemGroup, number>,
    };
  }

  private problemsOf(ids: string[], all = false) {
    let q = this.work.read.selectFrom('problems as p').leftJoin('users as u', 'u.id', 'p.ownerId').leftJoin('users as e', 'e.id', 'p.endedBy').selectAll('p').select(['u.name as ownerName', 'e.name as endedByName']).where('p.invoiceId', 'in', ids);
    if (!all) q = q.where('p.state', '=', 'open');
    return q.orderBy(sql`array_position(array['unsure','missing','supplier_unknown','supplier_blocked','bank','duplicate','sum','tax'], p.kind) nulls last`).orderBy('p.openedAt').execute();
  }
  private say(who: Actor, p: Awaited<ReturnType<InvoicesService['problemsOf']>>[number], v: { supplierName: string | null; currency: string; companyId: string; erpKind: string | null }): { id: string; kind: ProblemKind; name: string; group: string; tone: string; field: string | null; state: string; words: Words; facts: unknown; owner: { id: string | null; name: string }; since: Date; canAccept: boolean; canWork: boolean; ended?: object } {
    const kind = p.kind as ProblemKind;
    const mine = p.ownerId !== null && p.ownerId === who.id;
    const name = mine ? 'You' : (p.ownerName ?? ROLE_WORDS[p.ownerRole ?? 'clerk'] ?? 'Nobody');
    const settle = who.may('invoices.settle', v.companyId);
    const answer = who.may('invoices.answer', v.companyId) && FOR_PURCHASING.includes(kind);
    return {
      id: p.id, kind, name: PROBLEM_KINDS[kind].name, group: p.grouping, tone: GROUPS[p.grouping as ProblemGroup].tone, field: p.field, state: p.state, facts: p.facts,
      words: explain(kind, p.facts as Record<string, unknown>, { supplier: v.supplierName ?? 'the supplier', currency: v.currency, owner: mine ? 'You' : (p.ownerName?.split(' ')[0] ?? name), erp: v.erpKind === 'business_central' ? 'Business Central' : undefined }),
      owner: { id: p.ownerId, name }, since: p.openedAt,
      canAccept: p.state === 'open' && ACCEPTABLE.includes(kind) && (settle || answer),
      canWork: settle || answer || who.may('invoices.edit', v.companyId),
      ...(p.state !== 'open' ? { ended: { at: p.endedAt, by: p.endedByName, reason: p.reason } } : {}),
    };
  }

  // ------------------------------------------------ one invoice
  async one(who: Actor, id: string) {
    const k = this.work.read;
    const v = await k.selectFrom('invoices as i').innerJoin('companies as c', 'c.id', 'i.companyId').leftJoin('suppliers as s', 's.id', 'i.supplierId').leftJoin('files as f', 'f.id', 'i.fileId').leftJoin('orders as o', 'o.id', 'i.orderId').leftJoin('users as u', 'u.id', 'i.enteredBy').leftJoin('branches as b', 'b.id', 'i.branchId').leftJoin('departments as d', 'd.id', 'i.departmentId').leftJoin('connections as x', 'x.id', 'c.connectionId')
      .selectAll('i').select(['c.name as companyName', 's.name as supplier', 's.email as supplierEmail', 's.phone as supplierPhone', 'f.name as fileName', 'f.type as fileType', 'o.number as orderFound', 'u.name as enteredByName', 'b.name as branchName', 'd.name as departmentName', 'x.kind as erpKind']).where('i.id', '=', id).executeTakeFirst();
    if (!v) throw notFound('This invoice');
    who.see('invoices.view', v.companyId, 'This invoice');
    const [lines, problems, approval, comments, history, postings, hands] = await Promise.all([
      k.selectFrom('invoiceLines as l').leftJoin('accounts as a', 'a.id', 'l.accountId').leftJoin('costCenters as x', 'x.id', 'l.costCenterId').leftJoin('orderLines as o', 'o.id', 'l.orderLineId').select(['l.id', 'l.lineNo', 'l.itemNumber', 'l.description', 'l.quantity', 'l.unitPrice', 'l.amount', 'l.orderLineId', 'o.lineNo as orderLineNo', 'l.accountId', 'a.number as accountNumber', 'a.name as accountName', 'l.costCenterId', 'x.name as costCenterName']).where('l.invoiceId', '=', id).orderBy('l.lineNo').execute(),
      this.problemsOf([id], true),
      this.approvals.stepsOf(k, id),
      k.selectFrom('comments as x').leftJoin('users as u', 'u.id', 'x.userId').select(['x.id', 'x.text', 'x.createdAt', 'u.name as by']).where('x.invoiceId', '=', id).orderBy('x.createdAt').execute(),
      k.selectFrom('auditLog').select(['seq', 'at', 'actorName', 'action', 'data']).where('entity', '=', 'invoice').where('entityId', '=', id).orderBy('seq').limit(500).execute(),
      k.selectFrom('postings').select(['id', 'state', 'code', 'message', 'startedAt', 'endedAt']).where('invoiceId', '=', id).orderBy('startedAt', 'desc').limit(20).execute(),
      k.selectFrom('invoiceHands').select('userId').where('invoiceId', '=', id).execute(),
    ]);
    const bankChange = v.bankMac && v.supplierId ? await k.selectFrom('bankChanges as b').leftJoin('users as u', 'u.id', 'b.calledBy').select(['b.id', 'b.state', 'b.last4', 'b.calledBy as calledById', 'u.name as calledBy', 'b.calledAt', 'b.calledNumber', 'b.calledPerson', 'b.enteredBy as enteredById']).where('b.supplierId', '=', v.supplierId).where('b.mac', '=', v.bankMac).orderBy('b.openedAt', 'desc').executeTakeFirst() : undefined;
    const { bankRouting: _, bankAccount: __, bankMac: ___, bankBy: _____, reading, numberKey: ____, ...rest } = v;
    const name = { supplierName: v.supplier ?? v.supplierName, currency: v.currency, companyId: v.companyId, erpKind: v.erpKind };
    const task = approval?.state === 'open' ? approval.steps.find((s) => s.state === 'open')?.tasks.find((t) => t.state === 'open' && t.userId === who.id) : undefined;
    return {
      ...rest,
      supplierName: name.supplierName,
      /** Where each field was found on the page, and how sure the reader was. */
      found: placesOf(reading as Kept | null, lines),
      lines,
      problems: problems.filter((p) => p.state === 'open').map((p) => this.say(who, p, name)),
      solved: problems.filter((p) => p.state !== 'open').map((p) => this.say(who, p, name)),
      approval, comments, history, postings, bankChange: bankChange ?? null,
      can: {
        edit: EDITABLE.includes(v.state) && who.may('invoices.edit', v.companyId),
        settle: who.may('invoices.settle', v.companyId),
        answer: who.may('invoices.answer', v.companyId),
        reject: ['checks', 'approval'].includes(v.state) && (who.may('invoices.settle', v.companyId) || who.may('invoices.edit', v.companyId)),
        reopen: v.state === 'rejected' && who.may('invoices.settle', v.companyId),
        decide: Boolean(task) && !hands.some((h) => h.userId === who.id),
        pass: Boolean(task) || (v.state === 'approval' && who.may('rules.edit', v.companyId)),
        post: who.may('invoices.post', v.companyId),
        confirmBank: who.somewhere('suppliers.confirm'),
      },
    };
  }

  private async kept(who: Actor, id: string) {
    const row = await this.work.read.selectFrom('invoices as i').innerJoin('files as f', 'f.id', 'i.fileId').select(['i.companyId', 'f.name', 'f.type', 'f.place', 'f.key', 'f.sha256']).where('i.id', '=', id).executeTakeFirst();
    if (!row) throw notFound('This file');
    who.see('invoices.view', row.companyId, 'This file');
    return row;
  }
  async file(who: Actor, id: string) {
    const row = await this.kept(who, id);
    return { name: row.name, type: row.type, body: await this.files.get(row) };
  }
  async page(who: Actor, id: string, left: AbortSignal): Promise<Uint8Array> {
    const row = await this.kept(who, id);
    return asPdf(() => this.files.get(row), row.type as FileType, who.id ?? 'nobody', left);
  }

  // ------------------------------------------------ changing
  private async mayChange(ctx: Ctx, who: Actor, id: string, permission: 'invoices.edit' | 'invoices.view' = 'invoices.edit') {
    const v = await this.flow.lock(ctx.trx, id);
    if (!v) throw notFound('This invoice');
    who.see('invoices.view', v.companyId, 'This invoice');
    who.must(permission, v.companyId, 'You can look at this invoice, but not change it.');
    return v;
  }

  async save(who: Actor, id: string, body: Body): Promise<{ version: number }> {
    return this.work.run(who, async (ctx) => {
      const v = await this.mayChange(ctx, who, id);
      if (!EDITABLE.includes(v.state)) throw conflict(v.state === 'reading' ? 'This invoice is still being read.' : 'This invoice can no longer be changed.');
      if (v.version !== body.version) throw changedMeanwhile();
      const { lines, confirmed, version: _, bank, companyId, date, ...fields } = body;
      if (companyId !== v.companyId) who.must('invoices.edit', companyId, 'You cannot move an invoice into a company that you do not work for.');
      if (body.supplierId && !(await ctx.trx.selectFrom('suppliers').select('id').where('id', '=', body.supplierId).executeTakeFirst())) throw wrong('supplierId', 'This supplier no longer exists.');
      const values = { ...fields, companyId, invoiceDate: date, numberKey: body.number ? numberKey(body.number) : null, version: v.version + 1, ...(confirmed ? { unsure: [] } : {}), ...(companyId !== v.companyId ? { orderId: null } : {}),
        // Without these nobody can be asked to approve it, and the database would refuse it where it stands.
        ...(!body.number || !date || body.total === null || !body.supplierId ? { state: 'checks' as const } : {}) };
      const bankValues = bank === undefined ? {} : bank === null ? { bankRouting: null, bankAccount: null, bankMac: null, bankLast4: null } : { bankRouting: this.vault.seal(bank.routing, `invoice-bank ${id}`), bankAccount: this.vault.seal(bank.account, `invoice-bank ${id}`), bankMac: this.suppliers.bankMac(bank), bankLast4: bank.account.slice(-4) };
      const diff = changes(v as Record<string, unknown>, { ...fields, companyId, invoiceDate: date, ...(bank !== undefined ? { bankLast4: bank?.account.slice(-4) ?? null } : {}) });
      // Another account can end with the same four digits.
      const otherBank = bank !== undefined && (v.bankMac?.toString('hex') ?? null) !== (bankValues.bankMac?.toString('hex') ?? null);
      if (otherBank) diff.bankLast4 ??= [v.bankLast4, bank?.account.slice(-4) ?? null];
      const before = await ctx.trx.selectFrom('invoiceLines').selectAll().where('invoiceId', '=', id).orderBy('lineNo').execute();
      const lineDiff = await this.saveLines(ctx, id, companyId, before, lines);
      await ctx.trx.updateTable('invoices').set({ ...values, ...bankValues, ...(otherBank ? { bankBy: bank ? who.person : null } : {}) }).where('id', '=', id).execute();
      // Comparing and confirming without a change is not a hand in the numbers.
      if (Object.keys(diff).length || lineDiff) await this.touched(ctx.trx, id, who.person);
      if (Object.keys(diff).length || lineDiff || (confirmed && v.unsure.length)) ctx.audit({ action: confirmed && v.unsure.length ? 'invoice.confirmed' : 'invoice.changed', entity: 'invoice', entityId: id, companyId, label: body.number ?? v.number, data: { ...diff, ...(lineDiff ? { lines: lineDiff } : {}), ...(confirmed && v.unsure.length ? { compared: v.unsure } : {}) } });
      await this.flow.advance(ctx, id);
      if (confirmed) ctx.job('read', { invoiceId: id, learn: true });
      return { version: v.version + 1 };
    }).catch((err) => {
      if ((err as { code?: string }).code === '23503') throw invalid('A branch, department, account or cost center does not belong to this company. Choose it again.');
      throw err;
    });
  }
  private async saveLines(ctx: Ctx, id: string, companyId: string, before: { id: string; lineNo: number; description: string; quantity: string; unitPrice: string; amount: string; itemNumber: string | null; orderLineId: string | null; accountId: string | null; costCenterId: string | null }[], lines: Body['lines']): Promise<[unknown, unknown] | null> {
    const accounts = [...new Set(lines.flatMap((l) => l.accountId ?? []))];
    const centers = [...new Set(lines.flatMap((l) => l.costCenterId ?? []))];
    if (accounts.length && (await ctx.trx.selectFrom('accounts').select((e) => e.fn.countAll<number>().as('n')).where('companyId', '=', companyId).where('id', 'in', accounts).executeTakeFirstOrThrow()).n !== accounts.length) throw invalid('An account does not belong to this company. Choose it again.');
    if (centers.length && (await ctx.trx.selectFrom('costCenters').select((e) => e.fn.countAll<number>().as('n')).where('companyId', '=', companyId).where('id', 'in', centers).executeTakeFirstOrThrow()).n !== centers.length) throw invalid('A cost center does not belong to this company. Choose it again.');
    const plain = (l: { description: string; quantity: string; unitPrice: string; amount: string; itemNumber: string | null; accountId: string | null; costCenterId: string | null; orderLineId: string | null }) => [l.itemNumber, l.description, Number(l.quantity), Number(l.unitPrice), Number(l.amount), l.orderLineId, l.accountId, l.costCenterId];
    const known = new Set(before.map((l) => l.id));
    if (before.length === lines.length && before.every((b, i) => b.id === lines[i]!.id && JSON.stringify(plain(b)) === JSON.stringify(plain(lines[i]!)))) return null;
    const keep = lines.flatMap((l) => (l.id && known.has(l.id) ? [l.id] : []));
    await ctx.trx.deleteFrom('invoiceLines').where('invoiceId', '=', id).$if(keep.length > 0, (q) => q.where('id', 'not in', keep)).execute();
    // Out of the way first, because two lines may swap their places.
    await ctx.trx.updateTable('invoiceLines').set({ lineNo: sql`-line_no` }).where('invoiceId', '=', id).execute();
    for (const [i, l] of lines.entries()) {
      const { id: lineId, ...v } = l;
      if (lineId && known.has(lineId)) await ctx.trx.updateTable('invoiceLines').set({ ...v, lineNo: i + 1 }).where('id', '=', lineId).where('invoiceId', '=', id).execute();
      else await ctx.trx.insertInto('invoiceLines').values({ ...v, invoiceId: id, lineNo: i + 1 }).execute();
    }
    return [before.map(plain), lines.map(plain)];
  }

  private async openProblem(ctx: Ctx, invoiceId: string, problemId: string) {
    const p = await ctx.trx.selectFrom('problems').selectAll().where('id', '=', problemId).where('invoiceId', '=', invoiceId).forUpdate().executeTakeFirst();
    if (!p) throw notFound('This problem');
    if (p.state !== 'open') throw conflict('This is already settled.');
    return p;
  }

  /** Waves one difference through, with a reason. If it grows afterwards, it is a new one. */
  async accept(who: Actor, id: string, problemId: string, reason: string): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await this.mayChange(ctx, who, id, 'invoices.view');
      const p = await this.openProblem(ctx, id, problemId);
      const kind = p.kind as ProblemKind;
      if (!ACCEPTABLE.includes(kind)) throw invalid('This cannot be accepted. It has to be put right.');
      if (!who.may('invoices.settle', v.companyId) && !(who.may('invoices.answer', v.companyId) && FOR_PURCHASING.includes(kind))) throw forbidden('You may not accept this difference.');
      await ctx.trx.updateTable('problems').set({ state: 'accepted', endedAt: new Date(), endedBy: who.person, reason }).where('id', '=', p.id).execute();
      ctx.audit({ action: 'invoice.accepted', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number, data: { kind, reason, facts: p.facts } });
      await this.flow.advance(ctx, id);
    });
  }

  async give(who: Actor, id: string, problemId: string, to: string, note: string | null): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await this.mayChange(ctx, who, id, 'invoices.view');
      if (!who.may('invoices.edit', v.companyId) && !who.may('invoices.answer', v.companyId) && !who.may('invoices.settle', v.companyId)) throw forbidden();
      const p = await this.openProblem(ctx, id, problemId);
      const person = await ctx.trx.selectFrom('users as u').select(['u.name', 'u.email']).where('u.id', '=', to).where('u.active', '=', true).where((e) => e.exists(e.selectFrom('grants as g').select('g.role').whereRef('g.userId', '=', 'u.id').where('g.role', 'in', ['clerk', 'lead', 'purchasing', 'controller']).where((o) => o.or([o('g.companyId', 'is', null), o('g.companyId', '=', v.companyId)])))).executeTakeFirst();
      if (!person) throw wrong('userId', 'This person cannot work on invoices of this company.');
      await ctx.trx.updateTable('problems').set({ ownerId: to, ownedAt: new Date() }).where('id', '=', p.id).execute();
      ctx.audit({ action: 'invoice.given', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number, data: { kind: p.kind, to: person.name, note } });
      if (to !== who.id) this.nudge(ctx, person, v, p.kind as ProblemKind, `${who.name} gave you`, note);
    });
  }
  async remind(who: Actor, id: string, problemId: string): Promise<{ name: string }> {
    return this.work.run(who, async (ctx) => {
      const v = await this.mayChange(ctx, who, id, 'invoices.view');
      const p = await this.openProblem(ctx, id, problemId);
      const person = p.ownerId && (await ctx.trx.selectFrom('users').select(['name', 'email']).where('id', '=', p.ownerId).executeTakeFirst());
      if (!person) throw invalid('Nobody has this yet. Give it to somebody.');
      if (p.remindedAt && Date.now() - p.remindedAt.getTime() < 4 * 3_600_000) throw conflict(`${person.name} was reminded less than four hours ago.`);
      await ctx.trx.updateTable('problems').set({ remindedAt: new Date() }).where('id', '=', p.id).execute();
      ctx.audit({ action: 'invoice.reminded', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number, data: { kind: p.kind, to: person.name } });
      this.nudge(ctx, person, v, p.kind as ProblemKind, `${who.name} asks you to look at`, null);
      return { name: person.name };
    });
  }
  private nudge(ctx: Ctx, to: { name: string; email: string }, v: { id: string; number: string | null; supplierName: string | null }, kind: ProblemKind, lead: string, note: string | null) {
    ctx.mail(to.email, `${PROBLEM_KINDS[kind].name}: invoice ${v.number ?? 'without a number'}`, `Hello ${to.name},\n\n${lead} invoice ${v.number ?? 'without a number'}${v.supplierName ? ` from ${v.supplierName}` : ''}. ${PROBLEM_KINDS[kind].name}.${note ? `\n\n"${note}"` : ''}\n\n${this.config.APP_URL}/exceptions/${v.id}`);
  }

  async reject(who: Actor, id: string, reason: string): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await this.mayChange(ctx, who, id);
      if (!EDITABLE.includes(v.state)) throw conflict('This invoice can no longer be rejected.');
      await this.approvals.cancel(ctx, id);
      await ctx.trx.updateTable('problems').set({ state: 'gone', endedAt: new Date(), endedBy: who.person }).where('invoiceId', '=', id).where('state', '=', 'open').execute();
      await ctx.trx.updateTable('invoices').set({ state: 'rejected', endedReason: reason, version: v.version + 1 }).where('id', '=', id).execute();
      ctx.audit({ action: 'invoice.rejected', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number, data: { reason } });
      // Others may have waited for the order or looked like a copy of this one.
      if (v.supplierId) await this.suppliers.recheck(ctx, v.supplierId);
    });
  }
  async reopen(who: Actor, id: string, reason: string): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await this.flow.lock(ctx.trx, id);
      if (!v) throw notFound('This invoice');
      who.see('invoices.view', v.companyId, 'This invoice');
      who.must('invoices.settle', v.companyId);
      if (v.state !== 'rejected') throw conflict('Only a rejected invoice can be opened again.');
      await ctx.trx.updateTable('invoices').set({ state: 'checks', endedReason: null, version: v.version + 1 }).where('id', '=', id).execute();
      ctx.audit({ action: 'invoice.reopened', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number, data: { reason } });
      await this.flow.advance(ctx, id);
    });
  }

  async comment(who: Actor, id: string, text: string): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await this.mayChange(ctx, who, id, 'invoices.view');
      await ctx.trx.insertInto('comments').values({ invoiceId: id, userId: who.person, text }).execute();
      ctx.audit({ action: 'invoice.commented', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number });
    });
  }

  /** Writes to the supplier. Only to an address on file, so that nobody can be tricked into answering a fraudster. */
  async askSupplier(who: Actor, id: string, body: z.output<typeof AskBody>): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await this.mayChange(ctx, who, id, 'invoices.view');
      if (!who.may('invoices.edit', v.companyId) && !who.may('invoices.answer', v.companyId)) throw forbidden();
      const s = v.supplierId ? await ctx.trx.selectFrom('suppliers').select('email').where('id', '=', v.supplierId).executeTakeFirst() : undefined;
      if (!s?.email || s.email !== body.to) throw wrong('to', 'Use the address in the supplier record. If it changed, change it there first.');
      const me = await ctx.trx.selectFrom('users').select(['name', 'email']).where('id', '=', who.person).executeTakeFirstOrThrow();
      ctx.mail(body.to, body.subject, `${body.text}\n\n${me.name}\n${me.email}`);
      ctx.audit({ action: 'invoice.asked_supplier', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number, data: { to: body.to, subject: body.subject, text: body.text } });
    });
  }
}

interface Kept { fields?: Record<string, unknown>; lines?: { description: string; box?: unknown }[] }
/** Lines that somebody added or rewrote have no place on the page any more. */
const placesOf = (r: Kept | null, lines: { id: string; description: string }[]): Record<string, unknown> => {
  const left = [...(r?.lines ?? [])];
  const found: Record<string, unknown> = { ...r?.fields };
  for (const l of lines) {
    const i = left.findIndex((x) => x.description.slice(0, 500) === l.description);
    if (i >= 0) { const [x] = left.splice(i, 1); if (x!.box) found[`line:${l.id}`] = { value: l.description, confidence: 1, box: x!.box }; }
  }
  return found;
};
