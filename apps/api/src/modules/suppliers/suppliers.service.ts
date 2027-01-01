import { Injectable } from '@nestjs/common';
import { BankBody, CallBody, findByName, nameKey, type SupplierBody, type SupplierQuery } from '@apex/shared';
import { sql } from 'kysely';
import type { z } from 'zod';
import type { Actor } from '../../core/actor.js';
import { Vault } from '../../core/crypto.js';
import type { Trx } from '../../core/db.js';
import { changedMeanwhile, conflict, forbidden, invalid, notFound } from '../../core/problem.js';
import { changes, type Ctx, Work } from '../../core/work.js';

type Body = z.output<typeof SupplierBody>;
type Bank = z.output<typeof BankBody>;
/** What has to be looked at again when a supplier changes. Set by the invoices module, which knows how. */
export type Recheck = (ctx: Ctx, supplierId: string) => Promise<void>;

@Injectable()
export class SuppliersService {
  recheck: Recheck = async () => {};

  constructor(
    private readonly work: Work,
    private readonly vault: Vault,
  ) {}

  bankMac = (b: { routing: string; account: string }) => this.vault.mac(`${b.routing} ${b.account}`, 'bank');
  taxMac = (taxId: string) => this.vault.mac(taxId, 'tax-id');

  async list(q: z.output<typeof SupplierQuery>) {
    let base = this.work.read.selectFrom('suppliers as s');
    if (q.search) { const t = `%${q.search.replace(/[%_\\]/g, '\\$&')}%`; base = base.where((e) => e.or([e('s.name', 'ilike', t), e('s.email', 'ilike', t), e('s.taxIdLast4', '=', q.search!.slice(-4)), e.exists(e.selectFrom('supplierCompanies as c').select('c.supplierId').whereRef('c.supplierId', '=', 's.id').where('c.erpNumber', 'ilike', t))])); }
    if (q.blocked !== undefined) base = base.where('s.blockedReason', q.blocked ? 'is not' : 'is', null);
    const change = (e: any) => e.exists(e.selectFrom('bankChanges as b').select('b.id').whereRef('b.supplierId', '=', 's.id').where('b.state', 'in', ['open', 'called']));
    if (q.bankChange) base = base.where(change);
    const [rows, count] = await Promise.all([
      base.select((e) => ['s.id', 's.name', 's.email', 's.city', 's.state', 's.taxIdLast4', 's.blockedReason', 's.ordersNotNeeded', change(e).as('bankChange'),
        e.selectFrom('bankAccounts as a').select(sql<string[]>`array_agg(a.last4)`.as('l')).whereRef('a.supplierId', '=', 's.id').where('a.active', '=', true).as('accounts')]).orderBy('s.name').orderBy('s.id').limit(q.size).offset((q.page - 1) * q.size).execute(),
      base.select((e) => e.fn.countAll<number>().as('n')).executeTakeFirstOrThrow(),
    ]);
    return { rows: rows.map((r) => ({ ...r, bankChange: Boolean(r.bankChange), accounts: r.accounts ?? [] })), total: count.n, page: q.page, size: q.size };
  }

  async one(who: Actor, id: string) {
    const k = this.work.read;
    const row = await k.selectFrom('suppliers').selectAll().where('id', '=', id).executeTakeFirst();
    if (!row) throw notFound('This supplier');
    const mine = who.companies('suppliers.view');
    const [companies, accounts, bank] = await Promise.all([
      k.selectFrom('supplierCompanies as s').innerJoin('companies as c', 'c.id', 's.companyId').leftJoin('accounts as a', 'a.id', 's.accountId').leftJoin('costCenters as x', 'x.id', 's.costCenterId')
        .select(['s.companyId', 'c.name as companyName', 's.erpNumber', 's.accountId', 'a.number as accountNumber', 'a.name as accountName', 's.costCenterId', 'x.name as costCenterName']).where('s.supplierId', '=', id).orderBy('c.name').execute(),
      k.selectFrom('bankAccounts as b').leftJoin('users as u', 'u.id', 'b.confirmedBy').select(['b.id', 'b.bankName', 'b.last4', 'b.active', 'b.confirmedAt', 'u.name as confirmedBy']).where('b.supplierId', '=', id).orderBy('b.confirmedAt', 'desc').execute(),
      this.changes(id),
    ]);
    const { taxId: _, taxIdMac: __, layout: ___, nameKey: ____, ...rest } = row;
    return { ...rest, companies: companies.filter((c) => mine === 'all' || mine.includes(c.companyId)), bankAccounts: accounts, bankChanges: bank };
  }

