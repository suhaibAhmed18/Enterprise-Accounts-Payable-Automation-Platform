import { type MockBusinessCentral, sampleId, startMock } from '@apex/business-central/mock';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { northfield, type Scene } from './scene.js';
import type { Client } from './world.js';

const CO = 'Harbor Supply';
let s: Scene;
let bc: MockBusinessCentral;
let admin: Client;
let connection: string;
beforeAll(async () => {
  s = await northfield({ ALLOW_PRIVATE_HOSTS: 'true' });
  await s.rules(s.simple);
  bc = await startMock();
  admin = await s.w.person('Group Admin', ['admin']);
});
afterAll(() => bc.stop());

const settings = () => ({ kind: 'business_central', name: 'Business Central', tenantId: bc.settings.tenantId, environment: bc.settings.environment, clientId: bc.settings.clientId, clientSecret: bc.settings.clientSecret, apiUrl: bc.url, loginUrl: bc.url });
const account = async (number: string) => (await s.w.db.selectFrom('accounts').select('id').where('companyId', '=', s.mfg).where('number', '=', number).executeTakeFirstOrThrow()).id;
const vendorName = () => bc.company().data.vendors[0]!.name;
const posted = () => bc.company().posted;
let n = 0;
/** An approved invoice of the first vendor, booked to an expense account. */
const approved = async (more: object = {}) => {
  n += 1;
  const id = await s.add({ supplierName: vendorName(), number: `BC-${n}`, date: '2027-01-05', subtotal: `${100 + n * 10}.00`, tax: '6.00', total: `${106 + n * 10}.00`, lines: [[`Service ${n}`, '1', `${100 + n * 10}.00`]], ...more });
  const v = await s.see(id);
  if (v.problems.length) throw new Error(JSON.stringify(v.problems.map((p: { words: object }) => p.words)));
  await s.tom.post(`invoices/${id}/approve`, { version: v.version });
  return id;
};

describe('connecting', () => {
  it('keeps the secret to itself and says plainly when it is wrong', async () => {
    expect((await s.marcus.send('POST', 'connections', settings())).status).toBe(403);
    const bad = await admin.post('connections', { ...settings(), clientSecret: 'not the right one' });
    const r = await admin.send('POST', `connections/${bad.id}/test`);
    expect(r.status).toBe(502);
    expect(r.body.error.message).not.toContain('not the right one');
    await admin.put(`connections/${bad.id}`, settings());
    connection = bad.id;
    expect((await admin.post(`connections/${connection}/test`)).companies.map((c: { name: string }) => c.name)).toContain('Harbor Supply, Inc.');
    const text = JSON.stringify([await admin.get('connections'), await admin.get('audit?size=200')]);
    expect(text).not.toContain(bc.settings.clientSecret);
    // Pointing it somewhere else without knowing the secret would hand the secret over.
    const { clientSecret: _, ...rest } = settings();
    expect((await admin.send('PUT', `connections/${connection}`, { ...rest, apiUrl: 'http://127.0.0.1:1' })).body.error.fields).toHaveProperty('clientSecret');
    await admin.put(`connections/${connection}`, { ...rest, name: 'BC production' });
  });
  it('fetches accounts, suppliers and orders, and knows suppliers it has already', async () => {
    const twin = await s.supplier(`${bc.company().data.vendors[1]!.name}, LLC`);
    await admin.put(`companies/${s.mfg}/erp`, { connectionId: connection, erpCompanyId: sampleId(CO, 'company'), costDimension: bc.company().data.dimensions[0]!.code });
    await s.w.drain();
    const c = (await admin.get('connections')).companies.find((x: { id: string }) => x.id === s.mfg);
    expect(c).toMatchObject({ problem: null });
    expect(c.syncedAt).toBeTruthy();
    const list = await s.marcus.get('suppliers?size=200');
    expect(list.rows.filter((r: { name: string }) => r.name.startsWith(bc.company().data.vendors[1]!.name))).toHaveLength(1);
    expect((await s.marcus.get(`suppliers/${twin}`)).companies).toMatchObject([{ erpNumber: bc.company().data.vendors[1]!.number }]);
    expect((await s.marcus.get('orders?size=200')).rows.length).toBeGreaterThan(1);
    const before = list.total;
    await s.w.app.get((await import('../src/modules/erp/erp.service.js')).ErpService).sync(s.mfg);
    expect((await s.marcus.get('suppliers?size=200')).total).toBe(before);
  });
});

