import { Injectable } from '@nestjs/common';
import { BcError, type BcOrder, type BcVendor, BusinessCentral } from '@apex/business-central';
import { dec, id as uuid, nameKey, text } from '@apex/shared';
import { sql } from 'kysely';
import { z } from 'zod';
import { type Actor, SYSTEM } from '../../core/actor.js';
import { Vault } from '../../core/crypto.js';
import type { Trx } from '../../core/db.js';
import { conflict, invalid, notFound, Problem, wrong } from '../../core/problem.js';
import { Reach } from '../../core/reach.js';
import { type Ctx, Work } from '../../core/work.js';
import { OrdersService } from '../orders/orders.controller.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';

export const ConnectionBody = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('business_central'),
    name: text('a name', 80),
    tenantId: z.string().trim().min(3, 'Enter the directory (tenant) ID.').max(100).regex(/^[\w.-]+$/, 'Enter the directory (tenant) ID from Microsoft Entra.'),
    environment: text('the environment, such as Production', 60),
    clientId: z.uuid('Enter the application (client) ID from Microsoft Entra.'),
    /** Left out when it stays as it is. It is never sent back. */
    clientSecret: z.string().trim().min(8).max(500).optional(),
    apiUrl: z.string().trim().max(300).nullish().transform((v) => v || null),
    loginUrl: z.string().trim().max(300).nullish().transform((v) => v || null),
  }),
  z.object({ kind: z.literal('api'), name: text('a name', 80) }),
]);
export const ErpCompanyBody = z.object({
  connectionId: uuid.nullable(),
  erpCompanyId: z.string().trim().max(100).nullable(),
  costDimension: z.string().trim().max(50).nullish().transform((v) => v || null),
  taxAccountId: uuid.nullish().transform((v) => v ?? null),
  freightAccountId: uuid.nullish().transform((v) => v ?? null),
  exemptGroup: z.string().trim().max(50).nullish().transform((v) => v || null),
});
type Vendor = Pick<BcVendor, 'id' | 'number' | 'name' | 'email' | 'phone' | 'addressLine1' | 'addressLine2' | 'city' | 'state' | 'postalCode' | 'taxId' | 'blocked'>;
type Order = Pick<BcOrder, 'id' | 'number' | 'orderDate' | 'vendorId' | 'currencyCode'> & { state?: 'open' | 'closed' | 'canceled'; lines: Pick<BcOrder['lines'][number], 'type' | 'sequence' | 'number' | 'description' | 'quantity' | 'unitPrice' | 'accountId' | 'invoiced'>[] };
type Settings = { tenantId: string; environment: string; clientId: string; apiUrl: string | null; loginUrl: string | null };
const FROM_ERP = 'Blocked in the ERP';
const said = (err: unknown) => (err instanceof BcError ? err.message : 'Business Central could not be reached.');

@Injectable()
export class ErpService {
  constructor(
    private readonly work: Work,
    private readonly vault: Vault,
    private readonly reach: Reach,
    private readonly suppliers: SuppliersService,
    private readonly orders: OrdersService,
  ) {}

  // ------------------------------------------------ connections
  async list(who: Actor) {
    const mine = who.companies('erp.view');
    const k = this.work.read;
    const [connections, companies] = await Promise.all([
      k.selectFrom('connections').select(['id', 'name', 'kind', 'settings', 'state', 'problem', 'checkedAt']).orderBy('name').execute(),
      k.selectFrom('companies as c').leftJoin('accounts as t', 't.id', 'c.taxAccountId').leftJoin('accounts as f', 'f.id', 'c.freightAccountId')
        .select(['c.id', 'c.name', 'c.connectionId', 'c.erpCompanyId', 'c.costDimension', 'c.taxAccountId', 't.name as taxAccountName', 'c.freightAccountId', 'f.name as freightAccountName', 'c.erpExemptGroup as exemptGroup', 'c.erpSyncedAt as syncedAt', 'c.erpProblem as problem']).where('c.active', '=', true).orderBy('c.name').execute(),
    ]);
    return { connections, companies: mine === 'all' ? companies : companies.filter((c) => mine.includes(c.id)) };
  }

