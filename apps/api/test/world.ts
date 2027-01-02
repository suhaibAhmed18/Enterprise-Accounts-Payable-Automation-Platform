import { randomBytes, randomInt } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Grant, Role } from '@apex/shared';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import pg from 'pg';
import { pino } from 'pino';
import { afterAll } from 'vitest';
import { buildApp } from '../src/app.js';
import { type Config, readConfig } from '../src/core/config.js';
import { Database } from '../src/core/db.js';
import { Jobs, type QueueName } from '../src/core/jobs.js';
import { codeAt, stepNow } from '../src/modules/auth/codes.js';
import { hashPassword } from '../src/modules/auth/passwords.js';
import type { Reader } from '../src/modules/invoices/reading.js';
import { Worker } from '../src/worker.js';
import { PREFIX, urlOf } from './setup.js';

/** Reads what a test wrote into the file, so that every test knows exactly what stands on the page. */
export const fakeReader: Reader = {
  async read(bytes) {
    const text = Buffer.from(bytes).toString().slice(5);
    if (text.startsWith('damaged')) throw Object.assign(new Error('This file is damaged and cannot be opened.'), { code: 'damaged' });
    const { confidence = {}, engine = 'text', lines, ...all } = JSON.parse(text);
    const fields = Object.fromEntries(Object.entries(all).filter(([, v]) => v !== null && v !== ''));
    return {
      engine, pages: 1, words: [], problems: [],
      fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, { value: String(v), confidence: confidence[k] ?? 0.97, box: { page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.02 } }])),
      lines: (lines ?? []).map(([description, quantity, unitPrice, amount, itemNumber]: string[]) => ({ description, quantity, unitPrice, amount: amount ?? (Number(quantity) * Number(unitPrice)).toFixed(2), itemNumber, confidence: confidence.lines ?? 0.95 })),
    };
  },
  learn: (_reading, corrected, before) => ({ ...(before as object), ...corrected }),
};
export const page = (content: object | string) => Buffer.from(`%PDF-${typeof content === 'string' ? content : JSON.stringify(content)}`);

export const PASSWORD = 'green ladder river stone';
let hashed: Promise<string>;

export interface Answer<T = any> {
  status: number;
  body: T;
  headers: Record<string, unknown>;
}

/** A browser of one person. Keeps the cookie. */
export class Client {
  cookie = '';
  id = '';
  name = '';
  email = '';
  ip = `10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
  constructor(private readonly app: NestFastifyApplication) {}

  async send<T = any>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Answer<T>> {
    const isForm = body instanceof Buffer;
    const res = await this.app.inject({
      method: method as 'GET',
      // As in an installation: a proxy in front says who it is, and a visitor can write something in front of that.
      remoteAddress: '172.18.0.5',
      url: url.startsWith('/') ? url : `/api/${url}`,
      payload: body as object,
      headers: { 'x-forwarded-for': `203.0.113.66, ${this.ip}`, 'x-apex': '1', origin: 'http://localhost:4620', ...(this.cookie ? { cookie: this.cookie } : {}), ...(isForm ? {} : {}), ...headers },
    });
    const set = res.headers['set-cookie'];
    for (const c of Array.isArray(set) ? set : set ? [set] : []) this.cookie = c.split(';')[0]!.endsWith('=') ? '' : c.split(';')[0]!;
    const type = String(res.headers['content-type'] ?? '');
    return { status: res.statusCode, body: (type.includes('json') ? res.json() : res.rawPayload) as T, headers: res.headers };
  }
  /** Fails the test when the answer is not a good one. */
  async ok<T = any>(method: string, url: string, body?: unknown): Promise<T> {
    const r = await this.send<T>(method, url, body);
    if (r.status >= 300) throw new Error(`${method} ${url} answered ${r.status}: ${JSON.stringify(r.body)}`);
    return r.body;
  }
  async upload(companyId: string | { companyId: string; byPage: true }, ...files: { name?: string; content: object | string | Buffer }[]): Promise<{ name: string; id?: string; error?: string }[]> {
    const b = '----apex';
    const body = Buffer.concat([
      Buffer.from(`--${b}\r\ncontent-disposition: form-data; name="companyId"\r\n\r\n${typeof companyId === 'string' ? companyId : companyId.companyId}\r\n${typeof companyId === 'string' ? '' : `--${b}\r\ncontent-disposition: form-data; name="byPage"\r\n\r\ntrue\r\n`}`),
      ...files.flatMap((f, i) => [Buffer.from(`--${b}\r\ncontent-disposition: form-data; name="file"; filename="${f.name ?? `invoice-${i}.pdf`}"\r\ncontent-type: application/pdf\r\n\r\n`), f.content instanceof Buffer ? f.content : page(f.content), Buffer.from('\r\n')]),
      Buffer.from(`--${b}--\r\n`),
    ]);
    const r = await this.send('POST', 'invoices/upload', body, { 'content-type': `multipart/form-data; boundary=${b}` });
    if (r.status >= 300) throw new Error(`upload answered ${r.status}: ${JSON.stringify(r.body)}`);
    return r.body.files;
  }
  get = <T = any>(url: string) => this.ok<T>('GET', url);
  post = <T = any>(url: string, body: unknown = {}) => this.ok<T>('POST', url, body);
  put = <T = any>(url: string, body: unknown = {}) => this.ok<T>('PUT', url, body);
  delete = <T = any>(url: string) => this.ok<T>('DELETE', url);
}

export interface World {
  app: NestFastifyApplication;
  config: Config;
  db: Database['k'];
  /** As the owner of the database, for looking at things the program may not touch. */
  owner: pg.Client;
  visitor(): Client;
  person(name: string, grants: (Role | Grant)[], more?: Record<string, unknown>): Promise<Client>;
  company(name: string, more?: Record<string, unknown>): Promise<string>;
  /** Runs everything that waits in the background. */
  drain(): Promise<void>;
  mailTo(address: string): Promise<{ subject: string; body: string; link?: string }>;
  codeFor(secret: string, ahead?: number): string;
}

export async function startWorld(env: Record<string, string> = {}): Promise<World> {
  const name = `${PREFIX}_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client(urlOf('postgres', 'postgres'));
  await admin.connect();
  for (let i = 0; ; i += 1) {
    // Only one copy of a template can be made at a time.
    try { await admin.query(`create database ${name} template ${PREFIX}_template owner apex_owner`); break; } catch (err) { if (i > 100) throw err; await new Promise((r) => setTimeout(r, 60 + Math.random() * 100)); }
  }
  const config = readConfig({
    NODE_ENV: 'test', APP_URL: 'http://localhost:4620', DATABASE_URL: urlOf('apex_app', name), DATABASE_POOL: '8', PROXIES: '1', MASTER_KEY: randomBytes(32).toString('base64'),
    FILES_DIR: mkdtempSync(path.join(tmpdir(), 'apex-')), LOG_LEVEL: 'silent', ...env,
  });
  const app = await buildApp(config, pino({ level: process.env.TEST_LOG ?? 'silent' }), { reader: fakeReader });
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  await app.get(Jobs).start(false);
  const owner = new pg.Client(urlOf('apex_owner', name));
  await owner.connect();
  const db = app.get(Database).k;
  let n = 0;

