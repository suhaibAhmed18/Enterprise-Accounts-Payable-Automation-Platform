// Mailboxes, keys and the public API, and reports.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MailSource } from '../src/modules/mailboxes/source.js';
import { startImap } from './imap.js';
import { northfield, type Scene } from './scene.js';
import { type Client, page } from './world.js';

let s: Scene;
let admin: Client;
let imap: Awaited<ReturnType<typeof startImap>>;
beforeAll(async () => {
  s = await northfield({ ALLOW_PRIVATE_HOSTS: 'true' });
  await s.rules(s.simple);
  admin = await s.w.person('Group Admin', ['admin']);
  imap = await startImap();
  // Our test server speaks without encryption, which the program itself never does.
  const source = s.w.app.get(MailSource) as unknown as { encrypted: boolean };
  source.encrypted = false;
});
afterAll(() => imap.stop());
const collect = async () => { const { boss } = s.w.app.get((await import('../src/core/jobs.js')).Jobs); await boss.send('collect', {}); await s.w.drain(); };

describe('mailboxes', () => {
  let id: string;
  const body = () => ({ name: 'Invoices', companyId: s.mfg, host: '127.0.0.1', port: imap.port, username: imap.user, signIn: 'password', secret: imap.password });
  it('keeps the password to itself and says what is wrong', async () => {
    expect((await s.marcus.send('POST', 'mailboxes', body())).status).toBe(403);
    id = (await admin.post('mailboxes', { ...body(), secret: 'wrong' })).id;
    const bad = await admin.send('POST', `mailboxes/${id}/test`);
    expect([bad.status, bad.body.error.message]).toEqual([502, 'The mail server refused the sign-in. Check the user name and the password.']);
    await admin.put(`mailboxes/${id}`, { ...body(), folder: 'Nowhere' });
    expect((await admin.send('POST', `mailboxes/${id}/test`)).body.error.message).toContain('There is no folder "Nowhere".');
    await admin.put(`mailboxes/${id}`, body());
    expect(await admin.post(`mailboxes/${id}/test`)).toEqual({ messages: 0 });
    expect(JSON.stringify([await admin.get('mailboxes'), await admin.get('audit?size=200')])).not.toContain(imap.password);
    // Whoever points it at another server must know the password, or that server would be told it.
    const { secret: _, ...rest } = body();
    expect((await admin.send('PUT', `mailboxes/${id}`, { ...rest, host: 'localhost' })).body.error.fields).toHaveProperty('secret');
    // With this way to sign in, the password of the mailbox would go to Microsoft, into a directory that somebody chose.
    expect((await admin.send('PUT', `mailboxes/${id}`, { ...rest, signIn: 'microsoft', tenantId: 'somewhere-else', clientId: 'x' })).body.error.fields).toHaveProperty('secret');
  });
  it('makes an invoice of every attachment that can be one, once', async () => {
    const logo = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(3000)]);
    imap.put({ from: 'billing@cascade.test', subject: 'Invoice CR-1', files: [{ name: 'CR-1.pdf', type: 'application/pdf', bytes: page({ ...s.good, number: 'CR-1' }) }, { name: 'logo.png', type: 'image/png', bytes: logo, inline: true }] });
    imap.put({ from: 'billing@cascade.test', subject: 'Two invoices', files: [{ name: 'a.pdf', type: 'application/octet-stream', bytes: page({ ...s.good, number: 'CR-2', orderNumber: null, total: '106.00', tax: '6.00', subtotal: '100.00', lines: [['Small thing', '1', '100.00']] }) }, { name: 'b.pdf', type: 'application/pdf', bytes: page({ ...s.good, number: 'CR-3' }) }] });
    imap.put({ from: 'newsletter@example.test', subject: 'Buy more racks' });
    imap.put({ from: 'x@example.test', subject: 'A trick', files: [{ name: 'invoice.pdf', type: 'application/pdf', bytes: Buffer.from('MZ this is a program') }] });
    await collect();
    const rows = (await s.marcus.get('invoices?state=open&size=100')).rows.map((r: { number: string }) => r.number).sort();
    expect(rows).toEqual(['CR-1', 'CR-2', 'CR-3']);
    const { mailboxes, messages } = await admin.get('mailboxes');
    expect(mailboxes[0]).toMatchObject({ problem: null });
    expect(messages.map((m: { subject: string; state: string }) => [m.subject, m.state]).sort()).toEqual([['A trick', 'nothing'], ['Buy more racks', 'nothing'], ['Invoice CR-1', 'added'], ['Two invoices', 'added']]);
    expect(imap.box.mails.every((m) => m.seen)).toBe(true);
    const one = await s.marcus.get(`invoices/${(await s.marcus.get('invoices?search=CR-1')).rows[0].id}`);
    expect(one).toMatchObject({ source: 'email', sender: 'billing@cascade.test', enteredByName: null });

    await collect();
    // The server numbers its mails anew, as after a move. The mails themselves are still the same ones.
    imap.box.validity = 200;
    await collect();
    expect((await s.marcus.get('invoices?size=100')).total).toBe(3);
  });
  it('tells people when a mailbox stops working, and goes on by itself', async () => {
    const right = imap.password;
    (imap.box as { logins: number }).logins = 0;
    await admin.put(`mailboxes/${id}`, { ...body(), secret: 'changed by somebody' });
    await collect();
    expect((await admin.get('mailboxes')).mailboxes[0].problem).toContain('refused the sign-in');
    await admin.put(`mailboxes/${id}`, { ...body(), secret: right });
    await collect();
    expect((await admin.get('mailboxes')).mailboxes[0].problem).toBeNull();
  });
});