  async save(who: Actor, id: string | null, body: z.output<typeof ConnectionBody>) {
    who.must('erp.edit', null, 'Only an administrator of all companies can change connections.');
    const { kind, name, ...rest } = body;
    const { clientSecret, ...settings } = rest as Settings & { clientSecret?: string };
    if (kind === 'business_central') {
      if (settings.apiUrl) await this.reach.url(settings.apiUrl, 'apiUrl');
      if (settings.loginUrl) await this.reach.url(settings.loginUrl, 'loginUrl');
    }
    return this.work.run(who, async (ctx) => {
      const before = id ? await ctx.trx.selectFrom('connections').selectAll().where('id', '=', id).forUpdate().executeTakeFirst() : undefined;
      if (id && (!before || before.kind !== kind)) throw notFound('This connection');
      const old = before?.settings as unknown as Settings | undefined;
      // Whoever points the connection at another server must know the secret, or that server would simply be told it.
      if (kind === 'business_central' && !clientSecret && (!before?.secret || (old && (old.apiUrl !== settings.apiUrl || old.loginUrl !== settings.loginUrl || old.tenantId !== settings.tenantId)))) throw wrong('clientSecret', 'Enter the client secret.');
      const values = { name, kind, settings: JSON.stringify(settings), state: 'new' as const, problem: null };
      const row = id ? await ctx.trx.updateTable('connections').set(values).where('id', '=', id).returning('id').executeTakeFirstOrThrow() : await ctx.trx.insertInto('connections').values(values).returning('id').executeTakeFirstOrThrow();
      if (clientSecret) await ctx.trx.updateTable('connections').set({ secret: this.vault.seal(clientSecret, `connection ${row.id}`) }).where('id', '=', row.id).execute();
      ctx.audit({ action: id ? 'connection.changed' : 'connection.added', entity: 'connection', entityId: row.id, label: name, data: { kind, ...settings, newSecret: Boolean(clientSecret) } });
      return { id: row.id };
    }).catch((err) => {
      if ((err as { code?: string }).code === '23505') throw conflict('There is already a connection with this name.');
      throw err;
    });
  }

  /** Looks at the address each time. A name can lead somewhere else than on the day it was entered. */
  private readonly fetch: typeof fetch = async (url, options) => {
    await this.reach.url(String(url), 'apiUrl');
    return fetch(url, options);
  };
  async client(connectionId: string, k: Work['read'] | Trx = this.work.read): Promise<BusinessCentral> {
    const c = await k.selectFrom('connections').selectAll().where('id', '=', connectionId).executeTakeFirst();
    if (!c || c.kind !== 'business_central' || !c.secret) throw notFound('This connection');
    const s = c.settings as unknown as Settings;
    return new BusinessCentral({ tenantId: s.tenantId, environment: s.environment, clientId: s.clientId, clientSecret: this.vault.open(c.secret, `connection ${c.id}`), apiUrl: s.apiUrl ?? undefined, loginUrl: s.loginUrl ?? undefined, fetch: this.fetch });
  }

  /** Signs in and lists the companies over there. */
  async test(who: Actor, connectionId: string) {
    who.must('erp.edit', null);
    const bc = await this.client(connectionId);
    try {
      const companies = await bc.companies();
      await this.work.read.updateTable('connections').set({ state: 'working', problem: null, checkedAt: new Date() }).where('id', '=', connectionId).execute();
      return { companies: companies.map((c) => ({ id: c.id, name: c.displayName || c.name })) };
    } catch (err) {
      await this.work.read.updateTable('connections').set({ state: 'broken', problem: said(err), checkedAt: new Date() }).where('id', '=', connectionId).execute();
      throw new Problem(502, 'erp', said(err));
    }
  }
  async dimensions(who: Actor, companyId: string) {
    who.see('erp.view', companyId, 'This company');
    const c = await this.work.read.selectFrom('companies').select(['connectionId', 'erpCompanyId']).where('id', '=', companyId).executeTakeFirst();
    if (!c?.connectionId || !c.erpCompanyId) return [];
    return (await this.client(c.connectionId)).dimensions(c.erpCompanyId).catch((err) => { throw new Problem(502, 'erp', said(err)); });
  }

