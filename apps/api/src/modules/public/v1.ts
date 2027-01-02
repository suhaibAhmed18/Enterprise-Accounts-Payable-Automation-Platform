import { Body, Controller, Get, Headers, HttpCode, Injectable, Param, Post, Put, Query, Req as Request, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiConsumes, ApiExcludeEndpoint, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { id as uuid, nameKey, numberKey } from '@apex/shared';
import type { FastifyReply } from 'fastify';
import { sql } from 'kysely';
import type { z } from 'zod';
import { Access, type Req, Who } from '../../core/access.js';
import { sha256 } from '../../core/crypto.js';
import type { Trx } from '../../core/db.js';
import { FileStore } from '../../core/files.js';
import type { KeyActor } from '../../core/key-actor.js';
import { conflict, invalid, notFound, Problem } from '../../core/problem.js';
import { type Ctx, Work } from '../../core/work.js';
import { ErpService } from '../erp/erp.service.js';
import { PostingService } from '../erp/posting.service.js';
import { Flow } from '../invoices/flow.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { OrdersService } from '../orders/orders.controller.js';
import { Accounts, CostCenters, NewInvoice, Orders, Posted, Refused, Since, Suppliers } from './shapes.js';

type Of<T extends z.ZodType> = z.output<T>;

/** What other systems can do. Each call is one transaction: all of it is done, or nothing. */
@Injectable()
export class PublicApi {
  /** Written once, when the server starts. */
  description: object = {};

  constructor(
    private readonly work: Work,
    private readonly erp: ErpService,
    private readonly posting: PostingService,
    private readonly flow: Flow,
    private readonly invoices: InvoicesService,
    private readonly orders: OrdersService,
    private readonly files: FileStore,
  ) {}

  private async company(who: KeyActor, code: string, trx: Trx | Work['read'] = this.work.read): Promise<{ id: string; code: string; name: string }> {
    const c = await trx.selectFrom('companies').select(['id', 'code', 'name']).where((e) => e(e.fn<string>('upper', ['code']), '=', code.toUpperCase())).where('active', '=', true).executeTakeFirst();
    if (!c || !who.may('api', c.id)) throw new Problem(422, 'company', `There is no company with the code "${code}", or this key may not use it.`);
    return c;
  }

  /** The same key sent twice gets the first answer, and nothing happens a second time. */
  private once<T extends object>(who: KeyActor, key: string | undefined, content: unknown, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
    if (key !== undefined && !/^[\x21-\x7e]{1,200}$/.test(key)) throw invalid('The Idempotency-Key can have up to 200 letters and digits, without spaces.');
    return this.work.run(who, async (ctx) => {
      if (!key) return fn(ctx);
      const hash = sha256(content instanceof Uint8Array ? content : JSON.stringify(content));
      // A second request that comes at the same moment waits here until the first one is saved.
      const fresh = await ctx.trx.insertInto('apiAnswers').values({ keyId: who.keyId, idempotencyKey: key, requestHash: hash, answer: JSON.stringify({}) }).onConflict((o) => o.doNothing()).returning('keyId').executeTakeFirst();
      if (!fresh) {
        const old = await ctx.trx.selectFrom('apiAnswers').select(['requestHash', 'answer']).where('keyId', '=', who.keyId).where('idempotencyKey', '=', key).executeTakeFirstOrThrow();
        if (!old.requestHash.equals(hash)) throw new Problem(422, 'idempotency', 'This Idempotency-Key was already used for another request.');
        return old.answer as T;
      }
      const answer = await fn(ctx);
      await ctx.trx.updateTable('apiAnswers').set({ answer: JSON.stringify(answer) }).where('keyId', '=', who.keyId).where('idempotencyKey', '=', key).execute();
      return answer;
    });
  }

  // ------------------------------------------------ master data
  async suppliers(who: KeyActor, b: Of<typeof Suppliers>) {
    const c = await this.company(who, b.company);
    return this.work.run(who, async (ctx) => {
      for (const s of b.suppliers) await this.erp.vendor(ctx.trx, c.id, { id: s.number, number: s.number, name: s.name, email: s.email ?? '', phone: s.phone ?? '', addressLine1: s.street ?? '', addressLine2: '', city: s.city ?? '', state: s.state ?? '', postalCode: s.zip ?? '', taxId: s.taxId ?? '', blocked: s.blocked ? 'all' : 'no' }, who);
      return this.received(ctx, c, 'suppliers', b.suppliers.length);
    });
  }
  async accounts(who: KeyActor, b: Of<typeof Accounts>) {
    const c = await this.company(who, b.company);
    return this.work.run(who, async (ctx) => {
      for (const a of b.accounts) {
        const values = { name: a.name, active: a.active, erpId: a.number };
        await ctx.trx.insertInto('accounts').values({ companyId: c.id, number: a.number, ...values }).onConflict((o) => o.columns(['companyId', 'number']).doUpdateSet(values)).execute();
      }
      return this.received(ctx, c, 'accounts', b.accounts.length);
    });
  }
  async costCenters(who: KeyActor, b: Of<typeof CostCenters>) {
    const c = await this.company(who, b.company);
    return this.work.run(who, async (ctx) => {
      for (const x of b.costCenters) {
        const values = { name: x.name, active: x.active, erpId: x.code };
        await ctx.trx.insertInto('costCenters').values({ companyId: c.id, code: x.code, ...values }).onConflict((o) => o.columns(['companyId', 'code']).doUpdateSet(values)).execute();
      }
      return this.received(ctx, c, 'cost centers', b.costCenters.length);
    });
  }
  async putOrders(who: KeyActor, b: Of<typeof Orders>) {
    const c = await this.company(who, b.company);
    return this.work.run(who, async (ctx) => {
      for (const o of b.orders) {
        const id = await this.erp.order(ctx.trx, c.id, {
          id: o.number, number: o.number, orderDate: o.date, vendorId: o.supplier, currencyCode: o.currency, state: o.state,
          lines: o.lines.map((l) => ({ type: 'Item', sequence: l.line, number: l.item ?? '', description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, accountId: l.account, invoiced: l.invoiced })),
        });
        if (!id) throw invalid(`Order ${o.number}: there is no supplier with the number "${o.supplier}" in this company, or every quantity is zero. Nothing was saved.`);
        await this.orders.recheck(ctx, id);
      }
      return this.received(ctx, c, 'orders', b.orders.length);
    });
  }
  private received(ctx: Ctx, c: { id: string; name: string }, what: string, count: number) {
    ctx.audit({ action: 'company.data_received', entity: 'company', entityId: c.id, companyId: c.id, label: c.name, data: { what, count } });
    return { saved: count };
  }

  // ------------------------------------------------ invoices in
  async add(who: KeyActor, key: string | undefined, b: Of<typeof NewInvoice>) {
    const c = await this.company(who, b.company);
    return this.once(who, key, b, async (ctx) => {
      const supplierId = await this.supplier(ctx.trx, c.id, b.supplier);
      const find = async (table: 'accounts' | 'costCenters', column: 'number' | 'code', values: (string | null)[]) => {
        const wanted = [...new Set(values.filter((v): v is string => v !== null))];
        const rows = wanted.length ? await ctx.trx.selectFrom(table).select(['id', sql<string>`${sql.ref(column)}`.as('name')]).where('companyId', '=', c.id).where(sql.ref(column), 'in', wanted).execute() : [];
        const map = new Map(rows.map((r) => [r.name, r.id]));
        const missing = wanted.find((w) => !map.has(w));
        if (missing) throw invalid(`There is no ${table === 'accounts' ? 'account' : 'cost center'} "${missing}" in ${c.name}.`);
        return map;
      };
      const accounts = await find('accounts', 'number', b.lines.map((l) => l.account));
      const centers = await find('costCenters', 'code', b.lines.map((l) => l.costCenter));
      const { id } = await ctx.trx.insertInto('invoices').values({
        companyId: c.id, source: 'api', sender: who.name, state: 'checks', supplierId, supplierName: b.supplier.name, number: b.number, numberKey: numberKey(b.number), invoiceDate: b.date, dueDate: b.dueDate, orderNumber: b.order, currency: b.currency,
        subtotal: b.subtotal, freight: b.freight, tax: b.tax, taxRate: b.taxRate, total: b.total, readAt: new Date(),
      }).returning('id').executeTakeFirstOrThrow();
      await ctx.trx.insertInto('invoiceLines').values(b.lines.map((l, i) => ({ invoiceId: id, lineNo: i + 1, itemNumber: l.item, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount, accountId: l.account ? accounts.get(l.account)! : null, costCenterId: l.costCenter ? centers.get(l.costCenter)! : null }))).execute();
      ctx.audit({ action: 'invoice.arrived', entity: 'invoice', entityId: id, companyId: c.id, label: b.number, data: { source: 'api', from: who.name } });
      await this.flow.advance(ctx, id);
      return { id };
    });
  }
  private async supplier(trx: Trx, companyId: string, s: { number: string | null; name: string | null }): Promise<string | null> {
    if (s.number) {
      const row = await trx.selectFrom('supplierCompanies').select('supplierId').where('companyId', '=', companyId).where('erpNumber', '=', s.number).executeTakeFirst();
      if (!row) throw invalid(`There is no supplier with the number "${s.number}" in this company.`);
      return row.supplierId;
    }
    const same = await trx.selectFrom('suppliers').select('id').where('nameKey', '=', nameKey(s.name!)).limit(2).execute();
    // Somebody chooses by hand when the name alone does not say who it is.
    return same.length === 1 ? same[0]!.id : null;
  }
  async upload(who: KeyActor, key: string | undefined, req: Req) {
    if (!req.isMultipart()) throw invalid('Send the file as a form with the fields "company" and "file".');
    let code: string | undefined;
    let file: { name: string; bytes: Buffer } | undefined;
    for await (const part of req.parts()) {
      if (part.type === 'file') { if (file) throw invalid('Send one file at a time.'); file = { name: part.filename || 'invoice', bytes: await part.toBuffer() }; }
      else if (part.fieldname === 'company') code = String(part.value);
    }
    if (!code || !file) throw invalid('Send the fields "company" and "file".');
    const c = await this.company(who, code);
    const { name, bytes } = file;
    return this.once(who, key, Buffer.concat([Buffer.from(`${c.id}\0`), bytes]), async (ctx) => ({ id: (await this.invoices.add(ctx, { name, bytes }, { companyId: c.id, source: 'api', sender: who.name })).id }));
  }

  // ------------------------------------------------ invoices out
  async list(who: KeyActor, q: Of<typeof Since>) {
    const only = q.company ? [(await this.company(who, q.company)).id] : who.only;
    let base = this.work.read.selectFrom('invoices as i').innerJoin('companies as c', 'c.id', 'i.companyId').select('i.id');
    if (only) base = base.where('i.companyId', 'in', only.length ? [...only] : ['00000000-0000-0000-0000-000000000000']);
    if (q.state) base = base.where('i.state', '=', q.state);
    // Approved, but the supplier was blocked afterwards. It is not to be posted until somebody unblocks them.
    if (q.state === 'posting') base = base.where((e) => e.not(e.exists(e.selectFrom('suppliers as s').select('s.id').whereRef('s.id', '=', 'i.supplierId').where('s.blockedReason', 'is not', null))));
    if (q.after) base = base.where('i.id', '>', q.after);
    const ids = (await base.orderBy('i.id').limit(q.size + 1).execute()).map((r) => r.id);
    const shown = ids.slice(0, q.size);
    return { invoices: await this.read(shown), next: ids.length > q.size ? shown.at(-1)! : null };
  }
  async one(who: KeyActor, id: string) {
    const row = await this.work.read.selectFrom('invoices').select('companyId').where('id', '=', id).executeTakeFirst();
    if (!row || !who.may('api', row.companyId)) throw notFound('This invoice');
    return (await this.read([id]))[0]!;
  }
  private async read(ids: string[]) {
    if (!ids.length) return [];
    const k = this.work.read;
    const [rows, lines, approvals] = await Promise.all([
      k.selectFrom('invoices as i').innerJoin('companies as c', 'c.id', 'i.companyId').leftJoin('suppliers as s', 's.id', 'i.supplierId').leftJoin('supplierCompanies as x', (j) => j.onRef('x.supplierId', '=', 'i.supplierId').onRef('x.companyId', '=', 'i.companyId')).leftJoin('departments as d', 'd.id', 'i.departmentId').leftJoin('branches as b', 'b.id', 'i.branchId')
        .select(['i.id', 'c.code as company', 'i.state', 'x.erpNumber as supplierNumber', (e) => e.fn.coalesce('s.name', 'i.supplierName').as('supplierName'), 'i.number', 'i.invoiceDate', 'i.dueDate', 'i.postingDate', 'i.orderNumber', 'i.currency', 'i.subtotal', 'i.freight', 'i.tax', 'i.total', 'd.name as department', 'b.name as branch', 'i.receivedAt', 'i.approvedAt', 'i.postedAt', 'i.erpNumber', 'i.fileId']).where('i.id', 'in', ids).orderBy('i.id').execute(),
      k.selectFrom('invoiceLines as l').leftJoin('accounts as a', 'a.id', 'l.accountId').leftJoin('costCenters as c', 'c.id', 'l.costCenterId').leftJoin('orderLines as o', 'o.id', 'l.orderLineId').select(['l.invoiceId', 'l.lineNo', 'l.itemNumber', 'l.description', 'l.quantity', 'l.unitPrice', 'l.amount', 'a.number as account', 'c.code as costCenter', 'o.lineNo as orderLine']).where('l.invoiceId', 'in', ids).orderBy('l.lineNo').execute(),
      k.selectFrom('approvalTasks as t').innerJoin('approvalSteps as x', 'x.id', 't.stepId').innerJoin('approvals as a', 'a.id', 'x.approvalId').innerJoin('users as u', 'u.id', 't.userId').select(['a.invoiceId', 'u.name', 't.decidedAt']).where('a.invoiceId', 'in', ids).where('a.state', '=', 'approved').where('t.state', '=', 'approved').orderBy('t.decidedAt').execute(),
    ]);
    return rows.map(({ supplierNumber, supplierName, invoiceDate, orderNumber, fileId, ...r }) => ({
      ...r, date: invoiceDate, order: orderNumber, supplier: { number: supplierNumber, name: supplierName }, hasPage: fileId !== null,
      lines: lines.filter((l) => l.invoiceId === r.id).map(({ invoiceId: _, lineNo, itemNumber, ...l }) => ({ line: lineNo, item: itemNumber, ...l })),
      approvedBy: approvals.filter((a) => a.invoiceId === r.id).map((a) => ({ name: a.name, at: a.decidedAt })),
    }));
  }
  async file(who: KeyActor, id: string) {
    const row = await this.work.read.selectFrom('invoices as i').innerJoin('files as f', 'f.id', 'i.fileId').select(['i.companyId', 'f.name', 'f.type', 'f.place', 'f.key', 'f.sha256']).where('i.id', '=', id).executeTakeFirst();
    if (!row || !who.may('api', row.companyId)) throw notFound('This file');
    return { name: row.name, type: row.type, body: await this.files.get(row) };
  }

  /** Only for companies that Apex AP does not post for by itself. */
  private async waiting(ctx: Ctx, who: KeyActor, id: string) {
    const v = await this.flow.lock(ctx.trx, id);
    if (!v || !who.may('api', v.companyId)) throw notFound('This invoice');
    const x = await ctx.trx.selectFrom('companies as c').leftJoin('connections as n', 'n.id', 'c.connectionId').select('n.kind').where('c.id', '=', v.companyId).executeTakeFirst();
    if (x?.kind === 'business_central') throw conflict('Apex AP posts the invoices of this company in Business Central by itself.');
    return v;
  }
  async posted(who: KeyActor, id: string, b: Of<typeof Posted>) {
    await this.work.run(who, async (ctx) => {
      const v = await this.waiting(ctx, who, id);
      if (v.state === 'posted' && v.erpNumber === b.erpNumber) return;
      if (v.state !== 'posting') throw conflict(v.state === 'posted' ? `This invoice was already posted as ${v.erpNumber}.` : 'This invoice is not approved.');
      await this.posting.finish(ctx, v, { id: null, number: b.erpNumber });
    });
    return this.one(who, id);
  }
  async refused(who: KeyActor, id: string, b: Of<typeof Refused>) {
    await this.work.run(who, async (ctx) => {
      const v = await this.waiting(ctx, who, id);
      if (v.state !== 'posting') throw conflict('This invoice is not waiting to be posted.');
      await this.flow.close(ctx.trx, id, ['export']);
      await this.flow.open(ctx, v, { kind: 'export', key: 'refused', field: null, facts: { code: 'refused', message: b.message } });
      ctx.audit({ action: 'invoice.post_failed', entity: 'invoice', entityId: id, companyId: v.companyId, label: v.number, data: { code: 'refused', message: b.message } });
    });
    return this.one(who, id);
  }
}

const Idempotent = () => ApiHeader({ name: 'Idempotency-Key', required: false, description: 'Up to 200 characters. The same key sent again gets the first answer, and nothing happens twice. Kept for 7 days.' });

/** For other systems, with a key. The website uses other addresses, which can change at any time. These do not. */
@ApiTags('Public API')
@ApiBearerAuth()
@Controller('v1')
export class PublicController {
  constructor(private readonly api: PublicApi) {}

  /** For tools that make a client out of a description. It holds nothing that is not in the manual. */
  @Get('openapi.json') @ApiExcludeEndpoint() @Access('anyone') description() {
    return this.api.description;
  }

  @Put('suppliers') @ApiOperation({ summary: 'Add or change suppliers', description: 'Found again by number. A supplier that other companies work with too, or that somebody added by hand, only gets your number and keeps its details. Bank accounts cannot be sent: in Apex AP a new account counts only after one person called the supplier and another one confirmed it.' }) @Access('key', { scope: 'master.write' }) suppliers(@Who() who: KeyActor, @Body({ schema: Suppliers }) b: Of<typeof Suppliers>) {
    return this.api.suppliers(who, b);
  }
  @Put('accounts') @ApiOperation({ summary: 'Add or change accounts' }) @Access('key', { scope: 'master.write' }) accounts(@Who() who: KeyActor, @Body({ schema: Accounts }) b: Of<typeof Accounts>) {
    return this.api.accounts(who, b);
  }
  @Put('cost-centers') @ApiOperation({ summary: 'Add or change cost centers' }) @Access('key', { scope: 'master.write' }) costCenters(@Who() who: KeyActor, @Body({ schema: CostCenters }) b: Of<typeof CostCenters>) {
    return this.api.costCenters(who, b);
  }
  @Put('orders') @ApiOperation({ summary: 'Add or change orders', description: 'Found again by number. Invoices that wait for an order are checked again at once.' }) @Access('key', { scope: 'master.write' }) orders(@Who() who: KeyActor, @Body({ schema: Orders }) b: Of<typeof Orders>) {
    return this.api.putOrders(who, b);
  }

  @Get('invoices') @ApiOperation({ summary: 'List invoices', description: 'Oldest first. With state=posting these are the approved invoices that wait to be posted in your ERP.' }) @Access('key', { scope: 'invoices.read' }) list(@Who() who: KeyActor, @Query({ schema: Since }) q: Of<typeof Since>) {
    return this.api.list(who, q);
  }
  @Post('invoices') @HttpCode(201) @Idempotent() @ApiOperation({ summary: 'Add an invoice as data', description: 'Checked and sent for approval like any other invoice.' }) @Access('key', { scope: 'invoices.add' }) add(@Who() who: KeyActor, @Headers('idempotency-key') key: string | undefined, @Body({ schema: NewInvoice }) b: Of<typeof NewInvoice>) {
    return this.api.add(who, key, b);
  }
  @Post('invoices/upload') @HttpCode(201) @Idempotent() @ApiConsumes('multipart/form-data') @ApiOperation({ summary: 'Add an invoice as a file', description: 'A form with "company" and "file", a PDF, PNG, JPG or TIFF. The page is read by Apex AP.' }) @Access('key', { scope: 'invoices.add' }) upload(@Who() who: KeyActor, @Headers('idempotency-key') key: string | undefined, @Request() req: Req) {
    return this.api.upload(who, key, req);
  }
  @Get('invoices/:id') @ApiOperation({ summary: 'Get one invoice' }) @Access('key', { scope: 'invoices.read' }) one(@Who() who: KeyActor, @Param('id', { schema: uuid }) id: string) {
    return this.api.one(who, id);
  }
  @Get('invoices/:id/file') @ApiOperation({ summary: 'Get the page of an invoice as it arrived' }) @Access('key', { scope: 'invoices.read' }) async file(@Who() who: KeyActor, @Param('id', { schema: uuid }) id: string, @Res({ passthrough: false }) reply: FastifyReply) {
    const f = await this.api.file(who, id);
    return reply.header('content-type', f.type).header('content-length', f.body.length).header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`).send(f.body);
  }
  @Post('invoices/:id/posted') @HttpCode(200) @ApiOperation({ summary: 'Say that an invoice was posted', description: 'Can be sent again with the same number.' }) @Access('key', { scope: 'invoices.post' }) posted(@Who() who: KeyActor, @Param('id', { schema: uuid }) id: string, @Body({ schema: Posted }) b: Of<typeof Posted>) {
    return this.api.posted(who, id, b);
  }
  @Post('invoices/:id/refused') @HttpCode(200) @ApiOperation({ summary: 'Say that your ERP refused an invoice', description: 'The message is shown to the AP lead, who puts it right and sends the invoice again.' }) @Access('key', { scope: 'invoices.post' }) refused(@Who() who: KeyActor, @Param('id', { schema: uuid }) id: string, @Body({ schema: Refused }) b: Of<typeof Refused>) {
    return this.api.refused(who, id, b);
  }
}
