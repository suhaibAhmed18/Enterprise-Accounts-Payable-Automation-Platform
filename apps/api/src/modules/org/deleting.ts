import { Inject, Injectable } from '@nestjs/common';
import { type ExpressionBuilder, sql } from 'kysely';
import { SYSTEM } from '../../core/actor.js';
import type { DB } from '../../core/db-types.js';
import { Database, type Trx } from '../../core/db.js';
import { FileStore } from '../../core/files.js';
import { LOG, type Log } from '../../core/tokens.js';
import { Work } from '../../core/work.js';

/** From the decision until the first invoice goes. Long enough for somebody to object. */
export const WAIT_DAYS = 30;
const AT_ONCE = 200;

/** Years count from the end of the year, as books do: with 7, what was finished in 2027 goes in January 2035. */
const before = (years: number) => sql<Date>`make_date(extract(year from app.today())::int - ${years}::int, 1, 1)`;
/** The last thing that happened to an invoice. */
const finished = sql<Date>`greatest(i.received_at, i.approved_at, i.posted_at,
  (select max(p.ended_at) from app.problems p where p.invoice_id = i.id), (select max(a.ended_at) from app.approvals a where a.invoice_id = i.id))`;

/** Finished invoices that are old enough. One that belongs to an open order stays, or the order would look as if nothing had been invoiced. */
function old(k: Work['read'] | Trx, years: number) {
  return k.selectFrom('invoices as i')
    .where('i.state', 'in', ['posted', 'rejected'])
    .where('i.receivedAt', '<', before(years))
    .where(finished, '<', before(years))
    .where((e) => e.not(e.exists(e.selectFrom('orders as o').select('o.id').whereRef('o.id', '=', 'i.orderId').where('o.state', '=', 'open'))));
}

/** Lets go of what nobody has to keep any more. The audit trail stays whole, and says what went and when. */
@Injectable()
export class DeletingService {
  constructor(
    private readonly work: Work,
    private readonly db: Database,
    private readonly files: FileStore,
    @Inject(LOG) private readonly log: Log,
  ) {}

  async oldEnough(years: number): Promise<number> {
    return (await old(this.work.read, years).select((e) => e.fn.countAll<number>().as('n')).executeTakeFirstOrThrow()).n;
  }

  /** Every night. Does nothing until somebody chose a time and the month after that is over. */
  async run(): Promise<void> {
    const s = await this.db.k.selectFrom('settings').select(['keepYears', sql<boolean>`coalesce(delete_from <= app.today(), false)`.as('begun')]).executeTakeFirstOrThrow();
    if (s.keepYears !== null && s.begun) {
      let gone = 0;
      for (let n = AT_ONCE; n === AT_ONCE; gone += n) n = await this.some(s.keepYears);
      const others = await this.others(s.keepYears);
      if (gone || others) this.log.info({ invoices: gone, suppliersAndOrders: others, years: s.keepYears }, 'deleted what was old enough');
    }
    await this.pages();
  }

  private some(years: number): Promise<number> {
    return this.work.run(SYSTEM, async (ctx) => {
      const { trx } = ctx;
      const rows = await old(trx, years).select(['i.id', 'i.number', 'i.companyId', 'i.fileId', 'i.state', finished.as('finished')]).orderBy('i.receivedAt').limit(AT_ONCE).forUpdate('i').execute();
      if (!rows.length) return 0;
      await trx.deleteFrom('invoices').where('id', 'in', rows.map((r) => r.id)).execute();
      // One file can hold several invoices, so it goes with the last of them.
      const files = rows.flatMap((r) => r.fileId ?? []);
      if (files.length) {
        const gone = await trx.deleteFrom('files as f').where('f.id', 'in', files).where((e) => e.not(e.exists(e.selectFrom('invoices as i').select('i.id').whereRef('i.fileId', '=', 'f.id')))).returning('f.place').execute();
        if (gone.length) await trx.insertInto('goneFiles').values(gone).execute();
      }
      for (const r of rows) ctx.audit({ action: 'invoice.deleted', entity: 'invoice', entityId: r.id, companyId: r.companyId, label: r.number ?? undefined, data: { state: r.state, finished: r.finished, keepYears: years } });
      return rows.length;
    });
  }

  /** Orders and suppliers that nothing belongs to any more. What the ERP still has stays, because it would only come back. */
  private others(years: number): Promise<number> {
    return this.work.run(SYSTEM, async (ctx) => {
      const { trx } = ctx;
      const none = (table: 'invoices' | 'orders', column: 'orderId' | 'supplierId', of: 'orders.id' | 'suppliers.id') => (e: ExpressionBuilder<DB, any>) => e.not(e.exists(e.selectFrom(table as 'invoices').select('id').whereRef(`${table}.${column}` as 'invoices.orderId', '=', of as never)));
      const orders = await trx.deleteFrom('orders').where('state', '<>', 'open').where('erpId', 'is', null).where('updatedAt', '<', before(years)).where(none('invoices', 'orderId', 'orders.id') as never).returning(['id', 'number', 'companyId']).execute();
      for (const o of orders) ctx.audit({ action: 'order.deleted', entity: 'order', entityId: o.id, companyId: o.companyId, label: o.number, data: { keepYears: years } });
      const suppliers = await trx.deleteFrom('suppliers').where('createdAt', '<', before(years))
        .where(none('invoices', 'supplierId', 'suppliers.id') as never).where(none('orders', 'supplierId', 'suppliers.id') as never)
        .where((e) => e.not(e.exists(e.selectFrom('supplierCompanies as c').select('c.supplierId').whereRef('c.supplierId', '=', 'suppliers.id').where('c.erpId', 'is not', null))))
        .where((e) => e.not(e.exists(e.selectFrom('bankChanges as b').select('b.id').whereRef('b.supplierId', '=', 'suppliers.id').where((x) => x.or([x('b.state', 'in', ['open', 'called']), x('b.openedAt', '>=', before(years))])))))
        .returning(['id', 'name']).execute();
      for (const x of suppliers) ctx.audit({ action: 'supplier.deleted', entity: 'supplier', entityId: x.id, label: x.name, data: { keepYears: years } });
      return orders.length + suppliers.length;
    });
  }

  /** After the database let go of them. When this is interrupted, the next night goes on. */
  private async pages(): Promise<void> {
    const k = this.db.k;
    for (const { place } of await k.selectFrom('goneFiles').select('place').where('stored', '=', true).execute()) {
      await this.files.remove(place);
      await k.updateTable('goneFiles').set({ stored: false }).where('place', '=', place).execute();
    }
  }
}
