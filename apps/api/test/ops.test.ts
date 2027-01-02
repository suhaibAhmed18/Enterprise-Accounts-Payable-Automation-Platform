// Backups that are really restored, and a change of the key.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { pino } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Config } from '../src/core/config.js';
import { Vault } from '../src/core/crypto.js';
import { FileStore } from '../src/core/files.js';
import { undo } from '../src/core/migrate.js';
import { DigestService } from '../src/modules/invoices/digest.js';
import { AuditService } from '../src/modules/audit/audit.controller.js';
import { backup, backupsIn, check, nextTime, restore, tooOld } from '../src/ops/backup.js';
import { rotate } from '../src/ops/rotate.js';
import { open, seal, sign } from '../src/ops/seal-stream.js';
import { northfield, type Scene } from './scene.js';
import { PREFIX, urlOf } from './setup.js';

const log = pino({ level: 'silent' });
const folder = () => mkdtempSync(path.join(tmpdir(), 'apex-backup-'));
const all = async (s: AsyncIterable<Uint8Array>) => { const out: Uint8Array[] = []; for await (const x of s) out.push(x); return Buffer.concat(out); };
const from = async function* (b: Uint8Array, size = 70_001) { for (let i = 0; i < b.length || i === 0; i += size) yield b.subarray(i, i + size); };

describe('the format of a backup', () => {
  const key = randomBytes(32).toString('base64');
  it('brings back every byte, whatever the size', async () => {
    for (const size of [0, 1, 1024 * 1024 - 1, 1024 * 1024, 1024 * 1024 + 1, 3_500_000]) {
      const plain = randomBytes(size);
      expect(Buffer.compare(await all(open(from(await all(seal(from(plain), key))), [key])), plain), String(size)).toBe(0);
    }
  });
  it('notices every change', async () => {
    const sealed = await all(seal(from(randomBytes(2_500_000)), key));
    const at = (n: number) => { const b = Buffer.from(sealed); b[n]! ^= 1; return b; };
    for (const n of [0, 9, 20, 30, 32, 40, 1_100_000, sealed.length - 1]) await expect(all(open(from(at(n)), [key])), String(n)).rejects.toThrow();
    await expect(all(open(from(sealed.subarray(0, sealed.length - 400_000)), [key]))).rejects.toThrow('not complete');
    // A whole piece is missing at the end, so nothing is cut in two.
    await expect(all(open(from(sealed.subarray(0, 28 + 2 * (21 + 1024 * 1024))), [key]))).rejects.toThrow('not complete');
    await expect(all(open(from(Buffer.concat([sealed, sealed.subarray(28)])), [key]))).rejects.toThrow();
    await expect(all(open(from(sealed), [randomBytes(32).toString('base64')]))).rejects.toThrow('another MASTER_KEY');
  });
  it('knows when the next one is due', () => {
    expect(nextTime([7], new Date('2027-01-02T06:59:59Z')).toISOString()).toBe('2027-01-02T07:00:00.000Z');
    expect(nextTime([7, 19], new Date('2027-01-02T07:00:00Z')).toISOString()).toBe('2027-01-02T19:00:00.000Z');
    expect(nextTime([7, 19], new Date('2026-12-31T19:30:00Z')).toISOString()).toBe('2027-01-01T07:00:00.000Z');
  });
  it('keeps days, then weeks, then months', () => {
    const names = Array.from({ length: 500 }, (_, i) => `db-${new Date(Date.UTC(2027, 0, 2) - i * 86_400_000).toISOString().slice(0, 10)}T070000`);
    const gone = tooOld(names, new Date('2027-01-02T08:00:00Z'));
    const kept = names.filter((n) => !gone.includes(n));
    expect(kept.slice(0, 15)).toEqual(names.slice(0, 15));
    expect(kept.length).toBeGreaterThan(28);
    expect(kept.length).toBeLessThan(40);
    expect(tooOld([names[499]!], new Date('2027-01-02T08:00:00Z'))).toEqual([]);
  });
});

