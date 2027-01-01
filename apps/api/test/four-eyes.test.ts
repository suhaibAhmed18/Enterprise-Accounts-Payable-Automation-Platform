// Ways around the second person: what one colleague alone could still do although the rules say that two have to look.
import type { Rule } from '@apex/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { PostingService } from '../src/modules/erp/posting.service.js';
import { northfield, type Scene } from './scene.js';
import type { Client } from './world.js';

let s: Scene;
beforeAll(async () => { s = await northfield(); await s.rules(s.simple); });
let n = 0;
const bill = (total = '900.00', more: object = {}) => { n += 1; return { supplierName: 'Cascade Rack & Shelving', number: `FE-${n}`, date: new Date(Date.UTC(2019, 0, 1 + n * 7)).toISOString().slice(0, 10), subtotal: total, tax: '0', total, lines: [[`Work ${n}`, '1', total]], ...more }; };
const approve = async (who: Client, id: string) => who.send('POST', `invoices/${id}/approve`, { version: (await s.see(id)).version });
const state = async (id: string) => (await s.see(id)).state;
const step = (name: string, need: 'all' | 'one', ...approvers: Rule['steps'][number]['approvers']) => ({ name, need, approvers });
const user = (who: Client, values: object) => s.w.db.updateTable('users').set(values).where('id', '=', who.id).execute();

describe('a decision', () => {
  it('needs the rights of today, not those of the hour when somebody was asked', async () => {
    const large = await s.add(bill('2000.00'));
    await user(s.tom, { approvalLimit: '1000' });
    expect((await approve(s.tom, large)).status).toBe(409);
    expect(await s.see(large)).toMatchObject({ state: 'approval', problems: [{ kind: 'approver' }] });
    await user(s.tom, { approvalLimit: null });

    const moved = await s.w.person('Moved Away', ['approver']);
    const id = await s.add(bill());
    await s.tom.post(`invoices/${id}/pass`, { from: s.tom.id, to: moved.id });
    await s.w.db.updateTable('grants').set({ role: 'clerk' }).where('userId', '=', moved.id).execute();
    expect((await approve(moved, id)).status).toBe(409);
    expect(await state(id)).toBe('approval');
  });
  it('is not possible any more when two invoices used up the same order at the same moment', async () => {
    await s.order('80001', s.cascade, [['Steel bracket M8', '100', '10.00']]);
    const both = [];
    for (const number of ['TW-1', 'TW-2']) {
      const id = await s.add(bill('1000.00', { number, lines: [['Steel bracket M8', '100', '10.00']] }));
      both.push(id);
      // As if each had been checked before the other one was saved.
      await s.w.db.updateTable('invoices').set({ orderNumber: '80001' }).where('id', '=', id).execute();
    }
    // The order is news to the first one too, so the approval starts again, and only a second look decides.
    expect((await approve(s.tom, both[0]!)).status).toBe(409);
    expect((await s.see(both[0]!)).orderFound).toBe('80001');
    expect((await approve(s.tom, both[0]!)).status).toBe(204);
    expect(await state(both[0]!)).toBe('posting');
    expect((await approve(s.tom, both[1]!)).status).toBe(409);
    expect(await s.kinds(both[1]!)).toEqual(['quantity']);
  });
  it('of somebody else cannot be taken over by one finance controller alone', async () => {
    const id = await s.add(bill());
    expect((await s.priya.send('POST', `invoices/${id}/pass`, { from: s.tom.id, to: s.priya.id })).status).toBe(403);
    await s.priya.post(`invoices/${id}/pass`, { from: s.tom.id, to: s.paul.id });
    expect((await approve(s.paul, id)).status).toBe(204);
  });
  it('about another currency is not for people with a limit', async () => {
    await user(s.tom, { approvalLimit: '1000' });
    const id = await s.add(bill('900.00', { currency: 'KWD' }));
    // 900 dinars are nearly 3,000 dollars, and nobody here knows that.
    await s.dana.post(`invoices/${id}/problems/${(await s.see(id)).problems[0].id}/accept`, { reason: 'Nobody orders this' });
    expect((await s.see(id)).problems).toMatchObject([{ kind: 'approver', words: { why: 'Tom Reyes has a limit in USD, and this invoice is in KWD.' } }]);
    expect((await approve(s.tom, id)).status).toBe(403);
    await s.priya.post(`invoices/${id}/pass`, { from: s.tom.id, to: s.laura.id });
    expect((await approve(s.laura, id)).status).toBe(204);
    await user(s.tom, { approvalLimit: null });
  });
});