  async link(who: Actor, companyId: string, body: z.output<typeof ErpCompanyBody>) {
    who.see('erp.edit', companyId, 'This company');
    await this.work.run(who, async (ctx) => {
      const before = await ctx.trx.selectFrom('companies').select(['name', 'connectionId', 'erpCompanyId']).where('id', '=', companyId).forUpdate().executeTakeFirst();
      if (!before) throw notFound('This company');
      const moved = before.connectionId !== body.connectionId || before.erpCompanyId !== body.erpCompanyId;
      const underWay = moved && (await ctx.trx.selectFrom('invoices').select('id').where('companyId', '=', companyId).where('state', '=', 'posting').where('approvedAt', 'is not', null).executeTakeFirst());
      if (underWay && before.connectionId) throw conflict('Some approved invoices are still on their way to the ERP. Wait until they are posted.');
      const { exemptGroup, ...rest } = body;
      await ctx.trx.updateTable('companies').set({ ...rest, erpExemptGroup: exemptGroup, ...(moved ? { erpSyncedAt: null, erpProblem: null } : {}) }).where('id', '=', companyId).execute();
      ctx.audit({ action: 'company.erp_linked', entity: 'company', entityId: companyId, companyId, label: before.name, data: body });
      if (body.connectionId && body.erpCompanyId) ctx.job('sync', { companyId });
      await this.resume(ctx, companyId, true);
    }).catch((err) => {
      if ((err as { code?: string }).code === '23505') throw conflict('Another company is already connected to this one in the ERP.');
      if ((err as { code?: string }).code === '23503') throw invalid('This connection or account does not exist any more.');
      throw err;
    });
  }
  /** Invoices that were approved before the company was connected, or that waited for a setting, go on their way. */
  private async resume(ctx: Ctx, companyId: string, settingsChanged: boolean): Promise<void> {
    const ready = await ctx.trx.selectFrom('companies as c').innerJoin('connections as x', 'x.id', 'c.connectionId').select('c.id').where('c.id', '=', companyId).where('x.kind', '=', 'business_central').where('c.erpCompanyId', 'is not', null).where('c.erpSyncedAt', 'is not', null).executeTakeFirst();
    if (!ready) return;
    if (settingsChanged) await sql`update app.problems p set state = 'gone', ended_at = now() from app.invoices i where i.id = p.invoice_id and i.company_id = ${companyId} and i.state = 'posting' and p.kind = 'export' and p.state = 'open' and p.facts->>'code' = 'setup'`.execute(ctx.trx);
    const waiting = await sql<{ id: string }>`select i.id from app.invoices i where i.company_id = ${companyId} and i.state = 'posting' and not exists (select 1 from app.problems p where p.invoice_id = i.id and p.kind = 'export' and p.state = 'open')
      and not exists (select 1 from app.postings p where p.invoice_id = i.id and p.started_at > now() - interval '10 minutes') order by i.id limit 1000`.execute(ctx.trx);
    for (const { id } of waiting.rows) ctx.job('post', { invoiceId: id }, { key: id });
  }
  async syncNow(who: Actor, companyId: string) {
    who.see('erp.view', companyId, 'This company');
    await this.work.run(who, async (ctx) => ctx.job('sync', { companyId }, { key: companyId }));
  }

  // ------------------------------------------------ fetching
  async syncAll(): Promise<void> {
    const rows = await this.work.read.selectFrom('companies as c').innerJoin('connections as x', 'x.id', 'c.connectionId').select('c.id').where('x.kind', '=', 'business_central').where('c.erpCompanyId', 'is not', null).where('c.active', '=', true).execute();
    for (const { id } of rows) await this.work.run(SYSTEM, async (ctx) => ctx.job('sync', { companyId: id }, { key: id }));
  }

