import { Injectable } from '@nestjs/common';
import { check, type CheckInput, dec, type Finding, findByName, type InvoiceField, numberKey, pairLines, PROBLEM_KINDS, type ProblemKind } from '@apex/shared';
import { sql } from 'kysely';
import { SYSTEM } from '../../core/actor.js';
import type { Trx } from '../../core/db.js';
import { type Ctx, Work } from '../../core/work.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { OrdersService } from '../orders/orders.controller.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { Vault } from '../../core/crypto.js';
import { Owners } from './owners.js';

/** Problems that the checks do not find themselves. */
const ELSEWHERE: ProblemKind[] = ['approver', 'export'];

export type InvoiceRow = NonNullable<Awaited<ReturnType<Flow['lock']>>>;

/**
 * Moves an invoice as far as it gets: checks it, opens and closes problems, and hands it to the approvers when nothing is
 * wrong. Called after everything that could make a difference, and harmless when nothing changed.
 */
@Injectable()
export class Flow {
  constructor(
    private readonly work: Work,
    private readonly owners: Owners,
    private readonly approvals: ApprovalsService,
    private readonly suppliers: SuppliersService,
    private readonly vault: Vault,
    orders: OrdersService,
  ) {
    approvals.recheck = (ctx, invoiceId) => this.advance(ctx, invoiceId);
    suppliers.recheck = (ctx, supplierId) => this.again(ctx, sql<boolean>`(i.supplier_id = ${supplierId} or i.supplier_id is null)`);
    orders.recheck = (ctx, orderId) => this.again(ctx, sql<boolean>`(i.order_id = ${orderId} or (i.order_id is null and i.order_number is not null and i.company_id = (select company_id from app.orders where id = ${orderId})))`);
  }

  lock(trx: Trx, id: string) {
    return trx.selectFrom('invoices').selectAll().where('id', '=', id).forUpdate().executeTakeFirst();
  }

  /** Looks again at every unfinished invoice that could be concerned. */
  async again(ctx: Ctx, which: ReturnType<typeof sql<boolean>>, newRules = false): Promise<void> {
    const rows = await sql<{ id: string }>`select i.id from app.invoices i where i.state in ('checks', 'approval') and ${which} order by i.id limit 500`.execute(ctx.trx);
    for (const { id } of rows.rows) {
      if (newRules) await this.approvals.cancel(ctx, id);
      await this.advance(ctx, id);
    }
  }
  /** Every hour, one transaction for each, so that one invoice cannot hold up the others. */
  async everyHour(): Promise<void> {
    const rows = await this.work.read.selectFrom('invoices').select('id').where('state', 'in', ['checks', 'approval']).orderBy('id').execute();
    for (const { id } of rows) await this.work.run(SYSTEM, (ctx) => this.advance(ctx, id));
  }

  async advance(ctx: Ctx, id: string): Promise<void> {
    const v = await this.lock(ctx.trx, id);
    if (!v || (v.state !== 'checks' && v.state !== 'approval')) return;
    // Two copies of one invoice that arrive in the same second must see each other.
    if (v.numberKey) await sql`select pg_advisory_xact_lock(hashtext(${`twin ${v.supplierId ?? v.supplierName} ${v.numberKey}`}))`.execute(ctx.trx);

    const input = await this.gather(ctx.trx, v);
    const accepted = await ctx.trx.selectFrom('problems').select(['kind', 'key']).where('invoiceId', '=', id).where('state', '=', 'accepted').execute();
    const waved = new Set(accepted.map((a) => `${a.kind} ${a.key}`));
    const findings = check(input).filter((f) => !waved.has(`${f.kind} ${f.key}`));
    await this.sync(ctx, v, findings);
    await this.warnCopies(ctx, v);

    if (findings.length) {
      await this.approvals.cancel(ctx, id);
      await this.close(ctx.trx, id, ['approver']);
      if (v.state !== 'checks') await ctx.trx.updateTable('invoices').set({ state: 'checks' }).where('id', '=', id).execute();
      return;
    }
    // The page does not say when it is due, but we agreed on something with this supplier.
    if (!v.dueDate) await sql`update app.invoices i set due_date = i.invoice_date + s.terms_days from app.suppliers s where i.id = ${id} and s.id = i.supplier_id and s.terms_days is not null`.execute(ctx.trx);
    await this.approvals.ensure(ctx, v.id, accepted.length > 0);
  }