describe('a step where everybody has to agree', () => {
  const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
  beforeAll(() => s.rules([{ id: 'b', name: 'Both', when: [], steps: [step('Both', 'all', s.person(s.tom), s.person(s.laura))] }]));
  it('gives nobody a second voice, as a stand-in or for a colleague who passes theirs on', async () => {
    const id = await s.add(bill());
    await s.laura.put(`people/${s.laura.id}/absence`, { from: day(-1), to: day(5), standInId: s.tom.id });
    expect((await approve(s.tom, id)).status).toBe(204);
    expect(await s.see(id)).toMatchObject({ state: 'approval', problems: [{ kind: 'approver', words: { why: expect.stringContaining('Laura Simmons is away') } }] });
    expect((await approve(s.tom, id)).status).toBe(403);
    await s.laura.delete(`people/${s.laura.id}/absence`);
    expect((await s.laura.send('POST', `invoices/${id}/pass`, { from: s.laura.id, to: s.tom.id })).body.error.message).toContain('has already agreed');
    await s.priya.post(`invoices/${id}/pass`, { from: s.laura.id, to: s.paul.id });
    expect((await approve(s.paul, id)).status).toBe(204);
    expect(await state(id)).toBe('posting');
    await s.rules(s.simple);
  });
});

describe('approval rules', () => {
  it('are published as they were read, not as somebody changed them a moment later', async () => {
    const { live } = await s.priya.get('rules');
    const read = await s.priya.put('rules/draft', { rules: s.simple, version: live.version });
    const other = await s.priya.put('rules/draft', { rules: [{ ...s.simple[0]!, steps: [step('Me', 'one', s.person(s.priya))] }], version: read.version });
    expect((await s.paul.send('POST', `rules/${read.id}/publish`)).status).toBe(409);
    expect((await s.priya.get('rules')).live.id).toBe(live.id);
    await s.paul.post(`rules/${other.id}/publish`);
    await s.rules(s.simple);
  });
  it('do not change when somebody sends the others out of their group', async () => {
    const { id: group } = await s.priya.post('approver-groups', { name: 'Directors', members: [s.laura.id, s.paul.id] });
    await s.rules([{ id: 'd', name: 'Directors', when: [], steps: [step('Directors', 'all', { kind: 'group', id: group })] }]);
    const id = await s.add(bill());
    expect((await s.paul.send('PUT', `approver-groups/${group}`, { name: 'Directors', members: [s.paul.id] })).status).toBe(403);
    expect((await s.paul.send('PUT', `approver-groups/${group}`, { name: 'Directors', members: [s.paul.id, s.laura.id, s.tom.id] })).status).toBe(403);
    await s.paul.put(`approver-groups/${group}`, { name: 'The directors', members: [s.paul.id, s.laura.id] });
    await approve(s.paul, id);
    expect(await state(id)).toBe('approval');
    // Leaving is fine, and so is a change by somebody who is not in it.
    await s.paul.put(`approver-groups/${group}`, { name: 'Directors', members: [s.laura.id] });
    await s.priya.put(`approver-groups/${group}`, { name: 'Directors', members: [s.laura.id, s.tom.id] });
    await s.rules(s.simple);
  });
});

