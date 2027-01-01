// How fast is it with years of invoices? Fills a database of its own with 500,000 of them and then lets 40 people work at once.
//   node scripts/load-test.mjs seed     makes the database apex_load next to the one in DATABASE_OWNER_URL
//   node scripts/load-test.mjs run      measures it, against the program in dist/
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import pg from 'pg';

const INVOICES = Number(process.env.INVOICES ?? 500_000);
const owner = new URL(process.env.DATABASE_OWNER_URL ?? 'postgres://apex_owner@127.0.0.1:55480/apex');
const at = (user, db) => { const u = new URL(owner); u.username = user; u.pathname = `/${db}`; return u.toString(); };
const PASSWORD = 'green ladder river stone';
const env = { ...process.env, NODE_ENV: 'development', APP_URL: 'http://localhost:4651', PORT: '4650', HOST: '127.0.0.1', DATABASE_URL: at('apex_app', 'apex_load'), DATABASE_OWNER_URL: at('apex_owner', 'apex_load'), MASTER_KEY: Buffer.alloc(32, 7).toString('base64'), FILES_DIR: path.resolve('.local-load'), LOG_LEVEL: 'warn', ROLE: 'server', PROXIES: '1' };
const root = path.resolve(import.meta.dirname, '..');
const run = (...args) => new Promise((ok, no) => spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error(`${args.join(' ')} failed`)) : ok())));

