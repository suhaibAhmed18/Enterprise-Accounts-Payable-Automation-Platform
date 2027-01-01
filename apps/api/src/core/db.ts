import { readFileSync } from 'node:fs';
import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { CamelCasePlugin, Kysely, PostgresDialect, type Transaction } from 'kysely';
import pg from 'pg';
import type { Config } from './config.js';
import type { DB } from './db-types.js';
import { CONFIG, LOG, type Log } from './tokens.js';

// Days stay text and numbers stay exact: numeric arrives as text already.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export type Trx = Transaction<DB>;

export const poolFor = (config: Pick<Config, 'DATABASE_URL' | 'DATABASE_POOL' | 'DATABASE_CA_FILE'>, log?: Log) => {
  const pool = new pg.Pool({
    connectionString: config.DATABASE_URL,
    max: config.DATABASE_POOL,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    // No request may hold the database for long. Reports set their own limit.
    options: '-c statement_timeout=30000 -c idle_in_transaction_session_timeout=60000 -c search_path=app',
    ssl: config.DATABASE_CA_FILE ? { ca: readFileSync(config.DATABASE_CA_FILE, 'utf8') } : undefined,
  });
  // A connection that breaks while nobody uses it must not stop the server.
  pool.on('error', (err) => log?.warn({ err: err.message }, 'lost a database connection'));
  return pool;
};

@Injectable()
export class Database implements OnApplicationShutdown {
  readonly pool: pg.Pool;
  readonly k: Kysely<DB>;

  constructor(@Inject(CONFIG) config: Config, @Inject(LOG) log: Log) {
    this.pool = poolFor(config, log);
    this.k = new Kysely<DB>({ dialect: new PostgresDialect({ pool: this.pool }), plugins: [new CamelCasePlugin()] });
  }

  async onApplicationShutdown() {
    await this.k.destroy();
  }
}
