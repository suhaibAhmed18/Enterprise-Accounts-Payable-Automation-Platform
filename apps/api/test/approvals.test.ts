import type { Rule } from '@apex/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { northfield, type Scene } from './scene.js';
import type { Client } from './world.js';

let s: Scene;
beforeAll(async () => { s = await northfield(); });
let n = 500;
const bill = (total = '900.00', more: object = {}) => ({ supplierName: 'Cascade Rack & Shelving', number: `AP-${(n += 1)}`, date: new Date(Date.UTC(2020, 0, 1 + n * 7)).toISOString().slice(0, 10), subtotal: total, tax: '0', total, lines: [[`Work ${n}`, '1', total]], ...more });
const step = (name: string, need: 'all' | 'one', ...approvers: Rule['steps'][number]['approvers']) => ({ name, need, approvers });
const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
const approve = async (who: Client, id: string) => who.send('POST', `invoices/${id}/approve`, { version: (await s.see(id)).version });
const open = async (id: string) => (await s.see(id)).approval.steps.flatMap((x: { state: string; tasks: { name: string; state: string }[] }) => (x.state === 'open' ? x.tasks.filter((t) => t.state === 'open').map((t) => t.name) : [])).sort();

describe('rules', () => {
  it('keep invoices waiting while there are none, and release them when they are published', async () => {
    const id = await s.add(bill());
    expect((await s.see(id)).problems[0].words.head).toBe('There are no approval rules yet.');
    await s.rules(s.simple);
    expect((await s.see(id)).problems).toEqual([]);
    expect(await open(id)).toEqual(['Tom Reyes']);
  });
  it('need a second controller to go live, and stay as they were', async () => {
    const { live } = await s.priya.get('rules');
    const draft = await s.priya.put('rules/draft', { rules: s.simple, version: live.version });
    expect((await s.priya.send('POST', `rules/${draft.id}/publish`)).status).toBe(403);
    expect((await s.priya.send('PUT', 'rules/draft', { rules: s.simple, version: live.version })).body.error.code).toBe('changed');
    await s.paul.post(`rules/${draft.id}/publish`);
    await expect(s.w.owner.query("update app.rule_versions set rules = '[]' where state = 'live'")).rejects.toThrow('cannot be changed');
    await expect(s.w.owner.query("delete from app.rule_versions where state = 'old'")).rejects.toThrow('cannot be deleted');
    expect((await s.marcus.send('PUT', 'rules/draft', { rules: s.simple, version: draft.version })).status).toBe(403);
  });
  it('do not go live with a gap or somebody who left', async () => {
    const v = async () => { const r = await s.priya.get('rules'); return r.draft?.version ?? r.live.version; };
    const gap = await s.priya.put('rules/draft', { rules: [{ ...s.simple[0]!, when: [{ field: 'amount', is: 'upTo', value: '100' }] }], version: await v() });
    expect(gap.trouble).toMatchObject([{ serious: true }]);
    expect((await s.paul.send('POST', `rules/${gap.id}/publish`)).status).toBe(422);
    const gone = await s.w.person('Gone Approver', ['approver']);
    await s.w.db.updateTable('users').set({ active: false }).where('id', '=', gone.id).execute();
    const bad = await s.priya.put('rules/draft', { rules: [{ ...s.simple[0]!, steps: [step('Manager', 'one', s.person(gone))] }], version: await v() });
    expect((await s.paul.send('POST', `rules/${bad.id}/publish`)).body.error.message).toContain('no longer works here');
    await s.priya.delete('rules/draft');
  });
  it('can be tried on the invoices of the last 90 days', async () => {
    const r = await s.priya.post('rules/try', { rules: [{ id: 'big', name: 'Large', when: [{ field: 'amount', is: 'above', value: '5000' }], steps: [step('Director', 'one', s.person(s.laura))] }, ...s.simple] });
    expect(r.invoices).toBeGreaterThan(0);
    expect(r.without).toBe(0);
    expect(r.perRule.reduce((a: number, x: { invoices: number }) => a + x.invoices, 0)).toBe(r.invoices);
    expect((await s.priya.post('rules/try', { rules: [{ id: 'all', name: 'Everything', when: [], steps: [step('Director', 'one', s.person(s.laura))] }] })).changed.length).toBe(r.invoices);
    // The same rules change nothing, whatever order the database keeps their parts in.
    expect((await s.priya.post('rules/try', { rules: s.simple })).changed).toEqual([]);
  });
});

