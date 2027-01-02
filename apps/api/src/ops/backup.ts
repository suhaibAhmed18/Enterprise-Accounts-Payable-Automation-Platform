import { type ChildProcess, spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open as openFile, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';
import type { Config } from '../core/config.js';
import { sha256 } from '../core/crypto.js';
import { FileStore } from '../core/files.js';
import { migrate } from '../core/migrate.js';
import type { Log } from '../core/tokens.js';
import { open, seal, sealedWith, sign, signed } from './seal-stream.js';

interface About {
  format: 1;
  at: string;
  migrations: string[];
  counts: Record<string, number>;
  audit: { seq: string; hash: string };
}
type Say = (line: string) => void;
const COUNTED = ['companies', 'users', 'suppliers', 'bank_accounts', 'orders', 'invoices', 'invoice_lines', 'problems', 'approvals', 'files', 'audit_log'];
const keysOf = (c: Config) => [c.MASTER_KEY, c.MASTER_KEY_OLD];

/** The password goes through the environment. On the command line every user of the computer could read it. */
function login(url: string, database?: string): NodeJS.ProcessEnv {
  const u = new URL(url);
  return { ...process.env, PGHOST: u.hostname, PGPORT: u.port || '5432', PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: database ?? decodeURIComponent(u.pathname.slice(1)), PGSSLMODE: u.searchParams.get('sslmode') ?? process.env.PGSSLMODE ?? 'prefer' };
}
const withDatabase = (url: string, name: string) => { const u = new URL(url); u.pathname = `/${name}`; return u.toString(); };
/** Waits for a program and passes on what it complained about. */
const ended = (p: ChildProcess, name: string) => {
  let said = '';
  p.stderr?.on('data', (d: Buffer) => { said = (said + d.toString()).slice(-2000); });
  return new Promise<void>((resolve, reject) => {
    p.on('error', (err) => reject(new Error(`${name} could not be started: ${err.message}. It belongs to PostgreSQL 18.`)));
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${name} failed: ${said.trim() || `code ${code}`}`))));
  });
};
async function client(url: string): Promise<pg.Client> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  return c;
}
const stampOf = (d: Date) => d.toISOString().slice(0, 19).replace(/:/g, '');
/** Whether this page is in the backup already, sealed with the key of today. After a change of the key each is written once more, or the old key would be needed for ever. */
async function isThere(file: string, master: string): Promise<boolean> {
  const handle = await openFile(file).catch(() => null);
  if (!handle) return false;
  try { return sealedWith((await handle.read(Buffer.alloc(12), 0, 12, 0)).buffer, master); } finally { await handle.close(); }
}

/** A whole file or none: it gets its name only when it is complete. */
async function write(file: string, source: AsyncIterable<Uint8Array>): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await pipeline(Readable.from(source), createWriteStream(`${file}.part`, { flush: true }));
  await rename(`${file}.part`, file);
}

/** Makes one backup: the whole database, and every page that is not in the backup yet. Pages never change, so each is kept once. */
export async function backup(config: Config, ownerUrl: string, dir: string, log: Log, say: Say = () => {}): Promise<{ name: string; bytes: number; files: number }> {
  const db = await client(ownerUrl);
  const store = new FileStore(config, log);
  const row = (await db.query<{ id: string }>("insert into app.backups (kind) values ('backup') returning id")).rows[0]!;
  try {
    // The counts and the copy look at the same moment, also while people go on working.
    await db.query('begin isolation level repeatable read read only');
    const snapshot = (await db.query<{ s: string }>('select pg_export_snapshot() as s')).rows[0]!.s;
    const counts: Record<string, number> = {};
    for (const t of COUNTED) counts[t] = Number((await db.query<{ n: string }>(`select count(*) as n from app.${t}`)).rows[0]!.n);
    const audit = (await db.query<{ seq: string; hash: string }>("select seq::text, encode(hash, 'hex') as hash from app.audit_head")).rows[0]!;
    const migrations = (await db.query<{ name: string }>('select name from public.apex_migrations order by name')).rows.map((r) => r.name);
    const now = new Date();
    const name = `db-${stampOf(now)}`;
    const dump = spawn('pg_dump', ['--format=custom', `--snapshot=${snapshot}`, '--no-password'], { env: login(ownerUrl), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    await Promise.all([ended(dump, 'pg_dump'), write(path.join(dir, `${name}.apexbk`), seal(dump.stdout, config.MASTER_KEY))]);
    // Read inside the same moment, so every page that the copy of the database names is copied too.
    let after = '00000000-0000-0000-0000-000000000000';
    let files = 0;
    let bytes = (await stat(path.join(dir, `${name}.apexbk`))).size;
    for (;;) {
      const { rows } = await db.query<{ id: string; place: string; key: Buffer | null; sha256: Buffer }>('select id, place, key, sha256 from app.files where id > $1 order by id limit 1000', [after]);
      if (!rows.length) break;
      for (const f of rows) {
        const to = path.join(dir, 'files', ...`${f.place}.apexbk`.split('/'));
        if (await isThere(to, config.MASTER_KEY)) continue;
        const content = await store.get(f);
        await write(to, seal(Readable.from([content]), config.MASTER_KEY));
        files += 1;
        bytes += content.length;
      }
      after = rows.at(-1)!.id;
    }
    await db.query('commit');
    // Written last: a backup without a description is not finished.
    const about = JSON.stringify({ format: 1, at: now.toISOString(), migrations, counts, audit } satisfies About, null, 2);
    await writeFile(path.join(dir, `${name}.json`), JSON.stringify({ about, signature: sign(about, config.MASTER_KEY) }), { flush: true });
    await db.query("update app.backups set ended_at = now(), good = true, bytes = $2, note = $3 where id = $1", [row.id, bytes, `${files} new files`]);
    say(`backup ${name} is complete, with ${counts.invoices} invoices and ${files} new files`);
    return { name, bytes, files };
  } catch (err) {
    await db.query('rollback').catch(() => {});
    await db.query('update app.backups set ended_at = now(), good = false, note = $2 where id = $1', [row.id, (err as Error).message.slice(0, 1000)]).catch(() => {});
    throw err;
  } finally {
    await db.end();
  }
}

/** All finished backups, the newest first. */
export async function backupsIn(dir: string): Promise<string[]> {
  return (await readdir(dir).catch(() => [])).filter((f) => /^db-[\dT-]+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort().reverse();
}
async function aboutOf(config: Config, dir: string, name: string): Promise<About> {
  const { about, signature } = JSON.parse(await readFile(path.join(dir, `${name}.json`), 'utf8')) as { about: string; signature: string };
  if (!signed(about, signature, keysOf(config))) throw new Error('The description of this backup was changed, or it was made with another MASTER_KEY.');
  return JSON.parse(about) as About;
}
const dumpOf = (config: Config, dir: string, name: string) => open(createReadStream(path.join(dir, `${name}.apexbk`)), keysOf(config));
async function load(config: Config, ownerUrl: string, dir: string, name: string): Promise<void> {
  const restore = spawn('pg_restore', ['--exit-on-error', '--no-owner', '--no-password', `--dbname=${decodeURIComponent(new URL(ownerUrl).pathname.slice(1))}`], { env: login(ownerUrl), stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true });
  const done = ended(restore, 'pg_restore');
  // When it stops early, its own words say more than a broken pipe.
  await Promise.all([done, pipeline(Readable.from(dumpOf(config, dir, name)), restore.stdin).catch(async (err: NodeJS.ErrnoException) => { if (err.code !== 'EPIPE' && err.code !== 'EOF') { restore.kill(); throw err; } await done; })]);
}
/** Compares a restored database with what the backup said about itself. */
async function compare(db: pg.Client, about: About): Promise<void> {
  for (const [t, n] of Object.entries(about.counts)) {
    const now = Number((await db.query<{ n: string }>(`select count(*) as n from app.${pg.escapeIdentifier(t)}`)).rows[0]!.n);
    if (now !== n) throw new Error(`The backup has ${now} rows in ${t}, but it should have ${n}.`);
  }
  const bad = (await db.query<{ bad_seq: string; problem: string }>('select * from app.audit_check(1)')).rows[0];
  if (bad) throw new Error(`The audit trail in the backup is broken: entry ${bad.bad_seq} is ${bad.problem}.`);
  const head = (await db.query<{ hash: string }>("select encode(hash, 'hex') as hash from app.audit_head")).rows[0]!;
  if (head.hash !== about.audit.hash) throw new Error('The audit trail in the backup does not end where it should.');
}
async function pageFrom(config: Config, dir: string, place: string, sha: Buffer): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const p of open(createReadStream(path.join(dir, 'files', ...`${place}.apexbk`.split('/'))), keysOf(config))) parts.push(p);
  const content = Buffer.concat(parts);
  if (!sha256(content).equals(sha)) throw new Error(`The file ${place} in the backup is not what was uploaded.`);
  return content;
}

/** PostgreSQL may just be tidying the database. A moment later it lets go of it. */
async function drop(db: pg.Client, name: string): Promise<void> {
  for (let i = 1; ; i += 1) {
    try { await db.query(`drop database if exists ${pg.escapeIdentifier(name)}`); return; } catch (err) { if (i >= 10) throw err; await new Promise((r) => setTimeout(r, 1000)); }
  }
}

/** Really restores the newest backup, into a database that is thrown away afterwards. A backup that nobody ever restored is a hope. */
export async function check(config: Config, ownerUrl: string, dir: string, say: Say = () => {}): Promise<void> {
  const db = await client(ownerUrl);
  const row = (await db.query<{ id: string }>("insert into app.backups (kind) values ('check') returning id")).rows[0]!;
  const temp = `apex_check_${Date.now()}`;
  try {
    const [name] = await backupsIn(dir);
    if (!name) throw new Error('There is no backup yet.');
    const about = await aboutOf(config, dir, name);
    // What an interrupted check left behind.
    for (const { datname } of (await db.query<{ datname: string }>("select datname from pg_database where datname like 'apex\\_check\\_%'")).rows) await drop(db, datname);
    await db.query(`create database ${temp}`);
    await load(config, withDatabase(ownerUrl, temp), dir, name);
    const copy = await client(withDatabase(ownerUrl, temp));
    try {
      await compare(copy, about);
      const { rows } = await copy.query<{ place: string; sha256: Buffer }>('select place, sha256 from app.files order by random() limit 50');
      for (const f of rows) await pageFrom(config, dir, f.place, f.sha256);
      const note = `${name} was restored and compared, with ${rows.length} files`;
      await db.query('update app.backups set ended_at = now(), good = true, note = $2 where id = $1', [row.id, note]);
      say(note);
    } finally {
      await copy.end();
    }
  } catch (err) {
    await db.query('update app.backups set ended_at = now(), good = false, note = $2 where id = $1', [row.id, (err as Error).message.slice(0, 1000)]).catch(() => {});
    throw err;
  } finally {
    await drop(db, temp).catch((err: Error) => say(`${temp} could not be removed: ${err.message}`));
    await db.end();
  }
}

/** Brings everything back into an empty database. It never writes over one that holds data. */
export async function restore(config: Config, ownerUrl: string, dir: string, which: string | undefined, log: Log, say: Say = () => {}): Promise<void> {
  const name = which ?? (await backupsIn(dir))[0];
  if (!name || !/^db-[\dT-]+$/.test(name)) throw new Error(`There is no such backup. These are there:\n  ${(await backupsIn(dir)).join('\n  ') || 'none'}`);
  const about = await aboutOf(config, dir, name);
  const db = await client(ownerUrl);
  try {
    if ((await db.query("select 1 from pg_namespace where nspname in ('app', 'jobs')")).rowCount) throw new Error('This database is not empty. Restore into a new one, so that nothing is lost by mistake. The installation guide shows how.');
    say(`restoring ${name} from ${about.at}`);
    await load(config, ownerUrl, dir, name);
    await compare(db, about);
    // The backup may be from an older version.
    await migrate(ownerUrl, say);
    say('the database is back and complete, now the files');
    const store = new FileStore(config, log);
    let after = '00000000-0000-0000-0000-000000000000';
    let files = 0;
    for (;;) {
      const { rows } = await db.query<{ id: string; place: string; key: Buffer | null; sha256: Buffer }>('select id, place, key, sha256 from app.files where id > $1 order by id limit 1000', [after]);
      if (!rows.length) break;
      for (const f of rows) {
        const there = await store.get(f).then(() => true, () => false);
        if (there) continue;
        await store.put(f, await pageFrom(config, dir, f.place, f.sha256));
        files += 1;
      }
      after = rows.at(-1)!.id;
    }
    say(`done: ${about.counts.invoices} invoices, ${files} files brought back`);
  } finally {
    await db.end();
  }
}

/** Keeps every day for two weeks, then one a week for two months, then one a month for a year. */
export function tooOld(names: string[], now: Date): string[] {
  const keep = new Set<string>();
  const seen = new Set<string>();
  const sorted = [...names].sort().reverse();
  if (sorted[0]) keep.add(sorted[0]);
  for (const name of sorted) {
    const day = name.slice(3, 13);
    const age = (now.getTime() - new Date(`${day}T00:00:00Z`).getTime()) / 86_400_000;
    const week = Math.floor(new Date(`${day}T00:00:00Z`).getTime() / 86_400_000 / 7);
    const slot = age < 15 ? name : age < 63 ? `week ${week}` : age < 370 ? day.slice(0, 7) : null;
    if (slot && !seen.has(slot)) { seen.add(slot); keep.add(name); }
  }
  return sorted.filter((n) => !keep.has(n));
}
/** Pages of deleted invoices leave the backup once every copy of the database in it is younger than their end. */
async function pruneFiles(ownerUrl: string, dir: string, say: Say): Promise<void> {
  const oldest = (await backupsIn(dir)).at(-1);
  if (!oldest) return;
  const [, day, h, m, sec] = /^db-(.{10})T(..)(..)(..)$/.exec(oldest)!;
  const db = await client(ownerUrl);
  try {
    // A day more, because a copy shows the moment when it began and not the one in its name.
    const { rows } = await db.query<{ place: string }>("select place from app.gone_files where not stored and gone_at < $1::timestamptz - interval '1 day'", [`${day}T${h}:${m}:${sec}Z`]);
    for (const { place } of rows) {
      await rm(path.join(dir, 'files', ...`${place}.apexbk`.split('/')), { force: true });
      await db.query('delete from app.gone_files where place = $1', [place]);
    }
    if (rows.length) say(`removed ${rows.length} pages of deleted invoices from the backup`);
  } finally {
    await db.end();
  }
}
export async function prune(ownerUrl: string, dir: string, say: Say = () => {}): Promise<void> {
  for (const name of tooOld(await backupsIn(dir), new Date())) {
    // First the description: without it the rest does not count as a backup.
    await rm(path.join(dir, `${name}.json`), { force: true });
    await rm(path.join(dir, `${name}.apexbk`), { force: true });
    say(`removed the old backup ${name}`);
  }
  await pruneFiles(ownerUrl, dir, say);
}

/** The next of these hours, in UTC. */
export function nextTime(hours: number[], now: Date): Date {
  return hours.flatMap((h) => [0, 1].map((d) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + d, h)))).filter((t) => t > now).sort((a, b) => a.getTime() - b.getTime())[0]!;
}
/** Runs for ever: a backup every night or more often, and a real restore every Sunday. */
export async function everyNight(config: Config, ownerUrl: string, dir: string, hours: number[], log: Log, signal: AbortSignal): Promise<void> {
  const say = (line: string) => log.info(line);
  for (;;) {
    const next = nextTime(hours, new Date());
    log.info({ next: next.toISOString() }, 'waiting for the next backup');
    while (Date.now() < next.getTime() && !signal.aborted) await new Promise((r) => { const t = setTimeout(r, Math.min(60_000, next.getTime() - Date.now())); signal.addEventListener('abort', () => { clearTimeout(t); r(undefined); }, { once: true }); });
    if (signal.aborted) return;
    try {
      await backup(config, ownerUrl, dir, log, say);
      await prune(ownerUrl, dir, say);
      if (next.getUTCDay() === 0 && next.getUTCHours() === Math.min(...hours)) await check(config, ownerUrl, dir, say);
    } catch (err) {
      log.error({ err: (err as Error).message }, 'the backup failed');
    }
  }
}
