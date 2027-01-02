// The holes that are found most often in web applications, each tried against the running server. Who may open which address
// stands in walls.test.ts, what strangers can send in strangers.test.ts, and two people for everything that matters in four-eyes.test.ts.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { pino } from 'pino';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Route, routesOf } from '../src/app.js';
import { readConfig } from '../src/core/config.js';
import { sha256 } from '../src/core/crypto.js';
import { FileStore } from '../src/core/files.js';
import { asPdf } from '../src/core/page.js';
import { CONFIG } from '../src/core/tokens.js';
import { northfield, type Scene } from './scene.js';
import type { Client } from './world.js';

let s: Scene;
let admin: Client;
let routes: Route[];
let invoice: string;
beforeAll(async () => {
  s = await northfield();
  await s.rules(s.simple);
  admin = await s.w.person('Group Admin', ['admin']);
  routes = routesOf(s.w.app).filter((r) => !r.path.endsWith('z') && r.rule!.need !== 'key');
  invoice = await s.add(s.good);
});
const count = async () => (await s.w.owner.query('select (select count(*) from app.invoices)::int as invoices, (select count(*) from app.users)::int as users, (select count(*) from app.suppliers)::int as suppliers')).rows[0];
const source = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? source(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));

describe('SQL injection', () => {
  const tries = ["' or '1'='1", "'; drop table app.invoices; --", "1); delete from app.users; --", "%' union select password_hash from app.users --", '\\', '%', '_', "\u0000' or 1=1", '$1', '{"$gt":""}'];
  it('finds nothing and breaks nothing in any search or filter', async () => {
    const before = await count();
    const all = (await s.marcus.get('invoices?state=open')).total;
    for (const t of tries) {
      const q = encodeURIComponent(t);
      for (const url of [`invoices?search=${q}`, `suppliers?search=${q}`, `orders?search=${q}`, `suppliers/similar?name=${q}`]) {
        const r = await s.marcus.send('GET', url);
        expect(r.status, `${url} ${t}`).toBeLessThan(500);
        // A percent sign or an underscore is looked for as it is, and does not mean "anything".
        if (r.status === 200 && url.startsWith('invoices')) expect(r.body.total, `${url} ${t}`).toBe(0);
      }
      for (const url of [`invoices?sort=${q}`, `invoices?state=${q}`, `invoices?companyId=${q}`, `invoices?page=${q}`, `invoices/${q}`, `reports?from=${q}&to=2027-01-01`]) expect([403, 404, 422], `${url} ${t}`).toContain((await s.marcus.send('GET', url)).status);
      expect([401, 422, 429]).toContain((await s.w.visitor().send('POST', 'auth/sign-in', { email: t, password: t })).status);
    }
    expect(await count()).toEqual(before);
    expect((await s.marcus.get('invoices?state=open')).total).toBe(all);
  });
});

describe('scripts from strangers', () => {
  it('come back as text in JSON, never as a page', async () => {
    const evil = '<img src=x onerror=alert(1)><script>alert(1)</script>';
    const { id } = await s.marcus.post('suppliers', { name: evil });
    const r = await s.marcus.send('GET', `suppliers/${id}`);
    expect(r.body.name).toBe(evil);
    expect(r.headers).toMatchObject({ 'content-type': expect.stringContaining('application/json'), 'x-content-type-options': 'nosniff', 'content-security-policy': expect.stringContaining("default-src 'none'") });
    const file = await s.marcus.send('GET', `invoices/${invoice}/file`);
    expect(file.headers).toMatchObject({ 'content-disposition': expect.stringContaining('attachment'), 'content-security-policy': expect.stringContaining('sandbox') });
  });
  it('have no way into the website, because it never writes HTML by hand', () => {
    for (const f of source(path.resolve(import.meta.dirname, '../../web/src'))) expect(readFileSync(f, 'utf8'), f).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML|document\.write|insertAdjacentHTML/);
  });
});

describe('other websites', () => {
  it('get no permission to read anything (CORS)', async () => {
    for (const origin of ['https://evil.example', 'null', 'http://localhost:4620.evil.example']) {
      for (const method of ['GET', 'OPTIONS']) {
        const r = await s.marcus.send(method, 'auth/me', undefined, { origin, 'access-control-request-method': 'POST' });
        expect(Object.keys(r.headers).filter((h) => h.startsWith('access-control'))).toEqual([]);
      }
    }
  });
});

