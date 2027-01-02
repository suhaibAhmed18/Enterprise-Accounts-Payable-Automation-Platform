import { Inject, Injectable } from '@nestjs/common';
import { cents, dec, findByName, type InvoiceField, isRouting, nameKey, numberKey, sum } from '@apex/shared';
import { SYSTEM } from '../../core/actor.js';
import { Vault } from '../../core/crypto.js';
import { Database } from '../../core/db.js';
import { FileStore, type FileType, oneLine } from '../../core/files.js';
import { LOG, type Log } from '../../core/tokens.js';
import { Work } from '../../core/work.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { Flow } from './flow.js';

interface Found { value: string; confidence: number; box?: unknown }
interface ReadLine { description: string; itemNumber?: string; quantity: string | null; unitPrice: string | null; amount: string | null; confidence: number }
export interface Reading { engine: string; pages: number; fields: Partial<Record<string, Found>>; lines: ReadLine[]; words: unknown[]; problems: string[] }
/** What reads a page. Ours runs on this server, others can take its place. */
export interface Reader {
  read(bytes: Uint8Array, type: FileType, options: { hints?: unknown; ourNames: string[] }): Promise<Reading>;
  learn(reading: Reading, corrected: Record<string, string>, before?: unknown): unknown | Promise<unknown>;
}
export const READER = Symbol('reader');

const UNREADABLE = 'This page could not be read by the computer. Please type in what it says.';
/** From here on a field counts as read. Below, a person compares it with the page. */
const SURE = 0.8;
/** How a number is built: "S1361497.001" and "S98.2" are the same, "51361497.001" is not. */
const patternOf = (number: string) => number.replace(/[a-z]+/gi, 'A').replace(/\d+/g, '9');
const NEEDED: [field: InvoiceField, name: string][] = [['supplier', 'supplierName'], ['number', 'number'], ['date', 'date'], ['total', 'total'], ['tax', 'tax'], ['subtotal', 'subtotal'], ['freight', 'freight'], ['dueDate', 'dueDate'], ['orderNumber', 'orderNumber'], ['currency', 'currency']];

@Injectable()
export class ReadingService {
  constructor(
    private readonly work: Work,
    private readonly db: Database,
    private readonly files: FileStore,
    private readonly flow: Flow,
    private readonly suppliers: SuppliersService,
    private readonly vault: Vault,
    @Inject(READER) private readonly reader: Reader,
    @Inject(LOG) private readonly log: Log,
  ) {}

  /** Reads outside of a transaction, because it takes seconds, and writes everything down in one. */
  async run(invoiceId: string, lastTry: boolean): Promise<void> {
    const v = await this.db.k.selectFrom('invoices as i').innerJoin('files as f', 'f.id', 'i.fileId').select(['i.id', 'i.state', 'f.place', 'f.key', 'f.sha256', 'f.type']).where('i.id', '=', invoiceId).executeTakeFirst();
    if (!v || v.state !== 'reading') return;
    const bytes = await this.files.get(v);
    const companies = await this.db.k.selectFrom('companies').select(['id', 'name', 'legalName']).execute();
    const ourNames = companies.flatMap((c) => [c.name, c.legalName ?? []].flat());
    let reading: Reading | null = null;
    let trouble: string | null = null;
    try {
      reading = await this.reader.read(bytes, v.type as FileType, { ourNames });
      // Once we know who sent it, what was learned from earlier corrections helps to read it better.
      const layout = await this.layoutOf(reading);
      if (layout) reading = await this.reader.read(bytes, v.type as FileType, { ourNames, hints: layout });
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (!code && !lastTry) throw err;
      // A person can still type in what the page says.
      trouble = code ? (err as Error).message : UNREADABLE;
      this.log.warn({ invoice: invoiceId, code, err: (err as Error).message }, 'could not read an invoice');
    }
    const clean = reading && (JSON.parse(JSON.stringify(reading), (_, v: unknown) => (typeof v === 'string' ? oneLine(v) : v)) as Reading);
    await this.save(invoiceId, clean, trouble, companies).catch(async (err: { code?: string; message: string }) => {
      // A page can say anything, such as an amount with twenty digits that the database refuses. Without this nobody would hear of the invoice.
      if (!clean || !(lastTry || err.code?.startsWith('22'))) throw err;
      this.log.warn({ invoice: invoiceId, code: err.code, err: err.message }, 'could not keep what was read');
      await this.save(invoiceId, null, UNREADABLE, companies);
    });
  }