describe('posting', () => {
  it('asks for accounts once, and remembers them for the supplier', async () => {
    const id = await s.add({ supplierName: vendorName(), number: 'FIRST', date: '2027-01-04', subtotal: '100.00', tax: '6.00', total: '106.00', lines: [['Service', '4', '25.00']] });
    expect(await s.kinds(id)).toEqual(['coding']);
    const v = await s.see(id);
    const me = await s.marcus.get(`suppliers/${v.supplierId}`);
    await s.marcus.put(`suppliers/${v.supplierId}`, { ...me, companies: [{ companyId: s.mfg, accountId: await account('60200') }] });
    expect((await s.see(id)).state).toBe('approval');
    await admin.put(`companies/${s.mfg}/erp`, { connectionId: connection, erpCompanyId: sampleId(CO, 'company'), costDimension: bc.company().data.dimensions[0]!.code, taxAccountId: await account('60900'), exemptGroup: 'NONTAXABLE' });
    await s.tom.post(`invoices/${id}/approve`, { version: (await s.see(id)).version });
    await s.w.drain();
    expect(await s.see(id)).toMatchObject({ state: 'posted', problems: [], postings: [{ state: 'posted' }] });
    expect((await s.see(id)).erpNumber).toBeTruthy();
    expect(posted()).toHaveLength(1);
  });
  it('posts once, also when the answer gets lost and the job runs again', async () => {
    const before = posted().length;
    bc.fail({ fault: { kind: 'drop', when: 'after' }, method: 'POST', path: /Microsoft\.NAV\.post/ });
    const id = await approved();
    await s.w.drain();
    const { PostingService } = await import('../src/modules/erp/posting.service.js');
    for (let i = 0; i < 3 && (await s.see(id)).state !== 'posted'; i += 1) await s.w.app.get(PostingService).run(id, false).catch(() => {});
    expect((await s.see(id)).state).toBe('posted');
    expect(posted()).toHaveLength(before + 1);
  });
  it('says in plain words that the month is closed, and goes on with another date', async () => {
    const id = await approved({ date: '2026-11-15' });
    await s.w.drain();
    const v = await s.see(id);
    expect(v).toMatchObject({ state: 'posting', problems: [{ kind: 'export', tone: 'sky', words: { next: 'Choose a posting date in an open month and send it again.' } }] });
    expect((await s.amy.send('POST', `invoices/${id}/send`, {})).status).toBe(403);
    await s.marcus.post(`invoices/${id}/send`, { postingDate: '2027-01-05' });
    await s.w.drain();
    expect(await s.see(id)).toMatchObject({ state: 'posted', problems: [], postingDate: '2027-01-05' });
  });
  it('stays quiet when the server is away for a moment, and speaks up after three tries', async () => {
    const id = await approved();
    const { PostingService } = await import('../src/modules/erp/posting.service.js');
    const service = s.w.app.get(PostingService);
    const quick = service as unknown as { erp: { client: (...a: unknown[]) => Promise<{ post: () => Promise<never> }> } };
    const real = quick.erp.client;
    const { BcError } = await import('@apex/business-central');
    quick.erp.client = async () => ({ post: async () => { throw new BcError('unreachable', 'Business Central does not answer.'); } });
    for (let i = 1; i <= 3; i += 1) {
      await expect(service.run(id, false)).rejects.toThrow('does not answer');
      expect((await s.see(id)).problems.length, `after try ${i}`).toBe(i < 3 ? 0 : 1);
    }
    quick.erp.client = real;
    await service.run(id, false);
    expect(await s.see(id)).toMatchObject({ state: 'posted', problems: [] });
  });
  it('sends what was approved before the company was connected', async () => {
    const other = await s.w.company('Northfield Late');
    const id = await s.add({ supplierName: 'Somebody Local', number: 'LATE-1', date: '2027-01-05', total: '50.00', lines: [['Repair', '1', '50.00']] }, s.amy, other);
    const supplier = (await s.marcus.post('suppliers', { name: 'Somebody Local', termsDays: 14 })).id;
    await s.amy.put(`invoices/${id}`, await s.form(id, { supplierId: supplier }));
    const v = await s.see(id);
    expect(v).toMatchObject({ state: 'approval', dueDate: '2027-01-19' });
    await s.tom.post(`invoices/${id}/approve`, { version: v.version });
    await s.w.drain();
    expect(await s.see(id)).toMatchObject({ state: 'posting', problems: [], postings: [] });
    await admin.put(`companies/${other}/erp`, { connectionId: connection, erpCompanyId: sampleId('Harbor Logistics', 'company') });
    await s.w.drain();
    // It was tried by itself. Over there nobody knows this supplier yet, and that is now somebody's problem.
    expect((await s.see(id)).problems).toMatchObject([{ kind: 'export', facts: { code: 'setup' } }]);
    const tries = (await s.see(id)).postings.length;
    await admin.post(`companies/${other}/erp/sync`);
    await s.w.drain();
    expect((await s.see(id)).postings).toHaveLength(tries);
  });
  it('waits for freight and unknown suppliers to be set up', async () => {
    const id = await approved({ subtotal: '500.00', freight: '10.00', tax: null, total: '510.00', lines: [['With freight', '1', '500.00']] });
    await s.w.drain();
    expect((await s.see(id)).problems[0].words.why).toContain('Choose the account for freight');
    const local = await s.supplier('Only Known Here');
    await s.marcus.put(`suppliers/${local}`, { ...(await s.marcus.get(`suppliers/${local}`)), companies: [{ companyId: s.mfg, accountId: (await s.w.db.selectFrom('accounts').select('id').where('companyId', '=', s.mfg).where('active', '=', true).executeTakeFirstOrThrow()).id }] });
    const other = await s.add({ supplierName: 'Only Known Here', number: 'LOCAL-1', date: '2027-01-05', subtotal: '10.00', total: '10.00', lines: [['Thing', '1', '10.00']] });
    await s.tom.post(`invoices/${other}/approve`, { version: (await s.see(other)).version });
    await s.w.drain();
    expect((await s.see(other)).problems[0].words.why).toContain('does not exist in Business Central yet');
  });
});

describe('addresses that people type in', () => {
  it('never lead to the keys of the server, and inside the network only when that is allowed', async () => {
    for (const apiUrl of ['http://169.254.169.254/latest', 'http://[fe80::1]/']) expect((await admin.send('POST', 'connections', { ...settings(), name: 'x', apiUrl })).body.error.fields.apiUrl, apiUrl).toBe('This address is not allowed.');
    const strict = await northfield();
    const boss = await strict.w.person('Strict Admin', ['admin']);
    for (const apiUrl of ['https://127.0.0.1', 'https://10.1.2.3', 'https://[::1]', 'https://[::ffff:10.0.0.1]', 'https://[::ffff:169.254.169.254]', 'http://example.com', 'https://user:pass@example.com', 'file:///etc/passwd']) expect((await boss.send('POST', 'connections', { ...settings(), name: 'x', apiUrl })).body.error.fields, apiUrl).toHaveProperty('apiUrl');
  });
});