  /** A copy that came later may have been read first, when this one had no number yet. It has to look again. */
  private async warnCopies(ctx: Ctx, v: InvoiceRow): Promise<void> {
    if (!v.numberKey) return;
    const later = await sql<{ id: string }>`
      select i.id from app.invoices i
      where i.state in ('checks', 'approval') and i.number_key = ${v.numberKey} and i.id <> ${v.id} and (i.received_at, i.id) > (select received_at, id from app.invoices where id = ${v.id})
        and (i.supplier_id = ${v.supplierId} or (i.supplier_id is null and lower(i.supplier_name) = lower(${v.supplierName})))
        and not exists (select 1 from app.problems p where p.invoice_id = i.id and p.kind = 'duplicate' and p.state in ('open', 'accepted'))
      order by i.received_at, i.id limit 20`.execute(ctx.trx);
    for (const { id } of later.rows) await this.advance(ctx, id);
  }

  /** Which accounts people chose on the last invoices of this supplier: for the same words, or for everything when it was always the same. */
  private async codedBefore(trx: Trx, v: { id: string; supplierId: string; companyId: string }): Promise<(description: string) => { accountId: string; costCenterId: string | null } | null> {
    const { rows } = await sql<{ words: string; accountId: string; costCenterId: string | null }>`
      with last as (select id, received_at from app.invoices where supplier_id = ${v.supplierId} and company_id = ${v.companyId} and id <> ${v.id} and state in ('approval', 'posting', 'posted') order by received_at desc limit 30)
      select lower(l.description) as words, l.account_id, l.cost_center_id from last join app.invoice_lines l on l.invoice_id = last.id join app.accounts a on a.id = l.account_id and a.active order by last.received_at desc, l.line_no`.execute(trx);
    const one = new Set(rows.map((r) => r.accountId)).size === 1 ? rows[0]! : null;
    return (description) => rows.find((r) => r.words === description.toLowerCase()) ?? one;
  }

  async close(trx: Trx, invoiceId: string, kinds: ProblemKind[], by: string | null = null): Promise<void> {
    await trx.updateTable('problems').set({ state: 'gone', endedAt: new Date(), endedBy: by }).where('invoiceId', '=', invoiceId).where('kind', 'in', kinds).where('state', '=', 'open').execute();
  }

  async open(ctx: Ctx, v: { id: string; companyId: string }, f: Finding, first: (string | null)[] = []): Promise<void> {
    const owner = await this.owners.choose(ctx.trx, f.kind, v.companyId, first);
    await ctx.trx.insertInto('problems').values({ invoiceId: v.id, kind: f.kind, key: f.key, grouping: PROBLEM_KINDS[f.kind].group, field: f.field, facts: JSON.stringify(f.facts), ...owner }).onConflict((c) => c.doNothing()).execute();
  }

  private async sync(ctx: Ctx, v: InvoiceRow, findings: Finding[]): Promise<void> {
    const open = await ctx.trx.selectFrom('problems').select(['id', 'kind', 'key']).where('invoiceId', '=', v.id).where('state', '=', 'open').where('kind', 'not in', ELSEWHERE).execute();
    const now = new Map(findings.map((f) => [`${f.kind} ${f.key}`, f]));
    for (const p of open) {
      const same = now.get(`${p.kind} ${p.key}`);
      if (same) {
        await ctx.trx.updateTable('problems').set({ facts: JSON.stringify(same.facts), field: same.field }).where('id', '=', p.id).execute();
        now.delete(`${p.kind} ${p.key}`);
      } else {
        await ctx.trx.updateTable('problems').set({ state: 'gone', endedAt: new Date(), endedBy: ctx.actor.id && ctx.actor.kind === 'person' ? ctx.actor.id : null }).where('id', '=', p.id).execute();
      }
    }
    if (!now.size) return;
    const buyer = v.orderId ? await ctx.trx.selectFrom('orders').select('buyerId').where('id', '=', v.orderId).executeTakeFirst() : undefined;
    for (const f of now.values()) {
      if (f.kind === 'bank' && v.supplierId && v.bankRouting && v.bankAccount)
        await this.suppliers.openChange(ctx.trx, v.supplierId, { bankName: null, routing: this.vault.open(v.bankRouting, `invoice-bank ${v.id}`), account: this.vault.open(v.bankAccount, `invoice-bank ${v.id}`) }, { userId: v.bankBy, invoiceId: v.id });
      await this.open(ctx, v, f, [buyer?.buyerId ?? null, v.enteredBy]);
      ctx.audit({ action: 'invoice.problem', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number ?? v.supplierName, data: { kind: f.kind } });
    }
  }