describe('steps', () => {
  it('follow one after the other, everybody or whoever is first', async () => {
    const group = await s.priya.post('approver-groups', { name: 'Directors', members: [s.laura.id, s.paul.id] });
    expect((await s.priya.send('POST', 'approver-groups', { name: 'Mine', members: [s.priya.id] })).status).toBe(403);
    await s.rules([{ id: 'two', name: 'Two steps', when: [], steps: [step('Both', 'all', s.person(s.tom), s.person(s.dana)), step('Directors', 'one', { kind: 'group', id: group.id })] }]);
    const id = await s.add(bill());
    expect(await open(id)).toEqual(['Dana Ortiz', 'Tom Reyes']);
    expect((await approve(s.laura, id)).status).toBe(403);
    expect((await approve(s.tom, id)).status).toBe(204);
    expect((await approve(s.tom, id)).status).toBe(403);
    expect(await open(id)).toEqual(['Dana Ortiz']);
    expect((await approve(s.dana, id)).status).toBe(204);
    expect(await open(id)).toEqual(['Laura Simmons', 'Paul Grant']);
    // Both directors press the button in the same second. One of them decides, nothing happens twice.
    const both = await Promise.all([approve(s.laura, id), approve(s.paul, id)]);
    expect(both.map((r) => r.status).sort()).toEqual([204, 409]);
    expect((await s.see(id)).state).toBe('posting');
  });
  it('wait for somebody who is away when everybody has to agree', async () => {
    const id = await s.add(bill());
    await s.dana.put(`people/${s.dana.id}/absence`, { from: day(-1), to: day(5), standInId: null });
    expect((await approve(s.tom, id)).status).toBe(204);
    const v = await s.see(id);
    expect(v.state).toBe('approval');
    expect(v.problems[0].words.why).toContain('Dana Ortiz is away until');
    await s.dana.delete(`people/${s.dana.id}/absence`);
    const { Flow } = await import('../src/modules/invoices/flow.js');
    await s.w.app.get(Flow).everyHour();
    expect(await open(id)).toEqual(['Dana Ortiz']);
    await approve(s.dana, id);
    expect(await open(id)).toEqual(['Laura Simmons', 'Paul Grant']);
  });
  it('can be passed on, by the approver or by a controller for somebody who is away', async () => {
    await s.rules(s.simple);
    const id = await s.add(bill());
    expect((await s.laura.send('POST', `invoices/${id}/pass`, { from: s.tom.id, to: s.laura.id })).status).toBe(403);
    expect((await s.tom.send('POST', `invoices/${id}/pass`, { from: s.tom.id, to: s.amy.id })).status).toBe(422);
    await s.tom.post(`invoices/${id}/pass`, { from: s.tom.id, to: s.laura.id, note: 'This was for your team' });
    expect(await open(id)).toEqual(['Laura Simmons']);
    const { Flow } = await import('../src/modules/invoices/flow.js');
    await s.w.app.get(Flow).everyHour();
    expect(await open(id)).toEqual(['Laura Simmons']);
    await s.laura.put(`people/${s.laura.id}/absence`, { from: day(-1), to: day(5), standInId: null });
    await s.w.app.get(Flow).everyHour();
    expect((await s.see(id)).problems[0].kind).toBe('approver');
    await s.priya.post(`invoices/${id}/pass`, { from: s.laura.id, to: s.paul.id });
    expect(await s.see(id)).toMatchObject({ problems: [] });
    expect(await open(id)).toEqual(['Paul Grant']);
    expect((await approve(s.paul, id)).status).toBe(204);
    expect((await s.see(id)).state).toBe('posting');
    await s.laura.delete(`people/${s.laura.id}/absence`);
  });
});

describe('four eyes', () => {
  it('nobody approves what they entered or changed', async () => {
    await s.rules([{ id: 'r', name: 'Controllers', when: [], steps: [step('Finance', 'one', { kind: 'role', role: 'controller' })] }]);
    const id = await s.add(bill());
    expect(await open(id)).toEqual(['Paul Grant', 'Priya Nair']);
    const both = await s.w.person('Does Everything', ['clerk', 'controller'], { conflictReason: 'Small team' });
    await both.put(`invoices/${id}`, await s.form(id, { dueDate: '2026-07-07' }));
    expect(await open(id)).toEqual(['Paul Grant', 'Priya Nair']);
    expect((await approve(both, id)).status).toBe(403);
    await s.w.db.updateTable('users').set({ active: false }).where('id', '=', both.id).execute();
  });
  it('respects personal limits', async () => {
    await s.w.db.updateTable('users').set({ approvalLimit: '1000' }).where('id', '=', s.priya.id).execute();
    expect(await open(await s.add(bill('1000.00')))).toEqual(['Paul Grant', 'Priya Nair']);
    expect(await open(await s.add(bill('1000.01')))).toEqual(['Paul Grant']);
  });
  it('a credit counts with its size', async () => {
    expect(await open(await s.add(bill('-5000.00', { lines: [['Returned goods', '-1', '5000.00', '-5000.00']] })))).toEqual(['Paul Grant']);
  });
});