describe('a hand in the invoice', () => {
  beforeAll(() => s.rules([{ id: 'a', name: 'Approvers', when: [], steps: [step('Any', 'one', { kind: 'role', role: 'approver' })] }]));
  it('is also another account that ends with the same digits', async () => {
    const both = await s.w.person('Clerk And Approver', ['clerk', 'approver']);
    const id = await s.add(bill('310.00', { routingNumber: '072000326', accountNumber: '1234504471' }));
    await both.put(`invoices/${id}`, await s.form(id, { bank: { routing: '021000021', account: '9999994471' } }));
    expect((await s.see(id)).history.find((h: { action: string }) => h.action === 'invoice.changed')).toMatchObject({ actorName: 'Clerk And Approver', data: { bankLast4: ['4471', '4471'] } });
    expect(await s.w.db.selectFrom('invoiceHands').select('userId').where('invoiceId', '=', id).where('userId', '=', both.id).execute()).toHaveLength(1);
  });
  it('is also another spelling of the number, but not saving without a change', async () => {
    const both = await s.w.person('Clerk And Approver', ['clerk', 'approver']);
    const id = await s.add(bill('311.00', { number: '4711' }));
    await both.put(`invoices/${id}`, await s.form(id, { number: '04711' }));
    expect((await s.see(id)).history.map((h: { action: string }) => h.action)).toContain('invoice.changed');
    expect((await approve(both, id)).status).toBe(403);
    const third = await s.w.person('Just Looking', ['clerk', 'approver']);
    await third.put(`invoices/${id}`, await s.form(id));
    expect((await approve(third, id)).status).toBe(204);
    await s.rules(s.simple);
  });
});

describe('a clerk', () => {
  it('cannot wave through every missing order of a supplier, because they may not accept a single one', async () => {
    const id = await s.add(bill('7000.00'));
    expect(await s.kinds(id)).toEqual(['order_missing']);
    const now = await s.amy.get(`suppliers/${s.cascade}`);
    expect((await s.amy.send('PUT', `suppliers/${s.cascade}`, { ...now, companies: [], ordersNotNeeded: true })).status).toBe(403);
    expect((await s.amy.send('POST', 'suppliers', { name: 'New And Free', ordersNotNeeded: true })).status).toBe(403);
    await s.amy.put(`suppliers/${s.cascade}`, { ...now, companies: [], phone: '+1 419 555 0100' });
    await s.marcus.put(`suppliers/${s.cascade}`, { ...(await s.marcus.get(`suppliers/${s.cascade}`)), companies: [], ordersNotNeeded: true });
    expect(await state(id)).toBe('approval');
    await s.marcus.put(`suppliers/${s.cascade}`, { ...(await s.marcus.get(`suppliers/${s.cascade}`)), companies: [], ordersNotNeeded: false });
  });
  it('cannot use a yes to a small invoice without an order for a large one', async () => {
    const id = await s.add(bill('2600.00'));
    await s.dana.post(`invoices/${id}/problems/${(await s.see(id)).problems[0].id}/accept`, { reason: 'Small repair' });
    expect(await state(id)).toBe('approval');
    await s.amy.put(`invoices/${id}`, await s.form(id, { subtotal: '98000.00', total: '98000.00', lines: [{ description: 'Repair', quantity: '1', unitPrice: '98000.00', amount: '98000.00' }] }));
    expect(await s.kinds(id)).toEqual(['order_missing']);
  });
});

it('does not send an invoice to the ERP when the supplier was blocked after the approval', async () => {
  const id = await s.add(bill());
  await approve(s.tom, id);
  const now = await s.marcus.get(`suppliers/${s.cascade}`);
  await s.marcus.put(`suppliers/${s.cascade}`, { ...now, companies: [], blockedReason: 'Fraud' });
  const posting = s.w.app.get(PostingService) as unknown as { build(v: object): Promise<unknown> };
  await expect(posting.build(await s.w.db.selectFrom('invoices').selectAll().where('id', '=', id).executeTakeFirstOrThrow())).rejects.toThrow('was blocked after this invoice was approved');
  const admin = await s.w.person('Group Admin', ['admin']);
  const { key } = await admin.post('api-keys', { name: 'ERP', scopes: ['invoices.read'], companyIds: null });
  const waiting = async () => (await s.w.visitor().send('GET', 'v1/invoices?state=posting&size=200', undefined, { authorization: `Bearer ${key}` })).body.invoices.map((i: { id: string }) => i.id);
  expect(await waiting()).not.toContain(id);
  await s.marcus.put(`suppliers/${s.cascade}`, { ...(await s.marcus.get(`suppliers/${s.cascade}`)), companies: [], blockedReason: null });
  expect(await waiting()).toContain(id);
});