  const world: World = {
    app, config, db, owner,
    visitor: () => new Client(app),
    async person(fullName, grants, more = {}) {
      hashed ??= hashPassword(PASSWORD);
      const email = `${fullName.toLowerCase().replace(/\W+/g, '.')}.${(n += 1)}@northfield.test`;
      const { id } = await db.insertInto('users').values({ name: fullName, email, passwordHash: await hashed, ...more }).returning('id').executeTakeFirstOrThrow();
      if (grants.length) await db.insertInto('grants').values(grants.map((g) => ({ userId: id, ...(typeof g === 'string' ? { role: g, companyId: null } : g) }))).execute();
      const c = new Client(app);
      await c.post('auth/sign-in', { email, password: PASSWORD });
      return Object.assign(c, { id, name: fullName, email });
    },
    async company(companyName, more = {}) {
      const code = `C${(n += 1)}`;
      const row = await db.insertInto('companies').values({ name: companyName, code, taxRate: '6', orderNeededAbove: '2500', ...more }).returning('id').executeTakeFirstOrThrow();
      return row.id;
    },
    async drain() {
      const worker = app.get(Worker);
      const { boss } = app.get(Jobs);
      for (let round = 0; round < 50; round += 1) {
        let did = 0;
        for (const queue of Object.keys(worker.handlers) as QueueName[]) {
          for (const job of await boss.fetch<object>(queue, { batchSize: 50, includeMetadata: true, ignoreStartAfter: false } as never)) {
            did += 1;
            try { await worker.handle(queue, job as never); await boss.complete(queue, job.id); } catch (err) { await boss.fail(queue, job.id, { message: (err as Error).message }); }
          }
        }
        if (!did) return;
      }
      throw new Error('The background work never ends.');
    },
    async mailTo(address) {
      const mail = await db.selectFrom('mails').selectAll().where('toAddress', '=', address).orderBy('createdAt', 'desc').orderBy('id', 'desc').executeTakeFirst();
      if (!mail) throw new Error(`No mail to ${address}`);
      return { subject: mail.subject, body: mail.body, link: /https?:\S+/.exec(mail.body)?.[0] };
    },
    codeFor: (secret, ahead = 0) => codeAt(secret, stepNow() + ahead),
  };
  afterAll(async () => {
    await app.close();
    await owner.end();
    await admin.query(`drop database if exists ${name} with (force)`);
    await admin.end();
  });
  return world;
}