describe('public API', () => {
  let key: string;
  let code: string;
  const api = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}, k = key) => s.w.visitor().send(method, `v1/${url}`, body, { authorization: `Bearer ${k}`, ...headers });
  const invoice = (number: string, more: object = {}) => ({ company: code, supplier: { number: 'V-77' }, number, date: '2027-01-04', tax: '6.00', subtotal: '100.00', total: '106.00', lines: [{ description: 'Service', quantity: '1', unitPrice: '100.00', amount: '100.00', account: '6100' }], ...more });
  beforeAll(async () => {
    code = (await s.w.db.selectFrom('companies').select('code').where('id', '=', s.log).executeTakeFirstOrThrow()).code;
  });

  it('shows a key once, and keeps only a fingerprint of it', async () => {
    expect((await s.marcus.send('POST', 'api-keys', { name: 'Old ERP', scopes: ['invoices.read'], companyIds: null })).status).toBe(403);
    ({ key } = await admin.post('api-keys', { name: 'Old ERP', scopes: ['invoices.read', 'invoices.add', 'invoices.post', 'master.write'], companyIds: [s.log] }));
    expect(key).toMatch(/^apex_[\w-]{43}$/);
    expect(JSON.stringify([await admin.get('api-keys'), await admin.get('audit?size=200'), (await s.w.owner.query('select * from app.api_keys')).rows])).not.toContain(key);
  });
  it('takes master data, and only for the companies of the key', async () => {
    expect((await api('PUT', 'suppliers', { company: code, suppliers: [{ number: 'V-77', name: 'Harbor Tools', taxId: '38-5557740' }, { number: 'V-78', name: 'Blocked Ltd', blocked: true }] })).body).toEqual({ saved: 2 });
    expect((await api('PUT', 'accounts', { company: code, accounts: [{ number: '6100', name: 'Services' }] })).status).toBe(200);
    expect((await api('PUT', 'cost-centers', { company: code, costCenters: [{ code: 'DOCK', name: 'Dock' }] })).status).toBe(200);
    expect((await api('PUT', 'orders', { company: code, orders: [{ number: 'P-1', supplier: 'V-77', lines: [{ line: 10, description: 'Service', quantity: '1', unitPrice: '100.00', account: '6100' }] }] })).status).toBe(200);
    const again = await api('PUT', 'orders', { company: code, orders: [{ number: 'P-2', supplier: 'V-77', lines: [{ line: 10, description: 'Service', quantity: '1', unitPrice: '100.00' }] }, { number: 'P-3', supplier: 'nobody', lines: [{ line: 1, description: 'x', quantity: '1', unitPrice: '1' }] }] });
    expect([again.status, again.body.error.message]).toEqual([422, expect.stringContaining('Order P-3')]);
    expect((await s.dana.get('orders?search=P-')).rows.map((r: { number: string }) => r.number)).toEqual(['P-1']);
    const other = (await s.w.db.selectFrom('companies').select('code').where('id', '=', s.mfg).executeTakeFirstOrThrow()).code;
    expect((await api('PUT', 'accounts', { company: other, accounts: [{ number: '1', name: 'x' }] })).body.error.code).toBe('company');
    expect((await s.marcus.get('suppliers?search=Blocked')).rows[0].blockedReason).toBe('Blocked in the ERP');
  });
  it('takes an invoice once, sends it through approval, and gives it out', async () => {
    const [a, b] = await Promise.all([api('POST', 'invoices', invoice('HT-1'), { 'idempotency-key': 'one' }), api('POST', 'invoices', invoice('HT-1'), { 'idempotency-key': 'one' })]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect(a.body).toEqual(b.body);
    expect((await api('POST', 'invoices', invoice('HT-2'), { 'idempotency-key': 'one' })).body.error.code).toBe('idempotency');
    expect((await api('POST', 'invoices', invoice('HT-3', { lines: [{ description: 'x', quantity: '1', unitPrice: '100', amount: '100.00', account: 'none' }] }))).body.error.message).toContain('There is no account "none"');
    const { id } = a.body;
    expect((await api('GET', 'invoices?state=posting')).body.invoices).toEqual([]);
    expect((await api('POST', `invoices/${id}/posted`, { erpNumber: 'X' })).status).toBe(409);
    await s.tom.post(`invoices/${id}/approve`, { version: (await s.see(id)).version });
    const { invoices, next } = (await api('GET', 'invoices?state=posting')).body;
    expect(next).toBeNull();
    expect(invoices).toMatchObject([{ id, company: code, number: 'HT-1', supplier: { number: 'V-77', name: 'Harbor Tools' }, total: '106.00', hasPage: false, approvedBy: [{ name: 'Tom Reyes' }], lines: [{ line: 1, account: '6100', amount: '100.00' }] }]);

    expect((await api('POST', `invoices/${id}/refused`, { message: 'The period is closed.' })).status).toBe(200);
    expect((await s.see(id)).problems[0]).toMatchObject({ kind: 'export' });
    await s.marcus.post(`invoices/${id}/send`, {});
    expect((await api('POST', `invoices/${id}/posted`, { erpNumber: 'B-900' })).body).toMatchObject({ state: 'posted', erpNumber: 'B-900' });
    expect((await api('POST', `invoices/${id}/posted`, { erpNumber: 'B-900' })).status).toBe(200);
    expect((await api('POST', `invoices/${id}/posted`, { erpNumber: 'B-901' })).status).toBe(409);
    expect((await s.see(id)).history.map((h: { actorName: string; action: string }) => [h.actorName, h.action])).toContainEqual(['Old ERP', 'invoice.posted']);
  });
  it('walks through a long list without missing one', async () => {
    for (let i = 0; i < 5; i += 1) await api('POST', 'invoices', invoice(`LL-${i}`, { total: `${110 + i}.00`, tax: `${10 + i}.00` }));
    const seen: string[] = [];
    for (let after: string | null = null, n = 0; n < 10; n += 1) {
      const r: { invoices: { number: string }[]; next: string | null } = (await api('GET', `invoices?size=2${after ? `&after=${after}` : ''}`)).body;
      seen.push(...r.invoices.map((i) => i.number));
      if (!r.next) break;
      after = r.next;
    }
    expect(seen).toEqual(['HT-1', 'LL-0', 'LL-1', 'LL-2', 'LL-3', 'LL-4']);
  });
  it('takes a page, and gives it back', async () => {
    const b = 'x-apex-x';
    const bytes = page({ supplierName: 'Harbor Tools', number: 'HT-9', date: '2027-01-03', total: '50.00', lines: [['Small', '1', '50.00']] });
    const form = Buffer.concat([Buffer.from(`--${b}\r\ncontent-disposition: form-data; name="company"\r\n\r\n${code}\r\n--${b}\r\ncontent-disposition: form-data; name="file"; filename="ht-9.pdf"\r\n\r\n`), bytes, Buffer.from(`\r\n--${b}--\r\n`)]);
    const r = await api('POST', 'invoices/upload', form, { 'content-type': `multipart/form-data; boundary=${b}`, 'idempotency-key': 'page' });
    expect(r.status).toBe(201);
    await s.w.drain();
    expect((await api('GET', `invoices/${r.body.id}`)).body).toMatchObject({ number: 'HT-9', hasPage: true });
    expect(Buffer.compare((await api('GET', `invoices/${r.body.id}/file`)).body, bytes)).toBe(0);
  });
  it('shows nothing of other companies, and nothing without the scope', async () => {
    const other = (await s.marcus.get('invoices?search=CR-1')).rows[0].id;
    for (const [m, u, body] of [['GET', `invoices/${other}`], ['GET', `invoices/${other}/file`], ['POST', `invoices/${other}/posted`, { erpNumber: '1' }]] as const) expect((await api(m, u, body)).status).toBe(404);
    const weak = (await admin.post('api-keys', { name: 'Reader', scopes: ['invoices.read'], companyIds: null })).key;
    expect((await api('POST', 'invoices', invoice('NO-1'), {}, weak)).body.error.code).toBe('scope');
    expect((await api('GET', 'invoices', undefined, {}, weak)).status).toBe(200);
    for (const bad of ['apex_', `${key.slice(0, -1)}A`, 'nothing']) if (bad !== key) expect((await api('GET', 'invoices', undefined, {}, bad)).status).toBe(401);
  });
  it('stops working at once when it is withdrawn or expired', async () => {
    const { keys } = await admin.get('api-keys');
    const old = keys.find((k: { name: string }) => k.name === 'Old ERP');
    expect(old.lastUsedAt).toBeTruthy();
    await s.w.db.updateTable('apiKeys').set({ expiresAt: new Date(Date.now() - 1000) }).where('id', '=', old.id).execute();
    expect((await api('GET', 'invoices')).status).toBe(401);
    await s.w.db.updateTable('apiKeys').set({ expiresAt: null }).where('id', '=', old.id).execute();
    expect((await api('GET', 'invoices')).status).toBe(200);
    await admin.delete(`api-keys/${old.id}`);
    expect((await api('GET', 'invoices')).status).toBe(401);
  });
  it('describes itself, and only itself', async () => {
    const doc = (await s.w.visitor().send('GET', 'v1/openapi.json')).body;
    expect(Object.keys(doc.paths)).toContain('/api/v1/invoices/{id}/posted');
    expect(Object.keys(doc.paths).every((p) => p.startsWith('/api/v1/'))).toBe(true);
    const body = doc.paths['/api/v1/invoices'].post.requestBody.content['application/json'].schema;
    expect(body.properties ?? doc.components.schemas[String(body.$ref).split('/').pop()!].properties).toHaveProperty('supplier');
  });
});

