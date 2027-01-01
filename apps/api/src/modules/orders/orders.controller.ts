import { Body, Controller, Get, Injectable, Param, Post, Put, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { cents, dec, id, OrderBody, OrderQuery, sum } from '@apex/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import type { Trx } from '../../core/db.js';
import { conflict, invalid, notFound } from '../../core/problem.js';
import { type Ctx, Work } from '../../core/work.js';

type Body_ = z.output<typeof OrderBody>;
type Line = Omit<Body_['lines'][number], 'accountId'> & { accountId: string | null; erpInvoiced?: string };

@Injectable()
export class OrdersService {
  /** Set by the invoices module. Invoices that wait for an order look again when it arrives or changes. */
  recheck: (ctx: Ctx, orderId: string) => Promise<void> = async () => {};

  constructor(private readonly work: Work) {}

  async list(who: Actor, q: z.output<typeof OrderQuery>) {
    const mine = who.companies('orders.view');
    if (q.companyId) who.see('orders.view', q.companyId, 'This company');
    let base = this.work.read.selectFrom('orders as o').innerJoin('suppliers as s', 's.id', 'o.supplierId').innerJoin('companies as c', 'c.id', 'o.companyId');
    if (mine !== 'all') base = base.where('o.companyId', 'in', mine);
    if (q.companyId) base = base.where('o.companyId', '=', q.companyId);
    if (q.supplierId) base = base.where('o.supplierId', '=', q.supplierId);
    if (q.state) base = base.where('o.state', '=', q.state);
    if (q.search) { const t = `%${q.search.replace(/[%_\\]/g, '\\$&')}%`; base = base.where((e) => e.or([e('o.number', 'ilike', t), e('s.name', 'ilike', t)])); }
    const [rows, count] = await Promise.all([
      base.select((e) => ['o.id', 'o.number', 'o.orderDate', 'o.currency', 'o.total', 'o.state', 'o.companyId', 'c.name as companyName', 'o.supplierId', 's.name as supplierName',
        e.selectFrom('invoices as i').whereRef('i.orderId', '=', 'o.id').where('i.state', '<>', 'rejected').select(sql<string>`coalesce(sum(coalesce(i.subtotal, i.total - coalesce(i.tax, 0) - coalesce(i.freight, 0))), 0)`.as('t')).as('invoiced')]).orderBy('o.orderDate', (o) => o.desc().nullsLast()).orderBy('o.id', 'desc').limit(q.size).offset((q.page - 1) * q.size).execute(),
      base.select((e) => e.fn.countAll<number>().as('n')).executeTakeFirstOrThrow(),
    ]);
    return { rows, total: count.n, page: q.page, size: q.size };
  }

  async one(who: Actor, orderId: string) {
    const k = this.work.read;
    const row = await k.selectFrom('orders as o').innerJoin('suppliers as s', 's.id', 'o.supplierId').innerJoin('companies as c', 'c.id', 'o.companyId').leftJoin('users as u', 'u.id', 'o.buyerId').selectAll('o').select(['s.name as supplierName', 'c.name as companyName', 'u.name as buyerName']).where('o.id', '=', orderId).executeTakeFirst();
    if (!row) throw notFound('This order');
    who.see('orders.view', row.companyId, 'This order');
    const [lines, invoices] = await Promise.all([
      k.selectFrom('orderLines as l').select((e) => ['l.id', 'l.lineNo', 'l.itemNumber', 'l.description', 'l.quantity', 'l.unitPrice', 'l.amount', 'l.erpInvoiced',
        e.selectFrom('invoiceLines as x').innerJoin('invoices as i', 'i.id', 'x.invoiceId').whereRef('x.orderLineId', '=', 'l.id').where('i.state', '<>', 'rejected').select((y) => y.fn.coalesce(y.fn.sum<string>('x.quantity'), y.lit(0)).as('q')).as('invoiced')]).where('l.orderId', '=', orderId).orderBy('l.lineNo').execute(),
      k.selectFrom('invoices').select(['id', 'number', 'invoiceDate', 'total', 'state']).where('orderId', '=', orderId).orderBy('receivedAt').execute(),
    ]);
    return { ...row, lines, invoices };
  }

  async save(who: Actor, orderId: string | null, body: Body_) {
    who.see('orders.edit', body.companyId, 'This company');
    return this.work.run(who, async (ctx) => {
      const accounts = [...new Set(body.lines.flatMap((l) => l.accountId ?? []))];
      if (accounts.length && (await ctx.trx.selectFrom('accounts').select('id').where('companyId', '=', body.companyId).where('id', 'in', accounts).execute()).length !== accounts.length) throw invalid('An account does not belong to this company. Choose it again.');
      if (orderId) {
        const before = await ctx.trx.selectFrom('orders').select(['companyId', 'erpId']).where('id', '=', orderId).forUpdate().executeTakeFirst();
        if (!before || before.companyId !== body.companyId) throw notFound('This order');
        if (before.erpId) throw invalid('This order comes from your ERP. Change it there, and it is updated here.');
      }
      const result = await this.write(ctx.trx, orderId, { ...body, erpId: null });
      ctx.audit({ action: orderId ? 'order.changed' : 'order.added', entity: 'order', entityId: result.id, companyId: body.companyId, label: body.number, data: { total: result.total, lines: body.lines.length } });
      await this.recheck(ctx, result.id);
      return { id: result.id };
    }).catch((err) => {
      const { code, constraint } = err as { code?: string; constraint?: string };
      if (code === '23505' && constraint === 'orders_number') throw conflict('This company already has an order with this number.');
      if (code === '23503') throw invalid('The supplier, buyer or account you chose no longer exists.');
      throw err;
    });
  }

  /** Also used by the ERP connection. Lines keep their id, because invoice lines point to them. */
  async write(trx: Trx, orderId: string | null, o: Omit<Body_, 'lines'> & { lines: Line[]; erpId: string | null }): Promise<{ id: string; total: string }> {
    const lines = o.lines.map((l) => ({ ...l, amount: cents(dec(l.quantity).times(l.unitPrice)) }));
    const total = cents(sum(lines.map((l) => l.amount)));
    const values = { companyId: o.companyId, supplierId: o.supplierId, number: o.number, orderDate: o.orderDate, currency: o.currency, state: o.state, buyerId: o.buyerId, erpId: o.erpId, total, updatedAt: new Date() };
    const { id: saved } = orderId
      ? await trx.updateTable('orders').set(values).where('id', '=', orderId).returning('id').executeTakeFirstOrThrow()
      : await trx.insertInto('orders').values(values).returning('id').executeTakeFirstOrThrow();
    await trx.deleteFrom('orderLines').where('orderId', '=', saved).where('lineNo', 'not in', lines.map((l) => l.lineNo)).execute();
    for (const l of lines) {
      const line = { itemNumber: l.itemNumber, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount, accountId: l.accountId, erpInvoiced: l.erpInvoiced ?? '0' };
      await trx.insertInto('orderLines').values({ orderId: saved, lineNo: l.lineNo, ...line }).onConflict((c) => c.columns(['orderId', 'lineNo']).doUpdateSet(line)).execute();
    }
    return { id: saved, total };
  }
}

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get() @Access('orders.view') list(@Who() who: Actor, @Query({ schema: OrderQuery }) q: z.output<typeof OrderQuery>) {
    return this.orders.list(who, q);
  }
  @Get(':id') @Access('orders.view') one(@Who() who: Actor, @Param('id', { schema: id }) order: string) {
    return this.orders.one(who, order);
  }
  @Post() @Access('orders.edit') add(@Who() who: Actor, @Body({ schema: OrderBody }) body: Body_) {
    return this.orders.save(who, null, body);
  }
  @Put(':id') @Access('orders.edit') change(@Who() who: Actor, @Param('id', { schema: id }) order: string, @Body({ schema: OrderBody }) body: Body_) {
    return this.orders.save(who, order, body);
  }
}
