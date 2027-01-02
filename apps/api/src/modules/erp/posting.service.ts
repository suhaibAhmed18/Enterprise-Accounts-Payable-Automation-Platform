import { Inject, Injectable } from '@nestjs/common';
import { BcError, type OutgoingInvoice } from '@apex/business-central';
import { cents, dec, showMoney } from '@apex/shared';
import { type Actor, SYSTEM } from '../../core/actor.js';
import { FileStore } from '../../core/files.js';
import { conflict, notFound } from '../../core/problem.js';
import { LOG, type Log } from '../../core/tokens.js';
import { type Ctx, Work } from '../../core/work.js';
import { Flow } from '../invoices/flow.js';
import { ErpService } from './erp.service.js';

/** Something has to be set up here before it can be sent. */
class NotReady extends Error {}

/** Sends approved invoices to the ERP of their company, each exactly once. */
@Injectable()
export class PostingService {
  constructor(
    private readonly work: Work,
    private readonly erp: ErpService,
    private readonly files: FileStore,
    private readonly flow: Flow,
    @Inject(LOG) private readonly log: Log,
  ) {}

  async run(invoiceId: string, lastTry: boolean): Promise<void> {
    const v = await this.begin(invoiceId);
    if (!v) return;
    try {
      const bc = await this.erp.client(v.connectionId);
      const done = await bc.post(v.erpCompanyId, await this.build(v));
      await this.posted(v, done);
    } catch (err) {
      await this.failed(v, err, lastTry);
      // The queue tries again later. A refusal would only be repeated.
      if (err instanceof BcError ? err.retry && !lastTry : !(err instanceof NotReady) && !lastTry) throw err;
    }
  }

  private begin(invoiceId: string) {
    return this.work.run(SYSTEM, async (ctx) => {
      const v = await this.flow.lock(ctx.trx, invoiceId);
      if (!v || v.state !== 'posting') return null;
      const c = await ctx.trx.selectFrom('companies as c').innerJoin('connections as x', 'x.id', 'c.connectionId').select(['x.id as connectionId', 'x.kind', 'c.erpCompanyId', 'c.taxAccountId', 'c.freightAccountId', 'c.erpExemptGroup']).where('c.id', '=', v.companyId).executeTakeFirst();
      // Without a connection it waits until another system fetches it, or until somebody connects the company.
      if (!c || c.kind !== 'business_central' || !c.erpCompanyId) return null;
      // A run that was cut off leaves this behind. Business Central itself knows how far it got, so starting again is safe.
      await ctx.trx.updateTable('postings').set({ state: 'failed', code: 'interrupted', message: 'This attempt was interrupted.', endedAt: new Date() }).where('invoiceId', '=', invoiceId).where('state', '=', 'sending').where('startedAt', '<', new Date(Date.now() - 10 * 60_000)).execute();
      const p = await ctx.trx.insertInto('postings').values({ invoiceId, state: 'sending' }).onConflict((o) => o.doNothing()).returning('id').executeTakeFirst();
      return p ? { ...v, ...c, erpCompanyId: c.erpCompanyId, postingId: p.id } : null;
    });
  }

  private async build(v: NonNullable<Awaited<ReturnType<PostingService['begin']>>>): Promise<OutgoingInvoice> {
    const k = this.work.read;
    const { name, blockedReason } = await k.selectFrom('suppliers').select(['name', 'blockedReason']).where('id', '=', v.supplierId!).executeTakeFirstOrThrow();
    if (blockedReason !== null) throw new NotReady(`${name} was blocked after this invoice was approved, so it was not sent. Unblock the supplier if it should be posted after all.`);
    const [supplier, lines, tax, freight, file] = await Promise.all([
      k.selectFrom('supplierCompanies').select('erpId').where('supplierId', '=', v.supplierId!).where('companyId', '=', v.companyId).executeTakeFirst(),
      k.selectFrom('invoiceLines as l').leftJoin('accounts as a', 'a.id', 'l.accountId').leftJoin('costCenters as c', 'c.id', 'l.costCenterId').select(['l.description', 'l.quantity', 'l.unitPrice', 'l.amount', 'a.erpId as account', 'a.name as accountName', 'c.erpId as center', 'c.erpDimensionId as dimension']).where('l.invoiceId', '=', v.id).orderBy('l.lineNo').execute(),
      v.taxAccountId ? k.selectFrom('accounts').select('erpId').where('id', '=', v.taxAccountId).executeTakeFirst() : undefined,
      v.freightAccountId ? k.selectFrom('accounts').select('erpId').where('id', '=', v.freightAccountId).executeTakeFirst() : undefined,
      v.fileId ? k.selectFrom('files').select(['name', 'type', 'place', 'key', 'sha256']).where('id', '=', v.fileId).executeTakeFirst() : undefined,
    ]);
    if (!supplier?.erpId) throw new NotReady('This supplier does not exist in Business Central yet, or not in this company. Add it there. It is found here within 15 minutes.');
    const missing = lines.find((l) => !l.account);
    if (missing) throw new NotReady(`The account ${missing.accountName ? `"${missing.accountName}"` : `of "${missing.description}"`} does not exist in Business Central. Choose another one for this line.`);
    const taxed = dec(v.tax ?? 0).gt(0);
    const out = lines.map((l) => ({ accountId: l.account!, description: l.description.slice(0, 100), quantity: l.quantity, unitPrice: l.unitPrice, amount: l.amount, taxed, ...(l.center && l.dimension ? { costCenter: { dimensionId: l.dimension, valueId: l.center } } : {}) }));
    if (dec(v.freight ?? 0).abs().gt(0)) {
      if (!freight?.erpId) throw new NotReady('This invoice has freight. Choose the account for freight in the settings of the company, under Connections.');
      out.push({ accountId: freight.erpId, description: 'Freight', quantity: '1', unitPrice: v.freight!, amount: v.freight!, taxed: false });
    }
    return {
      vendorId: supplier.erpId, vendorInvoiceNumber: v.number!, invoiceDate: v.invoiceDate!, postingDate: v.postingDate ?? v.invoiceDate!, dueDate: v.dueDate ?? undefined, currencyCode: v.currency, total: cents(v.total!), tax: cents(v.tax ?? 0),
      salesTax: { accountId: tax?.erpId ?? undefined, exemptGroup: v.erpExemptGroup ?? undefined }, lines: out,
      document: file ? { name: file.name, type: file.type, content: await this.files.get(file) } : undefined,
    };
  }