async function seed() {
  const admin = new pg.Client(at('apex_owner', 'postgres'));
  await admin.connect();
  for (let i = 1; ; i += 1) { try { await admin.query('drop database if exists apex_load'); break; } catch (err) { if (i > 20) throw err; await new Promise((r) => setTimeout(r, 1000)); } }
  await admin.query('create database apex_load');
  await admin.end();
  await run('dist/cli.js', 'migrate');
  const db = new pg.Client(env.DATABASE_OWNER_URL);
  await db.connect();
  const { hashPassword } = await import(`file:///${root.replaceAll('\\', '/')}/dist/modules/auth/passwords.js`);
  const step = async (name, sql, values) => { const t = Date.now(); const r = await db.query(sql, values); console.log(`${name}: ${r.rowCount?.toLocaleString('en-US') ?? ''} in ${((Date.now() - t) / 1000).toFixed(1)} s`); };
  await step('companies', `insert into app.companies (name, code, tax_rate, order_needed_above) select 'Company ' || g, 'C' || g, 6, 2500 from generate_series(1, 20) g`);
  await step('people', `insert into app.users (name, email, password_hash) select 'Person ' || g, 'person' || g || '@load.test', $1 from generate_series(1, 200) g`, [await hashPassword(PASSWORD)]);
  await step('roles', `insert into app.grants (user_id, role, company_id) select u.id, (array['lead','clerk','approver','controller'])[1 + n % 4], case when n % 5 = 0 then (select id from app.companies order by id offset n % 20 limit 1) end from (select id, row_number() over (order by email) as n from app.users) u`);
  await step('suppliers', `insert into app.suppliers (name, name_key, email) select w || ' ' || g, lower(w) || ' ' || g, 'billing' || g || '@supplier.test' from (select g, (array['Cascade','Ironwood','Bluewater','Meridian','Summit','Lakeshore','Redline','Harbor','Granite','Prairie'])[1 + g % 10] as w from generate_series(1, 6000) g) x`);
  await db.query(`create temp table c as select id, row_number() over (order by id) - 1 as n from app.companies; create temp table s as select id, row_number() over (order by id) - 1 as n from app.suppliers; create temp table u as select id, row_number() over (order by id) - 1 as n from app.users; analyze c; analyze s; analyze u`);
  await step('accounts', `insert into app.accounts (company_id, number, name) select c.id, (60000 + g)::text, 'Account ' || g from c, generate_series(1, 200) g`);
  await step('orders', `insert into app.orders (company_id, supplier_id, number, order_date, total, state) select c.id, s.id, 'P' || g, current_date - (g % 900), 1000 + g % 9000, case when g % 10 = 0 then 'open' else 'closed' end from generate_series(1, 120000) g join c on c.n = g % 20 join s on s.n = g % 6000`);
  await step('order lines', `insert into app.order_lines (order_id, line_no, description, quantity, unit_price, amount) select o.id, 1, 'Something ordered', 10, o.total / 10, o.total from app.orders o`);
  // One in 250 is still open, which is about a week of work.
  await step('invoices', `insert into app.invoices (company_id, supplier_id, supplier_name, source, state, number, number_key, invoice_date, due_date, currency, subtotal, tax, total, received_at, approved_at, posted_at, erp_number)
    select c.id, s.id, null, 'email', st, 'INV-' || g, 'INV' || g, d::date, d::date + 30, 'USD', 100 + g % 20000, (100 + g % 20000) * 0.06, (100 + g % 20000) * 1.06, d, case when st in ('posted', 'posting') then d + interval '20 hours' end, case when st = 'posted' then d + interval '21 hours' end, case when st = 'posted' then 'PI-' || g end
    from (select g, now() - make_interval(mins => ($1 - g) * 3) as d, case when g > $1 - 2000 then (array['checks','approval','posting','checks'])[1 + g % 4] when g % 97 = 0 then 'rejected' else 'posted' end as st from generate_series(1, $1::int) g) x
    join c on c.n = g % 20 join s on s.n = (g * 7) % 6000`, [INVOICES]);
  await step('lines', `insert into app.invoice_lines (invoice_id, line_no, description, quantity, unit_price, amount) select i.id, l, 'Line ' || l || ' of the invoice', 1, i.subtotal / 3, round(i.subtotal / 3, 2) from app.invoices i, generate_series(1, 3) l`);
  await step('problems', `insert into app.problems (invoice_id, kind, key, grouping, facts, state, owner_id, opened_at, ended_at) select i.id, 'order_missing', 'x', 'missing', '{"name":"Somebody","above":"2500"}', case when i.state = 'checks' then 'open' else 'gone' end, u.id, i.received_at, case when i.state <> 'checks' then i.received_at + interval '5 hours' end from (select *, row_number() over () as n from app.invoices where state = 'checks' or hashtext(id::text) % 5 = 0) i join u on u.n = i.n % 200`);
  await step('rules', `insert into app.rule_versions (version, state, rules, published_at) values (1, 'live', '[]', now())`);
  await step('approvals', `insert into app.approvals (invoice_id, rule_version_id, rule_name, fingerprint, state) select id, (select id from app.rule_versions), 'Everything', 'x', case when state = 'approval' then 'open' else 'approved' end from app.invoices where state in ('approval', 'posting', 'posted')`);
  await step('steps', `insert into app.approval_steps (approval_id, position, name, need, state) select id, 1, 'Manager', 'one', case when state = 'open' then 'open' else 'done' end from app.approvals`);
  await step('tasks', `insert into app.approval_tasks (step_id, user_id, state, created_at, decided_at) select s.id, u.id, case when s.state = 'open' then 'open' else 'approved' end, now() - interval '2 days', case when s.state = 'done' then now() - interval '1 day' end from (select *, row_number() over () as n from app.approval_steps) s join u on u.n = s.n % 200`);
  await db.query('alter table app.audit_log disable trigger user');
  await step('audit trail', `insert into app.audit_log (seq, at, actor_kind, actor_name, action, entity, entity_id, company_id, label, data, prev, hash) select row_number() over (order by i.id, a), i.received_at, 'system', 'Apex AP', a, 'invoice', i.id, i.company_id, i.number, '{}', '\\x00', '\\x00' from app.invoices i, unnest(array['invoice.arrived','invoice.read','invoice.approved','invoice.posted']) a`);
  await db.query(`alter table app.audit_log enable trigger user; update app.audit_head set seq = (select max(seq) from app.audit_log)`);
  await step('statistics', 'vacuum analyze');
  console.log('size', (await db.query("select pg_size_pretty(pg_database_size('apex_load')) as s")).rows[0].s);
  await db.end();
}

