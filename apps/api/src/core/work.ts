import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Actor } from './actor.js';
import { Database, type Trx } from './db.js';
import { Jobs, type QueueName } from './jobs.js';

export interface AuditEntry {
  /** What happened, as "invoice.approved". */
  action: string;
  entity: string;
  entityId?: string | null;
  companyId?: string | null;
  /** The name people know the record by. */
  label?: string | null;
  data?: Record<string, unknown>;
}

/** One unit of work: a transaction, who does it, and what has to be written down or done afterwards. */
export class Ctx {
  readonly entries: AuditEntry[] = [];
  readonly later: (() => Promise<void>)[] = [];

  constructor(
    readonly trx: Trx,
    readonly actor: Actor,
    private readonly jobs: Jobs,
  ) {}

  audit(entry: AuditEntry): void {
    this.entries.push(entry);
  }
  job(queue: QueueName, data: object, options?: { key?: string; after?: number | Date }): void {
    this.later.push(() => this.jobs.add(this.trx, queue, data, options));
  }
  mail(to: string, subject: string, body: string): void {
    this.later.push(async () => {
      const { id } = await this.trx.insertInto('mails').values({ toAddress: to, subject, body }).returning('id').executeTakeFirstOrThrow();
      await this.jobs.add(this.trx, 'mail', { id });
    });
  }
}

const AGAIN = new Set(['40001', '40P01']);

@Injectable()
export class Work {
  constructor(
    private readonly db: Database,
    private readonly jobs: Jobs,
  ) {}

  /** Changes, audit entries, mails and jobs are saved together, or none of them is. */
  async run<T>(actor: Actor, fn: (ctx: Ctx) => Promise<T>): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.db.k.transaction().execute(async (trx) => {
          const ctx = new Ctx(trx, actor, this.jobs);
          const result = await fn(ctx);
          for (const next of ctx.later) await next();
          // Last, because everyone who writes an entry waits for the one before them.
          for (const e of ctx.entries) {
            await sql`insert into app.audit_log (actor_kind, actor_id, actor_name, action, entity, entity_id, company_id, label, data, ip)
              values (${actor.kind}, ${actor.id}, ${actor.name}, ${e.action}, ${e.entity}, ${e.entityId ?? null}, ${e.companyId ?? null}, ${e.label ?? null}, ${JSON.stringify(e.data ?? {})}::jsonb, ${actor.ip}::inet)`.execute(trx);
          }
          return result;
        });
      } catch (err) {
        // Two people were faster than each other. The database stopped one of them, who may simply try again.
        if (attempt < 4 && AGAIN.has((err as { code?: string }).code ?? '')) continue;
        throw err;
      }
    }
  }

  get read() {
    return this.db.k;
  }
}

/** As the database and the forms write numbers: 250 is 250.00. "0250" or "1e3" is a text that only looks like one. */
const NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?$/;
/** Old and new value of everything that changed, for the audit trail. */
export function changes<T extends Record<string, unknown>>(before: Partial<T>, after: Partial<T>): Record<string, [unknown, unknown]> {
  const out: Record<string, [unknown, unknown]> = {};
  const plain = (v: unknown) => (v === undefined ? null : v);
  for (const k of Object.keys(after)) {
    const a = plain(before[k]);
    const b = plain(after[k]);
    const alike = a === b || (NUMBER.test(String(a)) && NUMBER.test(String(b)) && typeof a !== 'object' && typeof b !== 'object' && Number(a) === Number(b)) || JSON.stringify(a) === JSON.stringify(b);
    if (!alike) out[k] = [a, b];
  }
  return out;
}