  private async supplierOf(r: Reading): Promise<string | null> {
    const k = this.db.k;
    const tax = r.fields.supplierTaxId;
    if (tax && tax.confidence >= SURE) {
      const s = await k.selectFrom('suppliers').select('id').where('taxIdMac', '=', this.suppliers.taxMac(tax.value)).executeTakeFirst();
      if (s) return s.id;
    }
    const name = r.fields.supplierName;
    if (!name) return null;
    const exact = await k.selectFrom('suppliers').select(['id', 'name']).where('nameKey', '=', nameKey(name.value)).limit(2).execute();
    return exact.length === 1 ? exact[0]!.id : (findByName(name.value, exact).exact?.id ?? null);
  }
  private async layoutOf(r: Reading): Promise<unknown> {
    const id = await this.supplierOf(r);
    return id ? (await this.db.k.selectFrom('suppliers').select('layout').where('id', '=', id).executeTakeFirst())?.layout : null;
  }

  private async save(invoiceId: string, r: Reading | null, trouble: string | null, companies: { id: string; name: string; legalName: string | null }[]): Promise<void> {
    const supplierId = r ? await this.supplierOf(r) : null;
    await this.work.run(SYSTEM, async (ctx) => {
      const v = await this.flow.lock(ctx.trx, invoiceId);
      if (!v || v.state !== 'reading') return;
      const get = (name: string) => r?.fields[name]?.value ?? null;
      const unsure: string[] = [];
      for (const [field, name] of NEEDED) { const f = r?.fields[name]; if (f && f.confidence < SURE && !(field === 'supplier' && supplierId)) unsure.push(field); }

      // ------------------------------------------ lines: missing numbers are worked out where only one answer is possible
      const lines = (r?.lines ?? []).map((l) => {
        const q = l.quantity ?? (l.unitPrice && l.amount && !dec(l.unitPrice).isZero() ? dec(l.amount).div(l.unitPrice).toDecimalPlaces(5).toString() : '1');
        const p = l.unitPrice ?? (l.amount && !dec(q).isZero() ? dec(l.amount).div(q).toDecimalPlaces(5).toString() : '0');
        return { description: l.description.slice(0, 500) || 'No description', itemNumber: l.itemNumber?.slice(0, 60) ?? null, quantity: q, unitPrice: p, amount: l.amount ?? cents(dec(q).times(p)), confidence: l.confidence };
      });
      // An invoice without a table, such as a bill for rent, still has one line.
      const total = get('total');
      if (!lines.length && total) lines.push({ description: 'As on the invoice', itemNumber: null, quantity: '1', unitPrice: get('subtotal') ?? cents(dec(total).minus(sum([get('tax'), get('freight')]))), amount: get('subtotal') ?? cents(dec(total).minus(sum([get('tax'), get('freight')]))), confidence: 1 });
      const goal = get('subtotal') ?? (total ? cents(dec(total).minus(sum([get('tax'), get('freight')]))) : null);
      const fitsGoal = goal !== null && sum(lines.map((l) => l.amount)).minus(goal).abs().lte(dec('0.01').times(Math.max(1, lines.length)));
      if (lines.some((l) => l.confidence < SURE) && !fitsGoal) unsure.push('lines');

      // ------------------------------------------ which of our companies is meant
      const billTo = r?.fields.billTo;
      const ours = billTo && billTo.confidence >= SURE ? (findByName(billTo.value, companies.map((c) => ({ id: c.id, name: c.name })), 0.9).exact ?? findByName(billTo.value, companies.filter((c) => c.legalName).map((c) => ({ id: c.id, name: c.legalName! })), 0.9).exact) : null;
      const companyId = v.companyGiven ? v.companyId : (ours?.id ?? v.companyId);
      // Somebody chose a company and the page names another one, or nobody chose and the page does not say.
      if (companies.length > 1 && v.source === 'upload' && (v.companyGiven ? ours && ours.id !== v.companyId : !ours)) unsure.unshift('company');

      const routing = get('routingNumber');
      const account = get('accountNumber')?.replace(/[\s-]/g, '') ?? null;
      const bank = routing && account && isRouting(routing) && /^[A-Z0-9]{4,17}$/i.test(account) ? { routing, account } : null;
      // Bank details that make no sense are not the same as none. Somebody has to look at them, because the check for a changed account cannot.
      if (routing && account && (!bank || r!.fields.routingNumber!.confidence < SURE || r!.fields.accountNumber!.confidence < SURE)) unsure.push('bank');

      const number = get('number')?.slice(0, 60) ?? null;
      // A scan can turn an S into a 5, and then it looks perfectly clear. But suppliers number their invoices in the same way each time.
      if (r?.engine === 'ocr' && number && supplierId && !unsure.includes('number')) {
        const earlier = await ctx.trx.selectFrom('invoices').select('number').where('supplierId', '=', supplierId).where('id', '<>', invoiceId).where('state', 'in', ['approval', 'posting', 'posted']).where('number', 'is not', null).orderBy('receivedAt', 'desc').limit(8).execute();
        if (earlier.length >= 3 && !earlier.some((e) => patternOf(e.number!) === patternOf(number))) unsure.push('number');
      }
      const { words: _, ...kept } = r ?? { words: [] };
      await ctx.trx.updateTable('invoices').set({
        state: 'checks', companyId, supplierId, supplierName: get('supplierName')?.slice(0, 200) ?? null, number, numberKey: number ? numberKey(number) : null,
        invoiceDate: get('date'), dueDate: get('dueDate'), orderNumber: get('orderNumber')?.slice(0, 50) ?? null, currency: get('currency') ?? 'USD',
        subtotal: get('subtotal'), freight: get('freight'), tax: get('tax'), taxRate: get('taxRate'), total,
        ...(bank ? { bankRouting: this.vault.seal(bank.routing, `invoice-bank ${invoiceId}`), bankAccount: this.vault.seal(bank.account, `invoice-bank ${invoiceId}`), bankMac: this.suppliers.bankMac(bank), bankLast4: bank.account.slice(-4) } : {}),
        reading: r ? JSON.stringify(hideBank(kept as Reading)) : null, readingProblem: trouble, unsure, readAt: new Date(),
      }).where('id', '=', invoiceId).execute();
      if (lines.length) await ctx.trx.insertInto('invoiceLines').values(lines.map(({ confidence: __, ...l }, i) => ({ ...l, invoiceId, lineNo: i + 1 }))).execute();
      ctx.audit({ action: 'invoice.read', entity: 'invoice', entityId: invoiceId, companyId, label: number, data: { how: r?.engine ?? 'not', unsure } });
      await this.flow.advance(ctx, invoiceId);
    });
  }