  /** Suppliers, accounts, cost centers and orders that changed since the last time. */
  async sync(companyId: string): Promise<void> {
    const c = await this.work.read.selectFrom('companies').select(['connectionId', 'erpCompanyId', 'costDimension', 'erpSyncedAt']).where('id', '=', companyId).executeTakeFirst();
    if (!c?.connectionId || !c.erpCompanyId) return;
    const started = new Date();
    // Ten minutes of overlap, because the clocks of two servers are never the same.
    const since = c.erpSyncedAt ? new Date(c.erpSyncedAt.getTime() - 600_000) : undefined;
    try {
      const bc = await this.client(c.connectionId);
      const erp = c.erpCompanyId;
      await this.batch(bc.accounts(erp, since), async (trx, a) => {
        const values = { name: a.name, active: a.postable && !a.blocked, erpId: a.id };
        await trx.insertInto('accounts').values({ companyId, number: a.number, ...values }).onConflict((o) => o.columns(['companyId', 'number']).doUpdateSet(values)).execute();
      });
      if (c.costDimension)
        await this.batch(bc.costCenters(erp, c.costDimension), async (trx, v) => {
          const values = { name: v.name || v.code, active: true, erpId: v.id, erpDimensionId: v.dimensionId };
          await trx.insertInto('costCenters').values({ companyId, code: v.code, ...values }).onConflict((o) => o.columns(['companyId', 'code']).doUpdateSet(values)).execute();
        });
      await this.batch(bc.vendors(erp, since), (trx, v) => this.vendor(trx, companyId, v));
      const changed: string[] = [];
      await this.batch(bc.orders(erp, since), async (trx, o) => { const id = await this.order(trx, companyId, o); if (id) changed.push(id); });
      for (const id of changed) await this.work.run(SYSTEM, (ctx: Ctx) => this.orders.recheck(ctx, id));
      await this.work.read.updateTable('companies').set({ erpSyncedAt: started, erpProblem: null }).where('id', '=', companyId).execute();
      await this.work.read.updateTable('connections').set({ state: 'working', problem: null, checkedAt: started }).where('id', '=', c.connectionId).execute();
      await this.work.run(SYSTEM, (ctx) => this.resume(ctx, companyId, false));
    } catch (err) {
      await this.work.read.updateTable('companies').set({ erpProblem: said(err) }).where('id', '=', companyId).execute();
      if (err instanceof BcError && (err.code === 'sign_in' || err.code === 'no_access')) await this.work.read.updateTable('connections').set({ state: 'broken', problem: err.message, checkedAt: new Date() }).where('id', '=', c.connectionId).execute();
      throw err;
    }
  }
  private async batch<T>(rows: AsyncIterable<T>, save: (trx: Trx, row: T) => Promise<unknown>): Promise<void> {
    let some: T[] = [];
    const flush = async () => { const now = some; some = []; if (now.length) await this.work.run(SYSTEM, async (ctx) => { for (const r of now) await save(ctx.trx, r); }); };
    for await (const row of rows) { some.push(row); if (some.length >= 100) await flush(); }
    await flush();
  }

