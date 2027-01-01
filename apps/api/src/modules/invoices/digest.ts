import { Inject, Injectable } from '@nestjs/common';
import { PROBLEM_KINDS, type ProblemKind, showMoney } from '@apex/shared';
import { sql } from 'kysely';
import { SYSTEM } from '../../core/actor.js';
import type { Config } from '../../core/config.js';
import { CONFIG } from '../../core/tokens.js';
import { type Ctx, Work } from '../../core/work.js';
import { LATE_HOURS } from '../org/org.controller.js';

/** One mail each morning for everybody who has something waiting, instead of one for every invoice. */
@Injectable()
export class DigestService {
  constructor(
    private readonly work: Work,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Nobody looks at a backup that fails quietly. */
  private async missingBackup(ctx: Ctx): Promise<void> {
    const b = (await sql<{ any: boolean; good: Date | null; note: string | null }>`select exists (select 1 from app.backups where kind = 'backup') as any, (select max(started_at) from app.backups where kind = 'backup' and good) as good, (select note from app.backups where good = false order by started_at desc limit 1) as note`.execute(ctx.trx)).rows[0]!;
    const broken = (await sql<{ bad: boolean }>`select coalesce((select not good from app.backups where kind = 'check' and ended_at is not null order by started_at desc limit 1), false) as bad`.execute(ctx.trx)).rows[0]!.bad;
    const late = b.any && (!b.good || Date.now() - b.good.getTime() > LATE_HOURS * 3_600_000);
    if (!late && !broken) return;
    const admins = await ctx.trx.selectFrom('users as u').select(['u.name', 'u.email']).where('u.active', '=', true).where((e) => e.exists(e.selectFrom('grants as g').select('g.role').whereRef('g.userId', '=', 'u.id').where('g.role', '=', 'admin').where('g.companyId', 'is', null))).execute();
    for (const a of admins) ctx.mail(a.email, late ? 'Apex AP was not backed up' : 'A backup of Apex AP could not be restored', `Good morning ${a.name},\n\n${late ? `the last good backup is ${b.good ? `from ${b.good.toISOString().slice(0, 16).replace('T', ' ')} UTC` : 'missing altogether'}.` : 'the weekly check restored the newest backup and found that it is not usable.'}${b.note ? `\n\nIt said: ${b.note}` : ''}\n\nPlease look at the backup service on the server today.\n\n${this.config.APP_URL}/settings`);
  }

  async send(): Promise<void> {
    await this.work.run(SYSTEM, (ctx) => this.missingBackup(ctx));
    await this.work.run(SYSTEM, async (ctx) => {
      const rows = (await sql<{ userId: string; name: string; email: string; what: string; number: string | null; supplier: string | null; total: string | null; currency: string; days: number }>`
        select u.id as user_id, u.name, u.email, x.what, i.number, coalesce(s.name, i.supplier_name) as supplier, i.total, i.currency, x.days from (
          select p.owner_id as user_id, p.invoice_id, p.kind as what, extract(day from now() - p.opened_at)::int as days from app.problems p where p.state = 'open' and p.owner_id is not null
          union all
          select t.user_id, a.invoice_id, 'approve', extract(day from now() - t.created_at)::int from app.approval_tasks t join app.approval_steps q on q.id = t.step_id and q.state = 'open' join app.approvals a on a.id = q.approval_id and a.state = 'open' where t.state = 'open'
        ) x join app.users u on u.id = x.user_id and u.active join app.invoices i on i.id = x.invoice_id left join app.suppliers s on s.id = i.supplier_id
        where exists (select 1 from app.grants g where g.user_id = u.id and (g.company_id is null or g.company_id = i.company_id))
        order by u.id, x.days desc`.execute(ctx.trx)).rows;
      const people = new Map<string, typeof rows>();
      for (const r of rows) people.set(r.userId, [...(people.get(r.userId) ?? []), r]);
      for (const own of people.values()) {
        const line = (r: (typeof rows)[number]) => `- ${r.what === 'approve' ? 'Please approve' : PROBLEM_KINDS[r.what as ProblemKind].name}: ${r.supplier ?? 'unknown supplier'}, invoice ${r.number ?? 'without a number'}${r.total ? `, ${showMoney(r.total, r.currency)}` : ''}${r.days > 0 ? `, for ${r.days} ${r.days === 1 ? 'day' : 'days'}` : ''}`;
        const { name, email } = own[0]!;
        ctx.mail(email, own.length === 1 ? 'One invoice is waiting for you' : `${own.length} invoices are waiting for you`, `Good morning ${name},\n\nthis is waiting for you, the longest wait first:\n\n${own.slice(0, 20).map(line).join('\n')}${own.length > 20 ? `\n\nand ${own.length - 20} more` : ''}\n\n${this.config.APP_URL}`);
      }
    });
  }
}
