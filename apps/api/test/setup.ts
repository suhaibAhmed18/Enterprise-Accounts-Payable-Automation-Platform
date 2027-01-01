import { execFileSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';
import { migrate } from '../src/core/migrate.js';

const PORT = process.env.LOCAL_DB_PORT ?? '55480';
/** Two halves of the tests can run side by side when each has a name of its own. */
export const PREFIX = process.env.TEST_PREFIX ?? 'apex_t';
export const urlOf = (user: string, db: string) => process.env.TEST_DATABASE_HOST ? `postgres://${user}:test@${process.env.TEST_DATABASE_HOST}/${db}` : `postgres://${user}@127.0.0.1:${PORT}/${db}`;

/** One database with the real migrations. Each test file gets a copy of it. */
export default async function setup() {
  if (!process.env.TEST_DATABASE_HOST) execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../scripts/local-db.mjs')], { stdio: 'inherit' });
  const admin = new pg.Client(urlOf('postgres', 'postgres'));
  await admin.connect();
  const { rows } = await admin.query<{ datname: string }>("select datname from pg_database where starts_with(datname, $1)", [`${PREFIX}_`]);
  for (const { datname } of rows) await admin.query(`drop database if exists ${datname} with (force)`);
  await admin.query(`create database ${PREFIX}_template owner apex_owner`);
  await admin.end();
  await migrate(urlOf('apex_owner', `${PREFIX}_template`));
}