describe('running foreign code', () => {
  it('has no door: no text becomes code, and no shell is ever started', () => {
    const parts = ['../src', '../../../packages/reading/src', '../../../packages/business-central/src', '../../../packages/shared/src'];
    for (const f of parts.flatMap((p) => source(path.resolve(import.meta.dirname, p)))) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/\beval\(|new Function\(|\bexec(Sync|File|FileSync)?\(['"`]|shell:\s*true|from '(node:)?vm'/);
      // Only the backup starts other programs: two of PostgreSQL, with fixed names and a list of arguments.
      if (/['"](node:)?child_process['"]/.test(text)) expect(path.basename(f)).toBe('backup.ts');
    }
  });
  it('and no artificial intelligence reads what suppliers write, so there is nobody to talk into something', () => {
    const names = ['../package.json', '../../web/package.json', '../../../packages/shared/package.json', '../../../packages/reading/package.json'].flatMap((p) => Object.keys(JSON.parse(readFileSync(path.resolve(import.meta.dirname, p), 'utf8')).dependencies));
    expect(names.filter((n) => /openai|anthropic|langchain|^ai$|llama|genai|mistral/i.test(n))).toEqual([]);
  });
});

describe('fields that nobody asked for (mass assignment)', () => {
  it('change nothing', async () => {
    const before = await s.see(invoice);
    await s.amy.put(`invoices/${invoice}`, await s.form(invoice, { state: 'posted', approvedAt: '2027-01-01', erpNumber: 'FREE', enteredBy: null, receivedAt: '2020-01-01' }));
    expect(await s.see(invoice)).toMatchObject({ state: before.state, approvedAt: null, erpNumber: null, receivedAt: before.receivedAt, enteredByName: 'Amy Chen' });
    const { id } = await s.marcus.post('suppliers', { name: 'Plain Supplies', id: '01890000-0000-7000-8000-000000000001', bankAccounts: [{ routing: '072000326', account: '1' }], layout: {}, createdAt: '2020-01-01' });
    expect(id).not.toBe('01890000-0000-7000-8000-000000000001');
    expect((await s.marcus.get(`suppliers/${id}`)).bankAccounts).toEqual([]);
    const me = await s.amy.get('auth/me');
    // The two addresses where people change something about themselves. Both take what they ask for, and nothing else of it.
    const more = { grants: [{ role: 'admin', companyId: null }], approvalLimit: '999999', role: 'admin', active: true, email: 'other@northfield.test' };
    const before2 = (await s.w.owner.query('select email, approval_limit, title from app.users where id = $1', [s.amy.id])).rows[0];
    expect((await s.amy.send('PUT', `people/${s.amy.id}/absence`, { from: '2099-01-01', to: '2099-01-02', standInId: null, ...more })).status).toBe(204);
    expect((await s.amy.send('POST', 'auth/password', { current: s.PASSWORD, password: s.PASSWORD, ...more })).status).toBeLessThan(500);
    await s.amy.send('DELETE', `people/${s.amy.id}/absence`);
    expect((await s.amy.get('auth/me')).grants).toEqual(me.grants);
    expect((await s.w.owner.query('select email, approval_limit, title from app.users where id = $1', [s.amy.id])).rows[0]).toEqual(before2);
  });
});

describe('anything at all', () => {
  const junk: unknown[] = [null, [], 'text', 42, { a: { b: { c: [] } } }, { name: { $ne: null }, email: ['a'], lines: 'x', version: 'one', companyId: {}, rules: {}, members: [null] }, { name: 'x'.repeat(200_000) }, { __proto__: { admin: true }, constructor: { prototype: {} } }, { name: '\u0000\uD800', amount: 'NaN', total: '1e999', quantity: '-0', lines: [{}], date: '2027-02-31' }];
  it('sent to any address gets an answer that says what is wrong, and never a fault', async () => {
    const who = [admin, s.marcus, s.priya];
    for (const r of routes.filter((x) => ['POST', 'PUT', 'DELETE'].includes(x.method) && !/sign-out|sign-in$|sessions|codes|erp\/sync|audit\/check/.test(x.path))) {
      for (const body of junk) {
        const url = r.path.replace(/:\w+/g, () => '01890000-0000-7000-8000-000000000000');
        for (const c of who) {
          const a = await c.send(r.method, url, r.method === 'DELETE' ? undefined : body);
          expect(a.status, `${r.method} ${url} ${JSON.stringify(body)?.slice(0, 60)} answered ${JSON.stringify(a.body).slice(0, 120)}`).toBeLessThan(500);
        }
        if (r.method === 'DELETE') break;
      }
    }
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  }, 120_000);
  it('nested without an end is refused before anybody is asked who they are', async () => {
    for (const body of ['['.repeat(5000) + ']'.repeat(5000), '{"email":'.repeat(3000) + '1' + '}'.repeat(3000)]) {
      const r = await s.w.visitor().send('POST', 'auth/sign-in', body, { 'content-type': 'application/json' });
      expect(r.status).toBe(400);
    }
  });
});

describe('sessions', () => {
  it('cannot be read by scripts, are new after each sign-in, and end when somebody signs out', async () => {
    const c = s.w.visitor();
    const sign = () => c.send('POST', 'auth/sign-in', { email: s.amy.email, password: s.PASSWORD });
    const first = await sign();
    expect(String(first.headers['set-cookie'])).toMatch(/HttpOnly/i);
    expect(String(first.headers['set-cookie'])).toMatch(/SameSite=(Lax|Strict)/i);
    const old = c.cookie;
    await sign();
    expect(c.cookie).not.toBe(old);
    const stolen = c.cookie;
    await c.post('auth/sign-out');
    const thief = s.w.visitor();
    thief.cookie = stolen;
    expect((await thief.send('GET', 'auth/me')).status).toBe(401);
  });
});

describe('what the browser gets', () => {
  it('holds no secrets of the server', () => {
    const SECRET = /MASTER_KEY|DATABASE_URL|SMTP_URL|S3_SECRET_KEY|S3_ACCESS_KEY/;
    for (const f of source(path.resolve(import.meta.dirname, '../../web/src'))) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(SECRET);
      // Next.js puts these into the scripts of every visitor.
      expect(text, f).not.toMatch(/NEXT_PUBLIC_/);
    }
  });
  it('and files in a bucket are never made public', () => {
    const text = readFileSync(path.resolve(import.meta.dirname, '../src/core/files.ts'), 'utf8');
    expect(text).not.toMatch(/x-amz-acl|public-read|getSignedUrl/i);
  });
});

describe('administration from certain networks only', () => {
  const config = (v: string) => readConfig({ NODE_ENV: 'test', APP_URL: 'http://localhost', DATABASE_URL: 'postgres://x', MASTER_KEY: Buffer.alloc(32, 7).toString('base64'), FILES_DIR: '/tmp', ADMIN_NETWORKS: v });
  it('refuses changes from elsewhere, and nothing else', async () => {
    const given = s.w.app.get(CONFIG) as { ADMIN_NETWORKS: ReturnType<typeof config>['ADMIN_NETWORKS'] };
    try {
      // The visitors in these tests come from 10.0.0.0/8.
      given.ADMIN_NETWORKS = config('192.168.0.0/16, 2001:db8::/32').ADMIN_NETWORKS;
      // For somebody else, saying that they are away hands their decisions to a third person.
      expect((await admin.send('PUT', `people/${s.tom.id}/absence`, { from: '2099-01-01', to: '2099-01-02', standInId: s.dana.id })).body).toMatchObject({ error: { code: 'network' } });
      expect((await admin.send('PUT', `people/${admin.id}/absence`, { from: '2099-01-01', to: '2099-01-02', standInId: null })).status).toBe(204);
      await admin.delete(`people/${admin.id}/absence`);
      // What a visitor claims about their address does not count, only what our own proxy saw.
      expect((await admin.send('GET', 'settings', undefined, { 'x-forwarded-for': '192.168.1.1, 198.51.100.7' })).body).toMatchObject({ error: { code: 'network' } });
      expect((await admin.send('GET', 'settings', undefined, { 'x-forwarded-for': '198.51.100.7, 192.168.1.1' })).status).toBe(200);
      for (const [method, url] of [['GET', 'settings'], ['PUT', 'settings'], ['POST', 'people'], ['POST', 'connections'], ['POST', 'companies']] as const) expect((await admin.send(method, url, {})).body, `${method} ${url}`).toMatchObject({ error: { code: 'network' } });
      expect((await admin.send('GET', 'people')).status).toBe(200);
      expect((await admin.send('GET', 'auth/me')).status).toBe(200);
      given.ADMIN_NETWORKS = config('192.168.0.0/16 10.0.0.0/8').ADMIN_NETWORKS;
      expect((await admin.send('GET', 'settings')).status).toBe(200);
    } finally {
      given.ADMIN_NETWORKS = null;
    }
  });
  it('does not start with a network that is none', () => {
    for (const v of ['10.0.0.0/33', 'office', '10.0.0', '10.0.0.0/x', '::1/129']) expect(() => config(v), v).toThrow('ADMIN_NETWORKS');
  });
});

describe('a file in the storage', () => {
  it('cannot be read there, nor exchanged for another one', async () => {
    const [a, b] = [await s.add(s.good), await s.add(s.good)];
    const rows = (await s.w.owner.query('select i.id, f.place, f.key from app.invoices i join app.files f on f.id = i.file_id where i.id = any($1)', [[a, b]])).rows as { id: string; place: string }[];
    const at = (id: string) => path.join(s.w.config.FILES_DIR!, rows.find((r) => r.id === id)!.place);
    expect(readFileSync(at(a)).includes('%PDF')).toBe(false);
    expect((await s.marcus.send('GET', `invoices/${a}/file`)).status).toBe(200);
    // Somebody who can write into the folder puts one invoice where the other one was.
    const own = readFileSync(at(a));
    writeFileSync(at(a), readFileSync(at(b)));
    expect((await s.marcus.send('GET', `invoices/${a}/file`)).status).toBe(500);
    writeFileSync(at(a), own);
  });
});

describe('one visitor', () => {
  it('does not use up the wrong passwords of everybody else', async () => {
    const stranger = s.w.visitor();
    for (let i = 0; i < 45; i += 1) await stranger.send('POST', 'auth/sign-in', { email: `nobody${i}@northfield.test`, password: 'wrong password here' });
    expect((await stranger.send('POST', 'auth/sign-in', { email: 'nobody@northfield.test', password: 'wrong password here' })).status).toBe(429);
    const other = s.w.visitor();
    expect((await other.send('POST', 'auth/sign-in', { email: s.amy.email, password: s.PASSWORD })).status).toBeLessThan(300);
    expect((await s.w.owner.query('select ip from app.sessions where user_id = $1 order by created_at desc limit 1', [s.amy.id])).rows[0].ip).toContain(other.ip);
  });
});

describe('pages made from scans', () => {
  const scan = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const slow = (ms: number, log: string[], name: string) => async () => { log.push(name); await new Promise((r) => setTimeout(r, ms)); return scan; };
  const here = () => new AbortController().signal;
  it('are made in turn, and nobody can keep the others waiting', async () => {
    const log: string[] = [];
    const greedy = Array.from({ length: 6 }, (_, i) => asPdf(slow(400, log, `tom ${i}`), 'image/png', 'tom', here()).then(() => 'made', (e: Error) => e.message));
    const other = asPdf(slow(0, log, 'marcus'), 'image/png', 'marcus', here());
    await other;
    // Before the second one of somebody who asked for six.
    expect(log.slice(0, 2)).toEqual(['tom 0', 'marcus']);
    // The first one is being made, the last three wait, and those in between are not looked at any more.
    expect(await Promise.all(greedy)).toEqual(['made', expect.stringContaining('other pages'), expect.stringContaining('other pages'), 'made', 'made', 'made']);
  });
  it('are not made for somebody who left', async () => {
    const log: string[] = [];
    const first = asPdf(slow(200, log, 'first'), 'image/png', 'tom', here());
    const gone = new AbortController();
    const second = asPdf(slow(0, log, 'second'), 'image/png', 'tom', gone.signal).catch((e: Error) => e.message);
    gone.abort();
    expect(await second).toContain('left');
    await first;
    expect(log).toEqual(['first']);
  });
});

describe('a bucket of S3-compatible storage', () => {
  it('only ever gets what nobody can read, and a file that was exchanged there is refused', async () => {
    const things = new Map<string, Buffer>();
    const server = createServer((req, res) => {
      const parts: Buffer[] = [];
      req.on('data', (d: Buffer) => parts.push(d)).on('end', () => {
        if (!req.headers.authorization?.startsWith('AWS4-HMAC-SHA256')) { res.writeHead(403).end(); return; }
        if (req.method === 'PUT') things.set(req.url!, Buffer.concat(parts));
        const there = things.get(req.url!);
        res.writeHead(there ? 200 : 404).end(req.method === 'GET' ? there : undefined);
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    try {
      const store = new FileStore({ ...s.w.config, S3_BUCKET: 'pages', S3_ENDPOINT: `http://127.0.0.1:${(server.address() as { port: number }).port}`, S3_ACCESS_KEY: 'a', S3_SECRET_KEY: 'b' }, pino({ level: 'silent' }));
      const keep = async (place: string, text: string) => { const kept = { place, key: store.newKey(place), sha256: sha256(text) }; await store.put(kept, Buffer.from(text)); return kept; };
      const [a, b] = [await keep('2027/01/a.pdf', '%PDF-first'), await keep('2027/01/b.pdf', '%PDF-second')];
      expect((await store.get(a)).toString()).toBe('%PDF-first');
      expect([...things.values()].some((v) => v.includes('%PDF'))).toBe(false);
      const [first, second] = [...things.keys()];
      things.set(first!, things.get(second!)!);
      await expect(store.get(a)).rejects.toThrow('damaged');
      // One from before files were encrypted: it can be read, but not exchanged either.
      const old = { place: '2026/12/old.pdf', key: null, sha256: sha256('%PDF-old') };
      await store.put(old, Buffer.from('%PDF-old'));
      expect((await store.get(old)).toString()).toBe('%PDF-old');
      things.set([...things.keys()].at(-1)!, Buffer.from('%PDF-evil'));
      await expect(store.get(old)).rejects.toThrow('not what was uploaded');
      await expect(store.get(b)).resolves.toBeInstanceOf(Buffer);
    } finally {
      server.close();
    }
  });
});
