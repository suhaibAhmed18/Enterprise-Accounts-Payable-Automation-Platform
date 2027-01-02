import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { JobWithMetadata } from 'pg-boss';
import { Database } from './core/db.js';
import { Jobs, QUEUES, type QueueName } from './core/jobs.js';
import { Mailer } from './core/mail.js';
import { LOG, type Log } from './core/tokens.js';
import { AuditService } from './modules/audit/audit.controller.js';
import { ErpService } from './modules/erp/erp.service.js';
import { PostingService } from './modules/erp/posting.service.js';
import { DigestService } from './modules/invoices/digest.js';
import { Flow } from './modules/invoices/flow.js';
import { DeletingService } from './modules/org/deleting.js';
import { MailboxesService } from './modules/mailboxes/mailboxes.js';
import { ReadingService } from './modules/invoices/reading.js';

type Handler = (data: any, job: { id: string; lastTry: boolean; signal: AbortSignal }) => Promise<void>;

/** Everything that runs in the background. */
@Injectable()
export class Worker {
  readonly handlers: Record<QueueName, { run: Handler; atOnce?: number }>;

  constructor(
    private readonly jobs: Jobs,
    private readonly db: Database,
    mailer: Mailer,
    reading: ReadingService,
    flow: Flow,
    posting: PostingService,
    erp: ErpService,
    mailboxes: MailboxesService,
    private readonly digest: DigestService,
    private readonly audit: AuditService,
    private readonly deleting: DeletingService,
    @Inject(LOG) private readonly log: Log,
  ) {
    this.handlers = {
      mail: { run: (data: { id: string }, job) => mailer.send(data.id, job.lastTry), atOnce: 2 },
      read: { run: (data: { invoiceId: string; learn?: boolean }, job) => (data.learn ? reading.learn(data.invoiceId) : reading.run(data.invoiceId, job.lastTry)) },
      post: { run: (data: { invoiceId: string }, job) => posting.run(data.invoiceId, job.lastTry) },
      sync: { run: (data: { companyId?: string }) => (data.companyId ? erp.sync(data.companyId) : erp.syncAll()) },
      collect: { run: () => mailboxes.collect() },
      recheck: { run: () => flow.everyHour() },
      digest: { run: () => this.digest.send() },
      tidy: { run: () => this.tidy() },
    };
  }

  async start(): Promise<void> {
    await this.jobs.start(true);
    for (const name of Object.keys(this.handlers) as QueueName[])
      await this.jobs.boss.work(name, { includeMetadata: true, batchSize: 1, localConcurrency: this.handlers[name].atOnce ?? 1, pollingIntervalSeconds: 1 } as never, ((list: JobWithMetadata<object>[]) => this.handle(name, list[0]!)) as never);
  }

  async handle(name: QueueName, job: Pick<JobWithMetadata<object>, 'id' | 'data'> & Partial<JobWithMetadata<object>>): Promise<void> {
    const started = Date.now();
    try {
      await this.handlers[name].run(job.data, { id: job.id, lastTry: (job.retryCount ?? 0) >= QUEUES[name].retryLimit, signal: job.signal ?? new AbortController().signal });
      this.log.debug({ queue: name, job: job.id, ms: Date.now() - started }, 'job done');
    } catch (err) {
      this.log.warn({ queue: name, job: job.id, try: (job.retryCount ?? 0) + 1, err: (err as Error).message }, 'job failed');
      throw err;
    }
  }

  /** Every night: the audit mark, and what nobody needs any more. */
  private async tidy(): Promise<void> {
    await this.audit.mark();
    const k = this.db.k;
    await k.deleteFrom('sessions').where((e) => e.or([e('expiresAt', '<', new Date()), e('seenAt', '<', sql<Date>`now() - interval '1 day'`)])).execute();
    await k.deleteFrom('mailTokens').where('expiresAt', '<', new Date()).execute();
    await k.deleteFrom('signInAttempts').where('expiresAt', '<', new Date()).execute();
    await k.deleteFrom('samlAssertions').where('expiresAt', '<', new Date()).execute();
    await k.deleteFrom('attempts').where('lastAt', '<', sql<Date>`now() - interval '2 days'`).execute();
    await k.deleteFrom('apiAnswers').where('createdAt', '<', sql<Date>`now() - interval '7 days'`).execute();
    await k.deleteFrom('mails').where('createdAt', '<', sql<Date>`now() - interval '90 days'`).execute();
    // The key has to stay, so that no mail is fetched twice. Who wrote it and about what is only for finding a fault. An invoice keeps its own sender.
    await k.updateTable('messages').set({ sender: null, subject: null }).where('receivedAt', '<', sql<Date>`now() - interval '90 days'`).where((e) => e.or([e('sender', 'is not', null), e('subject', 'is not', null)])).execute();
    // Nothing looks at an absence once it is over. The audit trail says who decided instead of whom.
    await k.deleteFrom('absences').where('lastDay', '<', sql<string>`app.today()`).execute();
    await this.deleting.run();
  }
}