describe('reports', () => {
  const range = 'from=2026-01-01&to=2030-12-31';
  it('adds up what arrived, and what went wrong', async () => {
    const r = await s.priya.get(`reports?${range}`);
    const all = await s.priya.get('invoices?size=200');
    expect(r.total.arrived).toBe(all.total);
    expect(r.total.posted).toBe(1);
    expect(r.suppliers.map((x: { name: string }) => x.name)).toContain('Cascade Rack & Shelving');
    expect(r.months.reduce((n: number, m: { arrived: number }) => n + m.arrived, 0)).toBe(all.total);
    expect(r.kinds.find((k: { kind: string }) => k.kind === 'export')).toMatchObject({ count: 1, open: 0 });
    expect(r.approvers).toMatchObject([{ name: 'Tom Reyes', decided: 1 }]);
    const controller = await s.w.person('Logistics Controller', [{ role: 'controller', companyId: s.log }]);
    expect((await controller.get(`reports?${range}`)).total.arrived).toBe((await controller.get('invoices')).total);
    expect((await controller.send('GET', `reports?${range}&companyId=${s.mfg}`)).status).toBe(404);
    expect((await controller.send('GET', 'reports?from=2027-02-01&to=2027-01-01')).status).toBe(422);
  });
  it('gives out a table that cannot run a formula in Excel', async () => {
    await s.add({ supplierName: '=HYPERLINK("http://evil.example","Pay")', number: '+4711', date: '2027-01-02', total: '10.00', lines: [['x', '1', '10.00']] });
    const r = await s.priya.send('GET', `reports/export?what=invoices&${range}`);
    expect(r.headers['content-type']).toContain('text/csv');
    const text = (r.body as Buffer).toString();
    expect(text).toContain(`"'=HYPERLINK(""http://evil.example"",""Pay"")",'+4711,`);
    expect(text.trim().split('\r\n')).toHaveLength((await s.priya.get('invoices')).total + 1);
    for (const what of ['problems', 'approvals']) expect((await s.priya.send('GET', `reports/export?what=${what}&${range}`)).status).toBe(200);
    expect((await s.amy.send('GET', `reports/export?what=invoices&${range}`)).status).toBe(403);
    expect(JSON.stringify(await s.priya.get('audit?size=10'))).toContain('report.exported');
  });
  it('gives out the audit trail with its seals, and writes that down', async () => {
    const r = await s.priya.send('GET', 'audit/export?entity=invoice');
    const lines = (r.body as Buffer).toString().trim().split('\r\n');
    expect(lines.length - 1).toBe((await s.priya.get('audit?entity=invoice')).total);
    expect(lines[1]).toMatch(/,[0-9a-f]{64}$/);
    expect((await s.marcus.send('GET', 'audit/export')).status).toBe(403);
    expect((await s.priya.get('audit?entity=report')).rows[0]).toMatchObject({ action: 'report.exported', label: 'audit trail' });
  });
});
