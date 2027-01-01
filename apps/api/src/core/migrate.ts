import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { PgBoss } from 'pg-boss';
import { QUEUES, SCHEDULES } from './jobs.js';

const FOLDER = path.resolve(import.meta.dirname, '../../migrations');
const LOCK = 7_203_114;

async function connect(url: string): Promise<pg.Client> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query('select pg_advisory_lock($1)', [LOCK]);
  await client.query('create table if not exists public.apex_migrations (name text primary key, sha text not null, applied_at timestamptz not null default now())');
  return client;
}
const read = async (name: string) => (await readFile(path.join(FOLDER, name), 'utf8')).replace(/\r\n/g, '\n');
const shaOf = (text: string) => createHash('sha256').update(text).digest('hex');

/** Runs with the login of the owner. Every file is applied completely or not at all. */
export async function migrate(ownerUrl: string, say: (line: string) => void = () => {}): Promise<number> {
  const client = await connect(ownerUrl);
  let count = 0;
  try {
    const done = new Map((await client.query<{ name: string; sha: string }>('select name, sha from public.apex_migrations')).rows.map((r) => [r.name, r.sha]));
    const files = (await readdir(FOLDER)).filter((f) => /^\d{4}_\w+\.sql$/.test(f)).sort();
    const unknown = [...done.keys()].filter((n) => !files.includes(n));
    if (unknown.length) throw new Error(`This database was used by a newer version of Apex AP (${unknown.join(', ')}). Install that version or a later one.`);
    for (const name of files) {
      const text = await read(name);
      if (done.has(name)) {
        if (done.get(name) !== shaOf(text)) throw new Error(`${name} was changed after it was applied. Undo the change in the file and add a new file instead.`);
        continue;
      }
      await client.query('begin');
      try {
        await client.query(text);
        await client.query('insert into public.apex_migrations (name, sha) values ($1, $2)', [name, shaOf(text)]);
        await client.query('commit');
      } catch (err) {
        await client.query('rollback');
        throw new Error(`${name} failed and was undone: ${(err as Error).message}`, { cause: err });
      }
      say(`applied ${name}`);
      count += 1;
    }
  } finally {
    await client.end();
  }
  await prepareQueues(ownerUrl);
  return count;
}

/** The tables of the job queue belong to the owner too. The program only fills them. */
async function prepareQueues(ownerUrl: string): Promise<void> {
  const boss = new PgBoss({ connectionString: ownerUrl, schema: 'jobs', supervise: false, schedule: false, persistQueueStats: false, max: 2 });
  boss.on('error', () => {});
  await boss.start();
  const there = new Set((await boss.getQueues()).map((q) => q.name));
  for (const [name, options] of Object.entries(QUEUES)) await (there.has(name) ? boss.updateQueue(name, options) : boss.createQueue(name, options));
  for (const { queue, cron } of SCHEDULES) await boss.schedule(queue, cron, {}, { tz: 'UTC' });
  await boss.stop({ graceful: false });
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  await client.query(`grant usage on schema jobs to apex_app;
    grant select, insert, update, delete on all tables in schema jobs to apex_app;
    grant usage on all sequences in schema jobs to apex_app;
    grant execute on all functions in schema jobs to apex_app;`);
  await client.end();
}

/** Undoes the newest files. Data in the tables they made is lost. */
export async function undo(ownerUrl: string, steps: number, say: (line: string) => void = () => {}): Promise<void> {
  const client = await connect(ownerUrl);
  try {
    const { rows } = await client.query<{ name: string }>('select name from public.apex_migrations order by name desc limit $1', [steps]);
    for (const { name } of rows) {
      await client.query('begin');
      try {
        await client.query(await read(name.replace(/\.sql$/, '.down.sql')));
        await client.query('delete from public.apex_migrations where name = $1', [name]);
        await client.query('commit');
      } catch (err) {
        await client.query('rollback');
        throw err;
      }
      say(`undid ${name}`);
    }
  } finally {
    await client.end();
  }
}
