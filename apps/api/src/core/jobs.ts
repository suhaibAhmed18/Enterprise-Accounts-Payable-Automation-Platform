import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { fromKysely, PgBoss } from 'pg-boss';
import type { Trx } from './db.js';
import { Database } from './db.js';
import { LOG, type Log } from './tokens.js';

/** Everything that happens later, and how often it is tried. */
export const QUEUES = {
  mail: { retryLimit: 8, retryDelay: 30, retryBackoff: true, expireInSeconds: 120 },
  tidy: { retryLimit: 2, retryDelay: 60, expireInSeconds: 900 },
} as const satisfies Record<string, { retryLimit: number; retryDelay: number; retryBackoff?: boolean; expireInSeconds: number }>;
export type QueueName = keyof typeof QUEUES;

export const SCHEDULES: { queue: QueueName; cron: string }[] = [{ queue: 'tidy', cron: '17 3 * * *' }];

@Injectable()
export class Jobs implements OnApplicationShutdown {
  #boss?: PgBoss;

  constructor(
    private readonly db: Database,
    @Inject(LOG) private readonly log: Log,
  ) {}

  get boss(): PgBoss {
    if (!this.#boss) throw new Error('The job queue was not started.');
    return this.#boss;
  }

  /** Workers also supervise the queue and its clock. A web server only adds jobs. */
  async start(worker: boolean): Promise<void> {
    this.#boss = new PgBoss({
      db: { executeSql: async (text, values) => this.db.pool.query(text, values as unknown[]) },
      schema: 'jobs',
      supervise: worker,
      schedule: worker,
      // The tables are made by the command "migrate". The program has no right to change them.
      migrate: false,
      createSchema: false,
      reindex: false,
      persistQueueStats: false,
    });
    this.#boss.on('error', (err) => this.log.error({ err: (err as Error).message }, 'job queue'));
    await this.#boss.start();
  }

  /** Saved together with everything else in the transaction, or not at all. */
  async add(trx: Trx, queue: QueueName, data: object, options: { key?: string; after?: number | Date } = {}): Promise<void> {
    await this.boss.send(queue, data, { db: fromKysely(trx), singletonKey: options.key, startAfter: options.after });
  }

  async onApplicationShutdown() {
    await this.#boss?.stop({ graceful: true, timeout: 20_000 });
  }
}