describe('with real data', () => {
  let s: Scene;
  let dir: string;
  let owner: string;
  const made: string[] = [];
  beforeAll(async () => {
    s = await northfield();
    await s.rules(s.simple);
    const bank = { routingNumber: '072000326', accountNumber: '4400123318' };
    for (const n of ['A-1', 'A-2']) await s.add({ ...s.good, number: n, ...(n === 'A-2' ? bank : {}) });
    await s.marcus.put(`suppliers/${s.cascade}`, { name: 'Cascade Rack & Shelving', email: 'billing@cascade.test', taxId: '34-5551201' });
    await s.w.app.get(AuditService).mark();
    dir = folder();
    owner = urlOf('apex_owner', new URL(s.w.config.DATABASE_URL).pathname.slice(1));
  });
  const fresh = async () => {
    const name = `${PREFIX}_${randomBytes(6).toString('hex')}`;
    const c = new pg.Client(urlOf('postgres', 'postgres'));
    await c.connect();
    await c.query(`create database ${name} owner apex_owner`);
    await c.end();
    made.push(name);
    return urlOf('apex_owner', name);
  };
  afterAll(async () => {
    const c = new pg.Client(urlOf('postgres', 'postgres'));
    await c.connect();
    for (const name of made) await c.query(`drop database if exists ${name} with (force)`);
    await c.end();
  });

  it('copies everything once, and only new pages the next time', async () => {
    expect((await backup(s.w.config, owner, dir, log)).files).toBe(2);
    await s.add({ ...s.good, number: 'A-3', total: '10.00', lines: [['x', '1', '10.00']] });
    await new Promise((r) => setTimeout(r, 1100));
    expect((await backup(s.w.config, owner, dir, log)).files).toBe(1);
    expect(await backupsIn(dir)).toHaveLength(2);
    // Nobody who finds the folder can read a name in it.
    const text = Buffer.concat(readdirSync(dir).filter((f) => f.endsWith('.apexbk')).map((f) => readFileSync(path.join(dir, f)))).toString('latin1');
    expect(text).not.toContain('PGDMP');
    await check(s.w.config, owner, dir);
    const rows = (await s.w.owner.query('select kind, good, note from app.backups order by started_at')).rows;
    expect(rows.map((r) => [r.kind, r.good])).toEqual([['backup', true], ['backup', true], ['check', true]]);
    expect((await s.w.owner.query("select 1 from pg_database where datname like 'apex_check%'")).rowCount).toBe(0);
  }, 60_000);
  it('comes back in an empty installation, with every page and a whole audit trail', async () => {
    const url = await fresh();
    const config: Config = { ...s.w.config, FILES_DIR: folder() };
    await restore(config, url, dir, undefined, log);
    const db = new pg.Client(url);
    await db.connect();
    const count = async (c: pg.Client) => (await c.query('select (select count(*) from app.invoices) as i, (select count(*) from app.audit_log) as a, (select encode(hash, \'hex\') from app.audit_head) as h')).rows[0];
    expect(await count(db)).toEqual(await count(s.w.owner));
    // The program can work with it at once: its rights came back too.
    const app = new pg.Client(url.replace('apex_owner', 'apex_app'));
    await app.connect();
    expect((await app.query('select number from app.invoices order by number')).rows.map((r) => r.number)).toEqual(['A-1', 'A-2', 'A-3']);
    await expect(app.query('delete from app.audit_log')).rejects.toThrow('permission denied');
    await app.end();
    // The folder only holds what nobody can read without the database and the key.
    const kept = (await db.query('select place, key, sha256 from app.files limit 1')).rows[0];
    expect(readFileSync(path.join(config.FILES_DIR!, kept.place)).includes('%PDF-')).toBe(false);
    expect((await new FileStore(config, log).get(kept)).subarray(0, 5).toString()).toBe('%PDF-');
    await db.end();
    await expect(restore(config, url, dir, undefined, log)).rejects.toThrow('not empty');
  });
  it('is refused when somebody changed it, and the product shows that', async () => {
    const [name] = await backupsIn(dir);
    const file = path.join(dir, `${name}.json`);
    const good = readFileSync(file, 'utf8');
    writeFileSync(file, good.replace(/invoices\\": \d+/, 'invoices\\": 99'));
    await expect(check(s.w.config, owner, dir)).rejects.toThrow('was changed');
    writeFileSync(file, good);
    const dump = path.join(dir, `${name}.apexbk`);
    renameSync(dump, `${dump}.away`);
    await expect(check(s.w.config, owner, dir)).rejects.toThrow();
    renameSync(`${dump}.away`, dump);
    await expect(check({ ...s.w.config, MASTER_KEY: randomBytes(32).toString('base64') }, owner, dir)).rejects.toThrow('another MASTER_KEY');
    expect((await s.w.owner.query("select good, note from app.backups where kind = 'check' order by started_at desc limit 1")).rows[0]).toMatchObject({ good: false });
  });
  it('tells administrators in the product and by mail when it stops working', async () => {
    const admin = await s.w.person('Backup Admin', ['admin']);
    expect((await s.marcus.send('GET', 'settings/backups')).status).toBe(403);
    expect(await admin.get('settings/backups')).toMatchObject({ late: false, good: { good: true }, check: { good: false } });
    await s.w.app.get(DigestService).send();
    expect(await s.w.mailTo(admin.email)).toMatchObject({ subject: 'A backup of Apex AP could not be restored' });
    await s.w.owner.query("update app.backups set started_at = started_at - interval '3 days'");
    expect((await admin.get('settings/backups')).late).toBe(true);
    await s.w.app.get(DigestService).send();
    expect(await s.w.mailTo(admin.email)).toMatchObject({ subject: 'Apex AP was not backed up' });
  });
  it('notices when a page in the storage is damaged', async () => {
    const { place } = (await s.w.owner.query('select place from app.files limit 1')).rows[0];
    const at = path.join(s.w.config.FILES_DIR!, place);
    const right = readFileSync(at);
    writeFileSync(at, 'something else');
    const other = folder();
    await expect(backup(s.w.config, owner, other, log)).rejects.toThrow('damaged in the storage');
    expect(await backupsIn(other)).toEqual([]);
    writeFileSync(at, right);
    rmSync(other, { recursive: true });
  });

  it('comes back from a version before this one', async () => {
    // As it was before files had keys of their own.
    const url = await fresh();
    const was: Config = { ...s.w.config, FILES_DIR: folder() };
    await restore(was, url, dir, undefined, log);
    const db = new pg.Client(url);
    await db.connect();
    const store = new FileStore(was, log);
    const files = (await db.query('select place, key, sha256 from app.files')).rows;
    const older = folder();
    for (const f of files) {
      const to = path.join(older, 'files', `${f.place}.apexbk`);
      mkdirSync(path.dirname(to), { recursive: true });
      writeFileSync(to, await all(seal(from(await store.get(f)), was.MASTER_KEY)));
    }
    await db.query('update app.files set key = null');
    await undo(url, Number((await db.query("select count(*) as n from public.apex_migrations where name >= '0011'")).rows[0].n));
    expect((await db.query("select 1 from information_schema.columns where table_name = 'files' and column_name = 'key'")).rowCount).toBe(0);
    const head = (await db.query("select seq::text, encode(hash, 'hex') as hash from app.audit_head")).rows[0];
    const count = async (t: string) => Number((await db.query(`select count(*) as n from app.${t}`)).rows[0].n);
    const about = JSON.stringify({ format: 1, at: '2026-12-01T07:00:00.000Z', migrations: [], counts: { invoices: await count('invoices'), files: files.length }, audit: head });
    await db.end();
    const dump = execFileSync('pg_dump', ['--format=custom', `--dbname=${url}`], { maxBuffer: 1e9, windowsHide: true });
    writeFileSync(path.join(older, 'db-2026-12-01T070000.apexbk'), await all(seal(from(dump), was.MASTER_KEY)));
    writeFileSync(path.join(older, 'db-2026-12-01T070000.json'), JSON.stringify({ about, signature: sign(about, was.MASTER_KEY) }));
    const now = { ...was, FILES_DIR: folder() };
    const to = await fresh();
    await restore(now, to, older, undefined, log);
    const back = new pg.Client(to);
    await back.connect();
    const one = (await back.query('select place, key, sha256 from app.files limit 1')).rows[0];
    expect((await new FileStore(now, log).get(one)).subarray(0, 5).toString()).toBe('%PDF-');
    await back.end();
  });

  it('moves every secret to a new key, and goes on working', async () => {
    const url = await fresh();
    const old = { ...s.w.config, FILES_DIR: folder() };
    await restore(old, url, dir, undefined, log);
    const next: Config = { ...old, MASTER_KEY: randomBytes(32).toString('base64'), MASTER_KEY_OLD: old.MASTER_KEY };
    await rotate(next, url, () => {});
    const vault = new Vault({ MASTER_KEY: next.MASTER_KEY });
    const db = new pg.Client(url);
    await db.connect();
    const supplier = (await db.query('select id, tax_id, tax_id_mac from app.suppliers where tax_id is not null')).rows[0];
    expect(vault.open(supplier.tax_id, `supplier-tax ${supplier.id}`)).toBe('34-5551201');
    expect(vault.mac('34-5551201', 'tax-id').equals(supplier.tax_id_mac)).toBe(true);
    const invoice = (await db.query('select id, bank_account, bank_mac from app.invoices where bank_account is not null')).rows[0];
    expect(vault.open(invoice.bank_account, `invoice-bank ${invoice.id}`)).toBe('4400123318');
    expect(vault.mac('072000326 4400123318', 'bank').equals(invoice.bank_mac)).toBe(true);
    const page = (await db.query('select place, key, sha256 from app.files limit 1')).rows[0];
    expect((await new FileStore({ ...next, MASTER_KEY_OLD: undefined }, log).get(page)).subarray(0, 5).toString()).toBe('%PDF-');
    const mark = (await db.query('select seq::int, hash, signature from app.audit_marks')).rows[0];
    expect(vault.signAudit(mark.seq, mark.hash).equals(mark.signature)).toBe(true);
    await expect(db.query('update app.audit_marks set seq = 0')).rejects.toThrow('cannot be changed');
    // Started again, for example because somebody was not sure: nothing happens, and recovery codes that were made since then stay.
    const user = (await db.query('select id from app.users limit 1')).rows[0].id;
    await db.query("insert into app.recovery_codes (user_id, code_hash) values ($1, 'x')", [user]);
    const said: string[] = [];
    await rotate(next, url, (l) => said.push(l));
    expect(said.join()).toContain('Nothing had to be changed');
    expect((await db.query('select 1 from app.recovery_codes')).rowCount).toBe(1);
    // The next backup writes every page once more, so that from then on the new key is enough.
    const after = folder();
    cpSync(dir, after, { recursive: true });
    const alone: Config = { ...next, MASTER_KEY_OLD: undefined };
    await new Promise((r) => setTimeout(r, 1100));
    await backup(alone, url, after, log);
    const again = await fresh();
    await restore({ ...alone, FILES_DIR: folder() }, again, after, undefined, log);
    expect((await db.query('select * from app.audit_check(1)')).rowCount).toBe(0);
    // A second time there is nothing left that the old key opens.
    await expect(rotate({ ...next, MASTER_KEY: randomBytes(32).toString('base64'), MASTER_KEY_OLD: old.MASTER_KEY }, url, () => {})).rejects.toThrow();
    await db.end();
  });
  it('knows every column that holds something encrypted', async () => {
    const columns = (await s.w.owner.query("select table_name || '.' || column_name as c from information_schema.columns where table_schema = 'app' and data_type = 'bytea' order by 1")).rows.map((r) => r.c);
    expect(columns).toMatchInlineSnapshot(`
      [
        "api_answers.request_hash",
        "api_keys.key_hash",
        "audit_head.hash",
        "audit_log.hash",
        "audit_log.prev",
        "audit_marks.hash",
        "audit_marks.signature",
        "bank_accounts.account",
        "bank_accounts.mac",
        "bank_accounts.routing",
        "bank_changes.account",
        "bank_changes.mac",
        "bank_changes.routing",
        "connections.secret",
        "files.key",
        "files.sha256",
        "invoices.bank_account",
        "invoices.bank_mac",
        "invoices.bank_routing",
        "mail_tokens.token_hash",
        "mailboxes.secret",
        "recovery_codes.code_hash",
        "saml_assertions.key_hash",
        "sessions.token_hash",
        "sign_in_attempts.answer",
        "sign_in_attempts.browser_hash",
        "sign_in_attempts.sealed",
        "sign_in_attempts.state_hash",
        "sign_in_providers.secret",
        "suppliers.tax_id",
        "suppliers.tax_id_mac",
        "users.codes_secret",
      ]
    `);
  });
});