  private async posted(v: { id: string; postingId: string; companyId: string; number: string | null }, done: { id: string; number: string; alreadyThere: boolean }): Promise<void> {
    await this.work.run(SYSTEM, async (ctx) => {
      await this.flow.lock(ctx.trx, v.id);
      await ctx.trx.updateTable('postings').set({ state: 'posted', endedAt: new Date(), message: done.alreadyThere ? 'It was there already, from an earlier attempt.' : null }).where('id', '=', v.postingId).execute();
      await this.finish(ctx, v, done);
    });
  }
  async finish(ctx: Ctx, v: { id: string; companyId: string; number: string | null }, done: { id: string | null; number: string }): Promise<void> {
    await this.flow.close(ctx.trx, v.id, ['export']);
    await ctx.trx.updateTable('invoices').set({ state: 'posted', postedAt: new Date(), erpId: done.id, erpNumber: done.number }).where('id', '=', v.id).execute();
    ctx.audit({ action: 'invoice.posted', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number, data: { erpNumber: done.number } });
  }

  private async failed(v: { id: string; postingId: string; companyId: string; number: string | null; currency: string; postingDate: string | null; invoiceDate: string | null }, err: unknown, lastTry: boolean): Promise<void> {
    const known = err instanceof BcError || err instanceof NotReady;
    const code = err instanceof BcError ? err.code : err instanceof NotReady ? 'setup' : 'fault';
    const message = known ? (err as Error).message : 'Something went wrong on our side while sending. It is safe to send it again.';
    if (!known) this.log.error({ err, invoice: v.id }, 'posting failed');
    await this.work.run(SYSTEM, async (ctx) => {
      await ctx.trx.updateTable('postings').set({ state: 'failed', code, message, endedAt: new Date() }).where('id', '=', v.postingId).execute();
      const tries = await ctx.trx.selectFrom('postings').select((e) => e.fn.countAll<number>().as('n')).where('invoiceId', '=', v.id).where('startedAt', '>', new Date(Date.now() - 3_600_000)).executeTakeFirstOrThrow();
      const again = (err instanceof BcError && err.retry) || !known;
      // A server that is away for a moment is nobody's problem. After three tries somebody should know.
      if (again && !lastTry && tries.n < 3) return;
      const d = err instanceof BcError ? err.details : undefined;
      const facts = {
        code, message,
        ...(code === 'closed_period' ? { next: 'Choose a posting date in an open month and send it again.', compare: { left: 'Business Central', right: 'This invoice', rows: [['Posting date', 'This month is closed', v.postingDate ?? v.invoiceDate]] } } : {}),
        ...(code === 'total_differs' && d?.ours && d.theirs ? { compare: { left: 'Business Central', right: 'Approved', rows: [['Total', showMoney(d.theirs, v.currency), showMoney(d.ours, v.currency)]] } } : {}),
        ...(code === 'setup' ? { next: 'Set this up, then send the invoice again.' } : {}),
        ...(again ? { next: 'It is tried again by itself. Look whether Business Central is available.' } : {}),
      };
      await this.flow.close(ctx.trx, v.id, ['export']);
      await this.flow.open(ctx, v, { kind: 'export', key: `${code} ${v.postingId}`, field: null, facts });
      ctx.audit({ action: 'invoice.post_failed', entity: 'invoice', entityId: v.id, companyId: v.companyId, label: v.number, data: { code, message } });
    });
  }

  /** Somebody solved the problem and presses the button. */
  async again(who: Actor, invoiceId: string, postingDate: string | null): Promise<void> {
    await this.work.run(who, async (ctx) => {
      const v = await this.flow.lock(ctx.trx, invoiceId);
      if (!v) throw notFound('This invoice');
      who.see('invoices.view', v.companyId, 'This invoice');
      who.must('invoices.post', v.companyId, 'Only the AP lead or a finance controller can send invoices.');
      if (v.state !== 'posting') throw conflict('This invoice is not waiting to be sent.');
      if (postingDate) await ctx.trx.updateTable('invoices').set({ postingDate }).where('id', '=', invoiceId).execute();
      await this.flow.close(ctx.trx, invoiceId, ['export'], who.id);
      ctx.audit({ action: 'invoice.sent_again', entity: 'invoice', entityId: invoiceId, companyId: v.companyId, label: v.number, data: postingDate ? { postingDate } : {} });
      ctx.job('post', { invoiceId });
    });
  }
}