  private changes(supplierId: string) {
    return this.work.read.selectFrom('bankChanges as b').leftJoin('invoices as i', 'i.id', 'b.invoiceId').leftJoin('users as e', 'e.id', 'b.enteredBy').leftJoin('users as c', 'c.id', 'b.calledBy').leftJoin('users as d', 'd.id', 'b.decidedBy')
      .select(['b.id', 'b.bankName', 'b.last4', 'b.state', 'b.openedAt', 'b.enteredBy as enteredById', 'e.name as enteredBy', 'b.calledAt', 'b.calledBy as calledById', 'c.name as calledBy', 'b.calledNumber', 'b.calledPerson', 'b.decidedAt', 'd.name as decidedBy', 'b.note', 'b.invoiceId', 'i.number as invoiceNumber'])
      .where('b.supplierId', '=', supplierId).orderBy('b.openedAt', 'desc').limit(20).execute();
  }

  /** Similar suppliers before a new one is added, because two records for one supplier hide duplicates. */
  async similar(name: string) {
    const all = await this.work.read.selectFrom('suppliers').select(['id', 'name', 'city', 'state', 'taxIdLast4']).execute();
    return findByName(name, all).similar;
  }

  async save(who: Actor, id: string | null, body: Body): Promise<{ id: string }> {
    const { companies, version, taxId, ...fields } = body;
    for (const c of companies) who.must('suppliers.edit', c.companyId, 'You can set accounts only in your own companies.');
    return this.work.run(who, async (ctx) => {
      const before = id ? await ctx.trx.selectFrom('suppliers').selectAll().where('id', '=', id).forUpdate().executeTakeFirst() : undefined;
      if (id && !before) throw notFound('This supplier');
      if (before && version !== undefined && before.version !== version) throw changedMeanwhile();
      if (!who.somewhere('suppliers.confirm') && (before?.blockedReason ?? null) !== fields.blockedReason) throw forbidden('Only the AP lead or a finance controller can block or unblock a supplier.');
      // The same as accepting a missing order on every invoice to come, which somebody who only adds invoices may not do either.
      if (!who.somewhere('suppliers.confirm') && (before?.ordersNotNeeded ?? false) !== fields.ordersNotNeeded) throw forbidden('Only the AP lead or a finance controller can decide that a supplier needs no orders.');
      const values: Record<string, unknown> = { ...fields, nameKey: nameKey(fields.name) };
      if (taxId) {
        const mac = this.taxMac(taxId);
        const twin = await ctx.trx.selectFrom('suppliers').select('name').where('taxIdMac', '=', mac).where('id', '<>', id ?? '00000000-0000-0000-0000-000000000000').executeTakeFirst();
        if (twin) throw conflict(`${twin.name} has the same tax ID. It is probably the same supplier.`);
        Object.assign(values, { taxIdMac: mac, taxIdLast4: taxId.slice(-4) });
      } else if (taxId === null) Object.assign(values, { taxId: null, taxIdMac: null, taxIdLast4: null });
      const row = before
        ? await ctx.trx.updateTable('suppliers').set({ ...values, version: before.version + 1 }).where('id', '=', before.id).returning('id').executeTakeFirstOrThrow()
        : await ctx.trx.insertInto('suppliers').values(values as never).returning('id').executeTakeFirstOrThrow();
      if (taxId) await ctx.trx.updateTable('suppliers').set({ taxId: this.vault.seal(taxId, `supplier-tax ${row.id}`) }).where('id', '=', row.id).execute();
      for (const c of companies)
        await ctx.trx.insertInto('supplierCompanies').values({ supplierId: row.id, ...c }).onConflict((o) => o.columns(['supplierId', 'companyId']).doUpdateSet({ accountId: c.accountId, costCenterId: c.costCenterId })).execute();
      const diff = before ? changes(before as Record<string, unknown>, { ...fields, ...(taxId !== undefined ? { taxIdLast4: values.taxIdLast4 } : {}) }) : { ...fields, taxIdLast4: values.taxIdLast4 };
      if (!before || Object.keys(diff).length || companies.length) ctx.audit({ action: before ? 'supplier.changed' : 'supplier.added', entity: 'supplier', entityId: row.id, label: fields.name, data: { ...diff, ...(companies.length ? { companies } : {}) } });
      await this.recheck(ctx, row.id);
      return { id: row.id };
    }).catch((err) => {
      if ((err as { code?: string }).code === '23503') throw invalid('An account or cost center you chose no longer exists in this company.');
      throw err;
    });
  }