async function measure() {
  const server = spawn(process.execPath, ['dist/main.js'], { cwd: root, env, stdio: ['ignore', 'inherit', 'inherit'] });
  const base = 'http://127.0.0.1:4650/api';
  for (let i = 0; i < 100; i += 1) { try { if ((await fetch('http://127.0.0.1:4650/readyz')).ok) break; } catch {} await new Promise((r) => setTimeout(r, 200)); }
  try {
    const cookies = [];
    for (let i = 1; i <= 12; i += 1) {
      const r = await fetch(`${base}/auth/sign-in`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-apex': '1' }, body: JSON.stringify({ email: `person${i}@load.test`, password: PASSWORD }) });
      if (!r.ok) throw new Error(`sign-in ${r.status} ${await r.text()}`);
      cookies.push(r.headers.getSetCookie()[0].split(';')[0]);
    }
    const db = new pg.Client(env.DATABASE_OWNER_URL);
    await db.connect();
    const ids = (await db.query("select id from app.invoices where state <> 'posted' order by random() limit 300")).rows.map((r) => r.id);
    await db.end();
    const any = (a) => a[Math.floor(Math.random() * a.length)];
    const calls = {
      'open invoices': () => 'invoices?state=open',
      'all invoices': () => `invoices?page=${1 + Math.floor(Math.random() * 20)}`,
      'page 4,000 of all invoices': () => 'invoices?page=4000',
      'sorted by total': () => 'invoices?sort=total',
      'search by number': () => `invoices?search=INV-${Math.floor(Math.random() * INVOICES)}`,
      'search by supplier': () => `invoices?search=${any(['Cascade', 'Ironwood', 'Granite'])}%20${Math.floor(Math.random() * 6000)}`,
      'stuck invoices': () => 'invoices/stuck?size=100',
      'one invoice': () => `invoices/${any(ids)}`,
      'my approvals': () => 'approvals',
      suppliers: () => `suppliers?search=${any(['cas', 'iron', 'mer'])}`,
      orders: () => 'orders?state=open',
      'report, 90 days': () => { const d = new Date(); const from = new Date(d - 89 * 864e5); return `reports?from=${from.toISOString().slice(0, 10)}&to=${d.toISOString().slice(0, 10)}`; },
      'report, 2 years': () => { const d = new Date(); const from = new Date(d - 730 * 864e5); return `reports?from=${from.toISOString().slice(0, 10)}&to=${d.toISOString().slice(0, 10)}`; },
      'audit trail': () => 'audit',
      'who am I': () => 'auth/me',
    };
    const one = async (make, from = 1) => { const t = performance.now(); const r = await fetch(`${base}/${make()}`, { headers: { cookie: any(cookies), 'x-apex': '1', 'x-forwarded-for': `10.0.0.${from}` } }); await r.arrayBuffer(); return { ms: performance.now() - t, status: r.status }; };
    const say = (name, all) => { const ms = all.filter((a) => a.status < 300 || a.status === 403 || a.status === 404).map((a) => a.ms).sort((a, b) => a - b); const p = (q) => `${Math.round(ms[Math.min(ms.length - 1, Math.floor(ms.length * q))])}`.padStart(6); console.log(`${name.padEnd(30)} half ${p(0.5)} ms   95% ${p(0.95)} ms   slowest ${p(1)} ms${ms.length < all.length ? `   ${all.length - ms.length} FAILED (${[...new Set(all.map((a) => a.status))]})` : ''}`); };
    console.log('\nOne person alone');
    for (const [name, make] of Object.entries(calls)) { const all = []; for (let i = 0; i < 8; i += 1) all.push(await one(make)); say(name, all); }
    console.log('\n40 people at once, for 20 seconds');
    const daily = ['open invoices', 'stuck invoices', 'one invoice', 'one invoice', 'my approvals', 'who am I', 'search by number', 'suppliers'];
    const results = {};
    const end = Date.now() + 20_000;
    let total = 0;
    await Promise.all(Array.from({ length: 40 }, async (_, person) => { while (Date.now() < end) { const name = any(daily); const r = await one(calls[name], person + 2); (results[name] ??= []).push(r); total += 1; } }));
    for (const [name, all] of Object.entries(results)) say(name, all);
    console.log(`${Math.round(total / 20)} requests a second`);
  } finally {
    server.kill();
  }
}
await (process.argv[2] === 'seed' ? seed() : measure());