  /** After a person compared everything: remembers where the fields stand on the invoices of this supplier. */
  async learn(invoiceId: string): Promise<void> {
    const v = await this.db.k.selectFrom('invoices as i').innerJoin('suppliers as s', 's.id', 'i.supplierId').innerJoin('files as f', 'f.id', 'i.fileId').select(['i.number', 'i.invoiceDate', 'i.dueDate', 'i.orderNumber', 'i.subtotal', 'i.freight', 'i.tax', 'i.total', 's.id as supplierId', 's.layout', 'f.place', 'f.key', 'f.sha256', 'f.type']).where('i.id', '=', invoiceId).executeTakeFirst();
    if (!v) return;
    const reading = await this.reader.read(await this.files.get(v), v.type as FileType, { ourNames: [] }).catch(() => null);
    if (!reading) return;
    const right = { number: v.number, date: v.invoiceDate, dueDate: v.dueDate, orderNumber: v.orderNumber, subtotal: v.subtotal, freight: v.freight, tax: v.tax, total: v.total };
    const corrected = Object.fromEntries(Object.entries(right).filter(([k, x]) => x !== null && (reading.fields[k]?.value !== x || (reading.fields[k]?.confidence ?? 0) < SURE))) as Record<string, string>;
    if (!Object.keys(corrected).length) return;
    const layout = await this.reader.learn(reading, corrected, v.layout ?? undefined);
    await this.db.k.updateTable('suppliers').set({ layout: JSON.stringify(layout) }).where('id', '=', v.supplierId).execute();
  }
}

/** The full account number lives only in its sealed column, never in the plain result of the reader. */
const hideBank = (r: Reading): Reading => {
  const fields = { ...r.fields };
  for (const k of ['accountNumber', 'routingNumber', 'supplierTaxId']) if (fields[k]) fields[k] = { ...fields[k], value: `ends ${fields[k].value.slice(-4)}` };
  return { ...r, fields };
};