  // ------------------------------------------------ bank details
  /** Starts a change. Nobody, whatever their role, can put an account on file in one step. */
  async openChange(trx: Trx, supplierId: string, bank: Bank | { bankName: null; routing: string; account: string }, from: { userId: string | null; invoiceId: string | null }): Promise<{ id: string; state: string }> {
    const mac = this.bankMac(bank);
    const there = await trx.selectFrom('bankChanges').select(['id', 'state']).where('supplierId', '=', supplierId).where('mac', '=', mac).orderBy('openedAt', 'desc').executeTakeFirst();
    if (there && there.state !== 'confirmed') return there;
    return trx.insertInto('bankChanges').values({ supplierId, invoiceId: from.invoiceId, bankName: bank.bankName, routing: this.vault.seal(bank.routing, `bank ${supplierId}`), account: this.vault.seal(bank.account, `bank ${supplierId}`), mac, last4: bank.account.slice(-4), enteredBy: from.userId }).returning(['id', 'state']).executeTakeFirstOrThrow();
  }
  async addBank(who: Actor, supplierId: string, bank: Bank) {
    return this.work.run(who, async (ctx) => {
      const s = await ctx.trx.selectFrom('suppliers').select('name').where('id', '=', supplierId).forUpdate().executeTakeFirst();
      if (!s) throw notFound('This supplier');
      if (await ctx.trx.selectFrom('bankAccounts').select('id').where('supplierId', '=', supplierId).where('mac', '=', this.bankMac(bank)).where('active', '=', true).executeTakeFirst()) throw conflict('This account is already on file.');
      await ctx.trx.updateTable('bankChanges').set({ state: 'refused', decidedAt: new Date(), note: 'Entered again' }).where('supplierId', '=', supplierId).where('mac', '=', this.bankMac(bank)).where('state', 'in', ['open', 'called']).execute();
      const { id } = await ctx.trx.insertInto('bankChanges').values({ supplierId, bankName: bank.bankName, routing: this.vault.seal(bank.routing, `bank ${supplierId}`), account: this.vault.seal(bank.account, `bank ${supplierId}`), mac: this.bankMac(bank), last4: bank.account.slice(-4), enteredBy: who.person }).returning('id').executeTakeFirstOrThrow();
      ctx.audit({ action: 'supplier.bank_entered', entity: 'supplier', entityId: supplierId, label: s.name, data: { last4: bank.account.slice(-4), bankName: bank.bankName } });
      return { id };
    });
  }

  private async change(ctx: Ctx, id: string) {
    const c = await ctx.trx.selectFrom('bankChanges as b').innerJoin('suppliers as s', 's.id', 'b.supplierId').selectAll('b').select('s.name').where('b.id', '=', id).forUpdate().executeTakeFirst();
    if (!c) throw notFound('This bank change');
    if (c.state === 'confirmed' || c.state === 'refused') throw conflict('Somebody has already decided this.');
    return c;
  }
  async called(who: Actor, id: string, body: z.output<typeof CallBody>) {
    await this.work.run(who, async (ctx) => {
      const c = await this.change(ctx, id);
      await ctx.trx.updateTable('bankChanges').set({ state: 'called', calledBy: who.person, calledAt: new Date(), calledNumber: body.number, calledPerson: body.person, note: body.note }).where('id', '=', id).execute();
      ctx.audit({ action: 'supplier.bank_called', entity: 'supplier', entityId: c.supplierId, label: c.name, data: { last4: c.last4, number: body.number, person: body.person, note: body.note } });
      await this.recheck(ctx, c.supplierId);
    });
  }
  /** The second person. The database refuses the same one too. */
  async confirm(who: Actor, id: string) {
    await this.work.run(who, async (ctx) => {
      const c = await this.change(ctx, id);
      if (c.state !== 'called') throw invalid('Somebody has to call the supplier first and write down who they spoke to.');
      if (who.person === c.calledBy || who.person === c.enteredBy) throw forbidden('A second person has to confirm this. You entered the account or made the call.');
      const bank = { routing: this.vault.open(c.routing, `bank ${c.supplierId}`), account: this.vault.open(c.account, `bank ${c.supplierId}`) };
      await ctx.trx.updateTable('bankAccounts').set({ active: false }).where('supplierId', '=', c.supplierId).execute();
      await ctx.trx.insertInto('bankAccounts').values({ supplierId: c.supplierId, bankName: c.bankName, routing: this.vault.seal(bank.routing, `bank ${c.supplierId}`), account: this.vault.seal(bank.account, `bank ${c.supplierId}`), mac: c.mac, last4: c.last4, confirmedBy: who.person })
        .onConflict((o) => o.columns(['supplierId', 'mac']).doUpdateSet({ active: true, confirmedAt: new Date(), confirmedBy: who.person })).execute();
      await ctx.trx.updateTable('bankChanges').set({ state: 'confirmed', decidedBy: who.person, decidedAt: new Date() }).where('id', '=', id).execute();
      ctx.audit({ action: 'supplier.bank_confirmed', entity: 'supplier', entityId: c.supplierId, label: c.name, data: { last4: c.last4 } });
      await this.recheck(ctx, c.supplierId);
    });
  }
  async refuse(who: Actor, id: string, note: string | null) {
    await this.work.run(who, async (ctx) => {
      const c = await this.change(ctx, id);
      await ctx.trx.updateTable('bankChanges').set({ state: 'refused', decidedBy: who.person, decidedAt: new Date(), note: note ?? c.note }).where('id', '=', id).execute();
      ctx.audit({ action: 'supplier.bank_refused', entity: 'supplier', entityId: c.supplierId, label: c.name, data: { last4: c.last4, note } });
      await this.recheck(ctx, c.supplierId);
    });
  }
}
