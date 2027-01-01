// What people and systems of one company could do to the others.
import { beforeAll, describe, expect, it } from 'vitest';
import { DigestService } from '../src/modules/invoices/digest.js';
import { northfield, type Scene } from './scene.js';
import type { Client } from './world.js';

let s: Scene;
let admin: Client;
beforeAll(async () => { s = await northfield(); admin = await s.w.person('Group Admin', ['admin']); await s.rules(s.simple); });
const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

describe('an administrator of one company', () => {
  let local: Client;
  beforeAll(async () => { local = await s.w.person('Local Admin', [{ role: 'admin', companyId: s.mfg }, { role: 'approver', companyId: s.mfg }]); });
  it('cannot raise a limit that counts in other companies too', async () => {
    const both = await s.w.person('Both Companies', [{ role: 'approver', companyId: s.mfg }, { role: 'approver', companyId: s.log }], { approvalLimit: '1000' });
    const now = await admin.get(`people/${both.id}`);
    expect((await local.send('PUT', `people/${both.id}`, { ...now, approvalLimit: null })).status).toBe(403);
    await local.put(`people/${both.id}`, { ...now, title: 'Plant manager' });
    expect(await admin.get(`people/${both.id}`)).toMatchObject({ approvalLimit: '1000.00', title: 'Plant manager' });
  });
  it('cannot choose who decides for somebody who works for all companies', async () => {
    const all = await s.w.person('Finance Chief', [{ role: 'controller', companyId: null }, { role: 'approver', companyId: s.mfg }]);
    const away = { from: day(-1), to: day(5), standInId: s.tom.id };
    expect((await local.send('PUT', `people/${all.id}/absence`, away)).status).toBe(403);
    await all.put(`people/${all.id}/absence`, away);
    await all.delete(`people/${all.id}/absence`);
  });
  it('cannot become the stand-in of somebody else', async () => {
    const own = await s.w.person('Only Here', [{ role: 'approver', companyId: s.mfg }]);
    const away = { from: day(-1), to: day(5), standInId: s.tom.id };
    expect((await local.send('PUT', `people/${own.id}/absence`, { ...away, standInId: local.id })).status).toBe(422);
    await local.put(`people/${own.id}/absence`, away);
  });
});

describe('somebody who moves to another company', () => {
  it('takes nothing along', async () => {
    const mover = await s.w.person('Mover', [{ role: 'approver', companyId: s.mfg }]);
    const clerk = await s.w.person('Moving Clerk', [{ role: 'clerk', companyId: s.mfg }]);
    const bill = (number: string, more: object = {}) => s.add({ supplierName: 'Cascade Rack & Shelving', number, date: '2026-03-03', subtotal: '77.00', total: '77.00', lines: [['Thing', '1', '77.00']], ...more });
    const id = await bill('MV-1');
    await s.tom.post(`invoices/${id}/pass`, { from: s.tom.id, to: mover.id });
    const other = await bill('MV-2', { total: '79.00', date: '2026-05-05' });
    await s.marcus.post(`invoices/${other}/problems/${(await s.see(other)).problems[0].id}/give`, { userId: clerk.id });
    await s.w.db.deleteFrom('mails').execute();
    for (const p of [mover, clerk]) await s.w.db.updateTable('grants').set({ companyId: s.log }).where('userId', '=', p.id).execute();
    expect(await mover.get('approvals')).toEqual({ waiting: [], decided: [] });
    await s.w.app.get(DigestService).send();
    for (const p of [mover, clerk]) await expect(s.w.mailTo(p.email)).rejects.toThrow('No mail');
  });
});

it('books no order to an account of another company', async () => {
  const { id } = await s.w.db.insertInto('accounts').values({ companyId: s.mfg, number: '7000', name: 'Not theirs' }).returning('id').executeTakeFirstOrThrow();
  const buyer = await s.w.person('Logistics Buyer', [{ role: 'purchasing', companyId: s.log }]);
  const order = (accountId: string | null) => buyer.send('POST', 'orders', { companyId: s.log, supplierId: s.cascade, number: 'L-1', lines: [{ lineNo: 1, description: 'Pallet', quantity: '1', unitPrice: '1', accountId }] });
  expect((await order(id)).status).toBe(422);
  expect((await order(null)).status).toBe(201);
});

it('shows people of one company nothing of the others next to the approval rules, except for what the rules name', async () => {
  await s.w.db.insertInto('accounts').values([{ companyId: s.mfg, number: '6100', name: 'Secret project' }, { companyId: s.log, number: '6100', name: 'Our account' }]).execute();
  await s.w.person('Hidden Colleague', [{ role: 'approver', companyId: s.mfg }]);
  await s.rules([{ id: 'm', name: 'Manufacturing', when: [{ field: 'company', is: 'oneOf', values: [s.mfg] }], steps: s.simple[0]!.steps }, ...s.simple]);
  const other = await s.w.person('Logistics Lead', [{ role: 'lead', companyId: s.log }]);
  const c = await other.get('rules/choices');
  expect(JSON.stringify(c)).not.toMatch(/Secret project|Hidden Colleague/);
  expect(c.accounts.map((a: { name: string }) => a.name)).toEqual(['Our account']);
  expect(c.companies.map((x: { name: string }) => x.name)).toEqual(['Northfield Logistics', 'Northfield Manufacturing']);
  expect(c.people.map((p: { name: string }) => p.name)).toContain('Tom Reyes');
  expect(JSON.stringify(await s.priya.get('rules/choices'))).toMatch(/Secret project.*Hidden Colleague/);
  await s.rules(s.simple);
});

it('lets the key of one company change no supplier that others work with', async () => {
  const code = (await s.w.db.selectFrom('companies').select('code').where('id', '=', s.log).executeTakeFirstOrThrow()).code;
  const { key } = await admin.post('api-keys', { name: 'Logistics ERP', scopes: ['master.write'], companyIds: [s.log] });
  const send = (...suppliers: object[]) => s.w.visitor().send('PUT', 'v1/suppliers', { company: code, suppliers }, { authorization: `Bearer ${key}` });
  await s.marcus.put(`suppliers/${s.cascade}`, { ...(await s.marcus.get(`suppliers/${s.cascade}`)), companies: [], phone: '+1 419 555 0100', blockedReason: 'Blocked in the ERP' });
  // Twice, because the first time it becomes a supplier of this company.
  for (let i = 0; i < 2; i += 1) expect((await send({ number: 'V1', name: 'Cascade Rack Shelving', phone: '+1 900 555 0666', email: 'thief@evil.test', taxId: '99-9999999' })).body).toEqual({ saved: 1 });
  expect(await s.marcus.get(`suppliers/${s.cascade}`)).toMatchObject({ name: 'Cascade Rack & Shelving', phone: '+1 419 555 0100', email: 'billing@cascaderackshelving.test', taxIdLast4: null, blockedReason: 'Blocked in the ERP', companies: [{ erpNumber: 'V1' }] });
  // Its own it may change, for as long as nobody else works with them.
  await send({ number: 'V2', name: 'Dock Services', phone: '1' });
  await send({ number: 'V2', name: 'Dock Services', phone: '2' });
  const own = (await s.marcus.get('suppliers?search=Dock')).rows[0].id;
  expect((await s.marcus.get(`suppliers/${own}`)).phone).toBe('2');
  await s.add({ supplierName: 'Dock Services', number: 'DS-1', date: '2027-01-02', total: '10.00', lines: [['x', '1', '10.00']] });
  await send({ number: 'V2', name: 'Dock Services', phone: '3' });
  expect((await s.marcus.get(`suppliers/${own}`)).phone).toBe('2');
});
