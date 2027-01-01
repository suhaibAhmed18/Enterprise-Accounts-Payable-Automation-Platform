import { Readable } from 'node:stream';
import { Controller, Get, HttpCode, Injectable, Post, Query, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { day, id, page } from '@apex/shared';
import type { FastifyReply } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { Access, Who } from '../../core/access.js';
import type { Actor } from '../../core/actor.js';
import { equal, Vault } from '../../core/crypto.js';
import { cell } from '../../core/table.js';
import { Work } from '../../core/work.js';

const AuditQuery = page.extend({ entity: z.string().max(40).optional(), entityId: z.string().max(100).optional(), actorId: id.optional(), companyId: id.optional(), from: day.optional(), to: day.optional() });

@Injectable()
export class AuditService {
  constructor(
    private readonly work: Work,
    private readonly vault: Vault,
  ) {}

  private base(who: Actor, q: Omit<z.output<typeof AuditQuery>, 'page' | 'size'>) {
    const mine = who.companies('audit.view');
    let base = this.work.read.selectFrom('auditLog as a').leftJoin('companies as c', 'c.id', 'a.companyId');
    // Entries without a company, such as a changed setting, are for people who see all companies.
    if (mine !== 'all') base = base.where('a.companyId', 'in', mine.length ? mine : ['00000000-0000-0000-0000-000000000000']);
    if (q.entity) base = base.where('a.entity', '=', q.entity);
    if (q.entityId) base = base.where('a.entityId', '=', q.entityId);
    if (q.actorId) base = base.where('a.actorId', '=', q.actorId);
    if (q.companyId) base = base.where('a.companyId', '=', q.companyId);
    if (q.from) base = base.where(sql<boolean>`a.at >= (${q.from}::date)::timestamp at time zone (select time_zone from app.settings)`);
    if (q.to) base = base.where(sql<boolean>`a.at < (${q.to}::date + 1)::timestamp at time zone (select time_zone from app.settings)`);
    return base;
  }
  async list(who: Actor, q: z.output<typeof AuditQuery>) {
    const base = this.base(who, q);
    const whole = who.companies('audit.view') === 'all' && !q.entity && !q.entityId && !q.actorId && !q.companyId && !q.from && !q.to;
    const [rows, count] = await Promise.all([
      base.select(['a.seq', 'a.at', 'a.actorKind', 'a.actorId', 'a.actorName', 'a.action', 'a.entity', 'a.entityId', 'a.companyId', 'c.name as companyName', 'a.label', 'a.data', 'a.ip']).orderBy('a.seq', 'desc').limit(q.size).offset((q.page - 1) * q.size).execute(),
      // Counting millions of entries for every look would take longer than the look itself. Numbers have no gaps, so the whole trail needs no counting.
      whole ? this.work.read.selectFrom('auditLog').select((e) => e.fn.max('seq').as('n')).executeTakeFirstOrThrow() : base.select((e) => e.fn.countAll<number>().as('n')).executeTakeFirstOrThrow(),
    ]);
    return { rows, total: Number(count.n ?? 0), page: q.page, size: q.size };
  }

  /** The same entries as a table, the oldest first, for an auditor who works in Excel. */
  async *table(who: Actor, q: z.output<typeof AuditQuery>): AsyncGenerator<string> {
    yield `\ufeff${['Number', 'Time (UTC)', 'Who', 'What', 'Kind of record', 'Record', 'Company', 'Details', 'Address', 'Seal'].join(',')}\r\n`;
    for (let after = 0; ; ) {
      const rows = await this.base(who, q).select(['a.seq', 'a.at', 'a.actorName', 'a.action', 'a.entity', 'a.label', 'c.name as companyName', 'a.data', 'a.ip', 'a.hash']).where('a.seq', '>', after).orderBy('a.seq').limit(1000).execute();
      if (!rows.length) return;
      yield rows.map((r) => `${[r.seq, r.at, r.actorName, r.action, r.entity, r.label, r.companyName, JSON.stringify(r.data), r.ip, r.hash.toString('hex')].map(cell).join(',')}\r\n`).join('');
      after = rows.at(-1)!.seq;
    }
  }
  async note(who: Actor, q: z.output<typeof AuditQuery>): Promise<void> {
    await this.work.run(who, async (ctx) => ctx.audit({ action: 'report.exported', entity: 'report', companyId: q.companyId ?? null, label: 'audit trail', data: { entity: q.entity, from: q.from, to: q.to } }));
  }

  /** Walks the whole chain and compares it with the daily marks, which the database alone cannot make. */
  async check(): Promise<{ good: boolean; entries: number; problem?: string }> {
    const head = await this.work.read.selectFrom('auditLog').select((e) => e.fn.max('seq').as('seq')).executeTakeFirst();
    const { rows } = await sql<{ badSeq: number; problem: string }>`select * from app.audit_check(1)`.execute(this.work.read);
    if (rows[0]) return { good: false, entries: Number(head?.seq ?? 0), problem: `Entry ${rows[0].badSeq} is ${rows[0].problem}.` };
    const marks = await this.work.read.selectFrom('auditMarks as m').leftJoin('auditLog as a', 'a.seq', 'm.seq').select(['m.seq', 'm.hash', 'm.signature', 'a.hash as now']).orderBy('m.seq').execute();
    const bad = marks.find((m) => !m.now || !equal(m.hash, m.now) || !equal(m.signature, this.vault.signAudit(Number(m.seq), m.hash)));
    if (bad) return { good: false, entries: Number(head?.seq ?? 0), problem: `The mark at entry ${bad.seq} does not fit. The trail was written anew after that day.` };
    return { good: true, entries: Number(head?.seq ?? 0) };
  }

  /** Once a day, by the worker. */
  async mark(): Promise<void> {
    const last = await this.work.read.selectFrom('auditLog').select(['seq', 'hash']).orderBy('seq', 'desc').limit(1).executeTakeFirst();
    if (!last) return;
    await this.work.read.insertInto('auditMarks').values({ seq: last.seq, hash: last.hash, signature: this.vault.signAudit(Number(last.seq), last.hash) }).onConflict((c) => c.doNothing()).execute();
  }
}

@ApiTags('Audit trail')
@Controller('audit')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get() @Access('audit.view') list(@Who() who: Actor, @Query({ schema: AuditQuery }) q: z.output<typeof AuditQuery>) {
    return this.audit.list(who, q);
  }
  @Get('export') @Access('audit.view') async export(@Who() who: Actor, @Query({ schema: AuditQuery }) q: z.output<typeof AuditQuery>, @Res({ passthrough: false }) reply: FastifyReply) {
    if (q.companyId) who.see('audit.view', q.companyId, 'This company');
    await this.audit.note(who, q);
    return reply.header('content-type', 'text/csv; charset=utf-8').header('content-disposition', 'attachment; filename="apex-ap-audit-trail.csv"').send(Readable.from(this.audit.table(who, q)));
  }
  @Post('check') @HttpCode(200) @Access('audit.view') check() {
    return this.audit.check();
  }
}