  /** Also used when another system sends its suppliers. Then `who` is its key, which may only change what belongs to its own companies. */
  async vendor(trx: Trx, companyId: string, v: Vendor, who: Actor = SYSTEM): Promise<void> {
    const link = await trx.selectFrom('supplierCompanies').select('supplierId').where('companyId', '=', companyId).where('erpId', '=', v.id).executeTakeFirst();
    const taxId = /^\d{2}-?\d{7}$/.test(v.taxId.trim()) ? v.taxId.replace(/\D/g, '').replace(/^(\d{2})/, '$1-') : null;
    const key = nameKey(v.name);
    let id = link?.supplierId;
    // The same supplier may already be here from another company. Only a tax ID or exactly the same name is good enough.
    if (!id && taxId) id = (await trx.selectFrom('suppliers').select('id').where('taxIdMac', '=', this.suppliers.taxMac(taxId)).executeTakeFirst())?.id;
    if (!id && key) {
      const same = await trx.selectFrom('suppliers as s').select('s.id').where('s.nameKey', '=', key).where((e) => e.not(e.exists(e.selectFrom('supplierCompanies as c').select('c.erpId').whereRef('c.supplierId', '=', 's.id').where('c.companyId', '=', companyId).where('c.erpId', 'is not', null)))).limit(2).execute();
      if (same.length === 1) id = same[0]!.id;
    }
    const clean = (t: string) => t.trim() || null;
    const values = { name: v.name.trim() || v.number, nameKey: key, email: clean(v.email)?.toLowerCase() ?? null, phone: clean(v.phone), street: clean([v.addressLine1, v.addressLine2].filter(Boolean).join(', ')), city: clean(v.city), state: /^[A-Za-z]{2}$/.test(v.state) ? v.state.toUpperCase() : null, zip: /^\d{5}(-\d{4})?$/.test(v.postalCode) ? v.postalCode : null };
    if (id && !(await this.belongsTo(trx, id, who))) {
      await trx.insertInto('supplierCompanies').values({ supplierId: id, companyId, erpId: v.id, erpNumber: v.number }).onConflict((o) => o.columns(['supplierId', 'companyId']).doUpdateSet({ erpId: v.id, erpNumber: v.number })).execute();
      return;
    }
    if (id) {
      const before = await trx.selectFrom('suppliers').select('blockedReason').where('id', '=', id).executeTakeFirstOrThrow();
      // A block that somebody set here stays. One that came from over there leaves with it.
      const blockedReason = v.blocked === 'all' ? (before.blockedReason ?? FROM_ERP) : before.blockedReason === FROM_ERP ? null : before.blockedReason;
      await trx.updateTable('suppliers').set({ ...values, blockedReason, version: sql`version + 1` }).where('id', '=', id).execute();
    } else id = (await trx.insertInto('suppliers').values({ ...values, blockedReason: v.blocked === 'all' ? FROM_ERP : null }).returning('id').executeTakeFirstOrThrow()).id;
    if (taxId) await trx.updateTable('suppliers').set({ taxId: this.vault.seal(taxId, `supplier-tax ${id}`), taxIdMac: this.suppliers.taxMac(taxId), taxIdLast4: taxId.slice(-4) }).where('id', '=', id).execute();
    await trx.insertInto('supplierCompanies').values({ supplierId: id, companyId, erpId: v.id, erpNumber: v.number }).onConflict((o) => o.columns(['supplierId', 'companyId']).doUpdateSet({ erpId: v.id, erpNumber: v.number })).execute();
  }

  /**
   * Whether only companies of this key work with a supplier. The phone number of a supplier is the one that people call about a new
   * bank account, so the key of one company changes no record that others trust or that somebody entered by hand.
   */
  private async belongsTo(trx: Trx, supplierId: string, who: Actor): Promise<boolean> {
    const mine = who.companies('suppliers.edit');
    if (mine === 'all') return true;
    const { rows } = await sql<{ others: boolean }>`select exists (select 1 from app.supplier_companies where supplier_id = ${supplierId} and company_id <> all(${mine}::uuid[]))
      or exists (select 1 from app.invoices where supplier_id = ${supplierId} and company_id <> all(${mine}::uuid[]))
      or exists (select 1 from app.audit_log where entity = 'supplier' and entity_id = ${supplierId} and action = 'supplier.added') as others`.execute(trx);
    return !rows[0]!.others;
  }

  async order(trx: Trx, companyId: string, o: Order): Promise<string | null> {
    const supplier = await trx.selectFrom('supplierCompanies').select('supplierId').where('companyId', '=', companyId).where('erpId', '=', o.vendorId).executeTakeFirst();
    const lines = o.lines.filter((l) => l.type !== 'Comment' && !dec(l.quantity).isZero());
    if (!supplier || !lines.length) return null;
    const there = await trx.selectFrom('orders').select('id').where('companyId', '=', companyId).where((e) => e.or([e('erpId', '=', o.id), e(e.fn<string>('upper', ['number']), '=', o.number.toUpperCase())])).executeTakeFirst();
    const accounts = new Map((await trx.selectFrom('accounts').select(['id', 'erpId']).where('companyId', '=', companyId).where('erpId', 'in', [...new Set(lines.flatMap((l) => l.accountId ?? [])), '-']).execute()).map((a) => [a.erpId, a.id]));
    return (await this.orders.write(trx, there?.id ?? null, {
      companyId, supplierId: supplier.supplierId, number: o.number, orderDate: o.orderDate, currency: o.currencyCode || 'USD', state: o.state ?? 'open', buyerId: null, erpId: o.id,
      lines: lines.map((l) => ({ lineNo: l.sequence, itemNumber: l.number || null, description: l.description || 'No description', quantity: l.quantity, unitPrice: l.unitPrice, accountId: l.accountId ? (accounts.get(l.accountId) ?? null) : null, erpInvoiced: l.invoiced })),
    })).id;
  }
}