  private async gather(trx: Trx, v: InvoiceRow): Promise<CheckInput> {
    const company = await trx.selectFrom('companies as c').leftJoin('connections as x', 'x.id', 'c.connectionId').leftJoin('branches as b', (j) => j.onRef('b.companyId', '=', 'c.id').on('b.id', '=', v.branchId)).select(['c.name', 'c.currency', 'c.taxRate', 'c.priceTolerance', 'c.orderNeededAbove', 'x.kind', 'b.taxRate as branchRate']).where('c.id', '=', v.companyId).executeTakeFirstOrThrow();
    const supplier = v.supplierId ? await trx.selectFrom('suppliers').select(['id', 'name', 'blockedReason', 'ordersNotNeeded']).where('id', '=', v.supplierId).executeTakeFirst() : undefined;
    const similar = !supplier && v.supplierName ? findByName(v.supplierName, await trx.selectFrom('suppliers').select(['id', 'name']).execute()).similar : [];

    // ------------------------------------------ the order
    let orderId = v.orderId;
    if (v.orderNumber) {
      const candidates = await trx.selectFrom('orders').select(['id', 'number']).where('companyId', '=', v.companyId).where((e) => e.or([e(e.fn<string>('upper', ['number']), '=', v.orderNumber!.toUpperCase()), e('number', 'ilike', `%${orderKey(v.orderNumber!).replace(/[%_\\]/g, '')}%`)])).limit(200).execute();
      const exact = candidates.find((o) => o.number.toUpperCase() === v.orderNumber!.toUpperCase());
      const like = candidates.filter((o) => orderKey(o.number) === orderKey(v.orderNumber!));
      orderId = exact?.id ?? (like.length === 1 ? like[0]!.id : null);
    } else orderId = null;
    if (orderId !== v.orderId) {
      await trx.updateTable('invoices').set({ orderId }).where('id', '=', v.id).execute();
      v.orderId = orderId;
    }
    const order = orderId ? await trx.selectFrom('orders as o').innerJoin('suppliers as s', 's.id', 'o.supplierId').select(['o.id', 'o.number', 'o.supplierId', 's.name as supplierName', 'o.currency', 'o.state']).where('o.id', '=', orderId).executeTakeFirst() : undefined;
    const ordered = order
      ? (await sql<{ id: string; lineNo: number; description: string; itemNumber: string | null; quantity: string; unitPrice: string; accountId: string | null; invoiced: string }>`
          select l.id, l.line_no, l.description, l.item_number, l.quantity, l.unit_price, l.account_id,
            greatest(l.erp_invoiced, coalesce(sum(x.quantity) filter (where i.state = 'posted'), 0)) + coalesce(sum(x.quantity) filter (where i.state <> 'posted'), 0) as invoiced
          from app.order_lines l
          left join (app.invoice_lines x join app.invoices i on i.id = x.invoice_id and i.state <> 'rejected' and i.id <> ${v.id}) on x.order_line_id = l.id
          where l.order_id = ${order.id} group by l.id order by l.line_no`.execute(trx)).rows
      : [];

    // ------------------------------------------ the lines, with the pairs and accounts we can work out ourselves
    const lines = await trx.selectFrom('invoiceLines').selectAll().where('invoiceId', '=', v.id).orderBy('lineNo').execute();
    // Minus 100 at minus $50 asks for the same money as 100 at $50. Kept as it is, it would be below every price and quantity of an order.
    for (const l of lines.filter((x) => dec(x.quantity).lt(0) && dec(x.unitPrice).lt(0))) {
      Object.assign(l, { quantity: dec(l.quantity).neg().toString(), unitPrice: dec(l.unitPrice).neg().toString() });
      await trx.updateTable('invoiceLines').set({ quantity: l.quantity, unitPrice: l.unitPrice }).where('id', '=', l.id).execute();
    }
    const forCheck = lines.map((l) => ({ id: l.id, description: l.description, itemNumber: l.itemNumber, quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount, orderLineId: l.orderLineId, hasAccount: l.accountId !== null }));
    const pairs = pairLines(forCheck, ordered);
    const usual = v.supplierId ? await trx.selectFrom('supplierCompanies').select(['accountId', 'costCenterId']).where('supplierId', '=', v.supplierId).where('companyId', '=', v.companyId).executeTakeFirst() : undefined;
    const before = v.supplierId && lines.some((l) => !l.accountId) ? await this.codedBefore(trx, { ...v, supplierId: v.supplierId }) : null;
    for (const [n, l] of lines.entries()) {
      const pair = pairs.get(l.id)?.id ?? null;
      const known = l.accountId ? null : before?.(l.description);
      const accountId = l.accountId ?? ordered.find((o) => o.id === pair)?.accountId ?? known?.accountId ?? usual?.accountId ?? null;
      // A cost center comes along only with the account that it was used with.
      const costCenterId = l.costCenterId ?? (known && known.accountId === accountId ? known.costCenterId : null) ?? usual?.costCenterId ?? null;
      if (pair !== l.orderLineId || accountId !== l.accountId || costCenterId !== l.costCenterId) await trx.updateTable('invoiceLines').set({ orderLineId: pair, accountId, costCenterId }).where('id', '=', l.id).execute();
      forCheck[n]!.orderLineId = pair;
      forCheck[n]!.hasAccount = accountId !== null;
    }

    // ------------------------------------------ has it been here before
    const who = v.supplierId ? sql`i.supplier_id = ${v.supplierId}` : sql`i.supplier_id is null and lower(i.supplier_name) = lower(${v.supplierName})`;
    const twins = (await sql<CheckInput['twins'][number]>`
      select i.id, coalesce(i.number, '') as number, i.invoice_date as date, coalesce(i.total, 0) as total, i.state,
        (i.file_id is not null and f.sha256 = (select sha256 from app.files where id = ${v.fileId})) as same_file,
        (${who} and i.number_key = ${v.numberKey}) is true as same_number
      from app.invoices i left join app.files f on f.id = i.file_id
      where i.id <> ${v.id} and i.state <> 'rejected' and i.state <> 'reading'
        -- Compared inside the database: JavaScript cuts the time to milliseconds, and two invoices can share one.
        -- The one that came later is the copy, or both would wait for each other. One that is already approved always counts.
        and ((i.received_at, i.id) < (select received_at, id from app.invoices where id = ${v.id}) or i.state in ('posting', 'posted'))
        and (f.sha256 = (select sha256 from app.files where id = ${v.fileId})
          or (${who} and (i.number_key = ${v.numberKey} or (i.total = ${v.total} and i.total <> 0 and abs(i.invoice_date - ${v.invoiceDate}::date) <= 3 and i.company_id = ${v.companyId}))))
      order by i.received_at limit 5`.execute(trx)).rows;

    const accounts = v.supplierId ? await trx.selectFrom('bankAccounts').select(['mac', 'last4']).where('supplierId', '=', v.supplierId).where('active', '=', true).execute() : [];
    const known = !v.bankMac || accounts.some((a) => a.mac.equals(v.bankMac!));
    return {
      invoice: { number: v.number, date: v.invoiceDate, orderNumber: v.orderNumber, currency: v.currency, subtotal: v.subtotal, freight: v.freight, tax: v.tax, taxRate: v.taxRate, total: v.total, supplierName: supplier?.name ?? v.supplierName, unsure: v.unsure as InvoiceField[], bankLast4: v.bankLast4, lines: forCheck },
      company: { name: company.name, currency: company.currency, taxRate: company.branchRate ?? company.taxRate, priceTolerance: company.priceTolerance, orderNeededAbove: company.orderNeededAbove, needsAccounts: company.kind === 'business_central' },
      supplier: supplier ? { id: supplier.id, name: supplier.name, blocked: supplier.blockedReason, ordersNotNeeded: supplier.ordersNotNeeded } : null,
      similarSuppliers: similar,
      newBank: supplier && !known ? { last4: v.bankLast4!, onFile: accounts.map((a) => a.last4) } : null,
      order: order ? { ...order, lines: ordered } : null,
      twins,
    };
  }
}

/** "PO 10482", "P.O.#10482" and "10482" mean the same order. */
const orderKey = (number: string) => numberKey(number.replace(/^\s*(p\.?\s?o\.?|order)\s*[#:no.]*\s*/i, ''));
