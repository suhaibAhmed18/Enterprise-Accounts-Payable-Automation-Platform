import { beforeAll, describe, expect, it } from 'vitest';
import { northfield, type Scene } from './scene.js';

let s: Scene;
beforeAll(async () => { s = await northfield(); await s.rules(s.simple); });
let n = 100;
const fresh = (more: object = {}) => ({ ...s.good, number: `CR-${(n += 1)}`, orderNumber: '', subtotal: '900.00', tax: '54.00', total: '954.00', lines: [['Shelf clips', '100', '9.00']], date: `2026-${String(1 + (n % 12)).padStart(2, '0')}-${String(1 + (n % 27)).padStart(2, '0')}`, ...more });

describe('a good invoice', () => {
  it('goes from the page to approval and on to the ERP without anybody touching it', async () => {
    const id = await s.add(s.good);
    let v = await s.see(id);
    expect(v).toMatchObject({ state: 'approval', supplierName: 'Cascade Rack & Shelving', orderFound: '10482', number: 'CR-48213', problems: [] });
    expect(v.lines.map((l: { orderLineNo: number }) => l.orderLineNo)).toEqual([1, 2]);
    expect((await s.w.mailTo(s.tom.email)).subject).toBe('Please approve: Cascade Rack & Shelving, $16,472.40');
    expect((await s.tom.get('approvals')).waiting.map((x: { id: string }) => x.id)).toContain(id);
    await s.tom.post(`invoices/${id}/approve`, { comment: 'Received on Monday', version: v.version });
    v = await s.see(id);
    expect(v.state).toBe('posting');
    expect(v.approval.steps[0].tasks[0]).toMatchObject({ name: 'Tom Reyes', state: 'approved', comment: 'Received on Monday' });
    expect(v.history.map((h: { action: string }) => h.action)).toEqual(['invoice.arrived', 'invoice.read', 'invoice.approval_started', 'invoice.step_approved', 'invoice.approved']);
  });
});

describe('every problem of the preview', () => {
  it('price above the order: purchasing gets it, accepts it with a reason, and it goes on', async () => {
    await s.order('PO-20001', s.cascade, [['Pallet rack beam', '250', '42.00']]);
    const id = await s.add(fresh({ orderNumber: 'PO 20001', lines: [['Pallet rack beam', '250', '46.50']], subtotal: '11625.00', tax: '0', total: '11625.00' }));
    const v = await s.see(id);
    expect(v.problems).toMatchObject([{ kind: 'price', tone: 'sun', owner: { name: 'Dana Ortiz' }, words: { head: 'Cascade Rack & Shelving charged $1,125.00 more than the order.', next: 'Dana confirms the new price, or Cascade sends a corrected invoice.' } }]);
    expect((await s.see(id, s.dana)).problems[0]).toMatchObject({ owner: { name: 'You' }, canAccept: true });
    const accept = `invoices/${id}/problems/${v.problems[0].id}/accept`;
    expect((await s.tom.send('POST', accept, { reason: 'fine' })).status).toBe(403);
    expect((await s.amy.send('POST', accept, { reason: 'fine' })).status).toBe(403);
    expect((await s.dana.send('POST', accept, { reason: ' ' })).status).toBe(422);
    await s.dana.post(accept, { reason: 'Steel price went up in December' });
    expect(await s.see(id)).toMatchObject({ state: 'approval', problems: [], solved: [{ kind: 'price', ended: { by: 'Dana Ortiz', reason: 'Steel price went up in December' } }] });
    // When the price rises again afterwards, the old yes does not count.
    await s.amy.put(`invoices/${id}`, await s.form(id, { total: '12000.00', subtotal: '12000.00', lines: [{ description: 'Pallet rack beam', quantity: '250', unitPrice: '48.00', amount: '12000.00' }] }));
    expect(await s.kinds(id)).toEqual(['price']);
  });

  it('a duplicate, also in another spelling, and the same file again', async () => {
    const first = fresh({ number: 'LJ-02207' });
    const a = await s.add(first);
    const b = await s.add({ ...first, number: 'lj 2207', dueDate: '2027-03-01' });
    expect(await s.kinds(a)).toEqual([]);
    const v = await s.see(b);
    expect(v.problems).toMatchObject([{ kind: 'duplicate', tone: 'coral' }]);
    expect(v.problems[0].words.compare.rows[0]).toEqual(['Number', 'LJ-02207', 'lj 2207']);
    const c = await s.add(first);
    expect((await s.see(c)).problems[0].words.why).toContain('Exactly this file');
    await s.marcus.post(`invoices/${b}/reject`, { reason: 'Sent twice' });
    expect(await s.see(b)).toMatchObject({ state: 'rejected', endedReason: 'Sent twice', problems: [] });
  });

  it('two copies in the same second: exactly one of them waits', async () => {
    const same = fresh();
    const ids = (await Promise.all([s.amy.upload(s.mfg, { content: same }), s.marcus.upload(s.mfg, { content: { ...same, dueDate: '2027-04-01' } })])).flat().map((f) => f.id!);
    await s.w.drain();
    expect((await Promise.all(ids.map(s.kinds))).flat()).toEqual(['duplicate']);
  });
  it('a copy that is read before the first one, whichever way round', async () => {
    const same = fresh();
    const [first] = await s.amy.upload(s.mfg, { content: same });
    const [second] = await s.amy.upload(s.mfg, { content: { ...same, dueDate: '2027-04-02' } });
    const { ReadingService } = await import('../src/modules/invoices/reading.js');
    await s.w.app.get(ReadingService).run(second!.id!, true);
    expect(await s.kinds(second!.id!)).toEqual([]);
    await s.w.app.get(ReadingService).run(first!.id!, true);
    expect([await s.kinds(first!.id!), await s.kinds(second!.id!)]).toEqual([[], ['duplicate']]);
    await s.w.drain();
  });

  it('no order, an order that does not exist yet, and one that arrives later', async () => {
    const id = await s.add(fresh({ subtotal: '3975.00', tax: '81.90', total: '4056.90', lines: [['Spindle repair', '1', '3975.00']] }));
    expect(await s.kinds(id)).toEqual(['order_missing']);
    await s.amy.put(`invoices/${id}`, await s.form(id, { orderNumber: '77001' }));
    expect(await s.kinds(id)).toEqual(['order_unknown']);
    await s.order('77001', s.cascade, [['Spindle repair', '1', '3975.00']]);
    expect(await s.see(id)).toMatchObject({ state: 'approval', orderFound: '77001' });
  });

  it('sales tax that is too high', async () => {
    const id = await s.add(fresh({ subtotal: '779.30', tax: '64.29', taxRate: '8.25', total: '843.59', lines: [['Copy paper, case', '12', '46.90'], ['Toner', '2', '108.25']] }));
    expect((await s.see(id)).problems).toMatchObject([{ kind: 'tax', words: { head: 'Cascade Rack & Shelving charged $17.53 more sales tax than your rate.' } }]);
  });

  it('a supplier who is not on file, with a suggestion, until somebody adds or chooses one', async () => {
    await s.supplier('Redline Tools LLC');
    const id = await s.add(fresh({ supplierName: 'Redline Tool Rental' }));
    const v = await s.see(id);
    expect(v.problems).toMatchObject([{ kind: 'supplier_unknown' }]);
    expect(v.problems[0].words.why).toContain('Redline Tools LLC');
    const added = await s.supplier('Redline Tool Rental');
    // Adding the supplier is not enough: a person says that this invoice belongs to it.
    await s.amy.put(`invoices/${id}`, await s.form(id, { supplierId: added }));
    expect((await s.see(id)).state).toBe('approval');
  });

  it('nobody can approve, until the approver has a stand-in', async () => {
    const day = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
    await s.tom.put(`people/${s.tom.id}/absence`, { from: day(-2), to: day(10), standInId: null });
    const id = await s.add(fresh());
    const v = await s.see(id);
    expect(v).toMatchObject({ state: 'approval', problems: [{ kind: 'approver', tone: 'sky' }] });
    expect(v.problems[0].words.head).toMatch(/^Nobody can approve Cascade Rack & Shelving until \w+ \d+\.$/);
    await s.tom.put(`people/${s.tom.id}/absence`, { from: day(-2), to: day(10), standInId: s.laura.id });
    const { Flow } = await import('../src/modules/invoices/flow.js');
    await s.w.app.get(Flow).everyHour();
    expect(await s.see(id)).toMatchObject({ problems: [], approval: { steps: [{ tasks: [{ name: 'Laura Simmons', insteadOf: 'Tom Reyes' }] }] } });
    await s.tom.delete(`people/${s.tom.id}/absence`);
    await s.w.app.get(Flow).everyHour();
    expect((await s.see(id)).approval.steps[0].tasks).toMatchObject([{ name: 'Tom Reyes', state: 'open' }]);
  });
});

describe('pages that are hard to read', () => {
  it('wait for a person, who confirms or corrects, and teaches the reader', async () => {
    const id = await s.add(fresh({ total: '945.00', confidence: { total: 0.4, number: 0.6 } }));
    const v = await s.see(id);
    expect(v.problems).toMatchObject([{ kind: 'unsure' }]);
    expect(v.unsure).toEqual(['number', 'total']);
    expect(v.found.total).toMatchObject({ value: '945.00', confidence: 0.4 });
    await s.amy.put(`invoices/${id}`, await s.form(id, { total: '954.00', confirmed: true }));
    expect((await s.see(id)).state).toBe('approval');
    await s.w.drain();
    expect(await s.w.db.selectFrom('suppliers').select('layout').where('id', '=', s.cascade).executeTakeFirst()).toMatchObject({ layout: { total: '954.00' } });
  });
  it('can also be typed in completely', async () => {
    const [f] = await s.amy.upload(s.mfg, { content: 'damaged' });
    await s.w.drain();
    const v = await s.see(f!.id!);
    expect(v).toMatchObject({ state: 'checks', readingProblem: 'This file is damaged and cannot be opened.', problems: [{ kind: 'missing' }] });
    await s.amy.put(`invoices/${f!.id}`, await s.form(f!.id!, { supplierId: s.cascade, number: 'TYPED-1', date: '2026-05-05', subtotal: '10.00', total: '10.00', lines: [{ description: 'Bolts', quantity: '10', unitPrice: '1', amount: '10.00' }] }));
    expect((await s.see(f!.id!)).state).toBe('approval');
  });
  it('are refused when they are something else', async () => {
    const r = await s.amy.upload(s.mfg, { name: 'good.pdf', content: fresh() }, { name: 'virus.pdf', content: Buffer.from('MZ this is a program') }, { name: 'empty.pdf', content: Buffer.alloc(0) });
    expect(r[0]!.id).toBeTruthy();
    expect(r[1]!.error).toBe('virus.pdf is not a PDF, PNG, JPG or TIFF file, whatever its name says.');
    expect(r[2]!.error).toContain('empty');
  });
});

describe('changing', () => {
  it('never overwrites somebody else, and starts the approval again', async () => {
    const id = await s.add(fresh());
    const mine = await s.form(id);
    await s.marcus.put(`invoices/${id}`, await s.form(id, { dueDate: '2027-05-05' }));
    expect((await s.amy.send('PUT', `invoices/${id}`, mine)).body.error.code).toBe('changed');
    const v = await s.see(id);
    expect(v.history.map((h: { action: string }) => h.action)).toContain('invoice.approval_restarted');
    expect((await s.tom.send('POST', `invoices/${id}/approve`, { version: v.version - 1 })).body.error.code).toBe('changed');
  });
  it('can take out what the approval needs, and then the approval waits', async () => {
    for (const change of [{ number: null }, { date: null }, { total: null }, { supplierId: null, supplierName: 'Somebody New' }]) {
      const id = await s.add(fresh());
      expect((await s.amy.send('PUT', `invoices/${id}`, await s.form(id, change))).status, JSON.stringify(change)).toBe(200);
      expect(await s.see(id), JSON.stringify(change)).toMatchObject({ state: 'checks', problems: [{ kind: 'supplierId' in change ? 'supplier_unknown' : 'missing' }] });
    }
  });
  it('is over once it is approved or rejected', async () => {
    const id = await s.add(fresh());
    await s.tom.post(`invoices/${id}/approve`, { version: (await s.see(id)).version });
    expect((await s.amy.send('PUT', `invoices/${id}`, await s.form(id, { total: '1.00' }))).status).toBe(409);
    expect((await s.marcus.send('POST', `invoices/${id}/reject`, { reason: 'x' })).status).toBe(409);
    expect((await s.tom.send('POST', `invoices/${id}/approve`, { version: 1 })).status).toBe(409);
  });
  it('can be turned around by the AP lead after a rejection', async () => {
    const id = await s.add(fresh());
    await s.tom.post(`invoices/${id}/refuse`, { reason: 'We never got this', version: (await s.see(id)).version });
    expect(await s.see(id)).toMatchObject({ state: 'rejected', endedReason: 'We never got this' });
    expect((await s.amy.send('POST', `invoices/${id}/reopen`, { reason: 'x' })).status).toBe(403);
    await s.marcus.post(`invoices/${id}/reopen`, { reason: 'It was in the other warehouse' });
    expect((await s.see(id)).state).toBe('approval');
  });
});

describe('who sees and does what', () => {
  it('stays inside the company', async () => {
    const id = await s.add(fresh());
    const other = await s.w.person('Other Lead', [{ role: 'lead', companyId: s.log }]);
    const problem = '00000000-0000-4000-8000-000000000000';
    for (const [m, u, b] of [['GET', '', undefined], ['GET', '/file', undefined], ['PUT', '', await s.form(id)], ['POST', '/reject', { reason: 'x' }], ['POST', '/comments', { text: 'x' }], ['POST', `/problems/${problem}/accept`, { reason: 'x' }], ['POST', '/approve', { version: 1 }]] as const)
      expect((await other.send(m, `invoices/${id}${u}`, b)).status, `${m} ${u}`).toBe(404);
    expect((await other.get('invoices?size=200')).total).toBe(0);
    expect((await other.get('invoices/stuck')).total).toBe(0);
    expect((await other.send('GET', `invoices?companyId=${s.mfg}`)).status).toBe(404);
    expect((await s.amy.send('PUT', `invoices/${id}`, await s.form(id, { companyId: s.log }))).status).toBe(200);
    const admin = await s.w.person('An Admin', ['admin']);
    expect((await admin.send('GET', `invoices/${id}`)).status).toBe(403);
  });
  it('gives the file back untouched and harmless', async () => {
    const content = fresh();
    const id = await s.add(content);
    const r = await s.tom.send('GET', `invoices/${id}/file`);
    expect(Buffer.from(r.body as Buffer).toString()).toBe(`%PDF-${JSON.stringify(content)}`);
    expect(r.headers['content-disposition']).toContain('attachment');
    expect(r.headers['content-security-policy']).toContain('sandbox');
  });
  it('shows the longest wait first, with counts for each kind of trouble', async () => {
    const r = await s.marcus.get('invoices/stuck?size=200');
    expect(r.total).toBe(r.rows.length);
    expect(r.rows.map((x: { since: string }) => x.since)).toEqual([...r.rows.map((x: { since: string }) => x.since)].sort());
    const sum = Object.values(r.groups as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(sum).toBeGreaterThanOrEqual(r.total);
    const fraud = await s.marcus.get('invoices/stuck?group=fraud');
    expect(fraud.rows.every((x: { problem: { group: string } }) => x.problem.group === 'fraud')).toBe(true);
    const mine = await s.dana.get('invoices/stuck?mine=true');
    expect(mine.rows.every((x: { problem: { owner: { name: string } } }) => x.problem.owner.name === 'You')).toBe(true);
  });
  it('reminds, hands over, and asks the supplier only at the address on file', async () => {
    const id = await s.add(fresh({ subtotal: '5000.00', tax: '0', total: '5000.00', lines: [['Mystery', '1', '5000.00']] }));
    const p = (await s.see(id)).problems[0];
    expect(await s.marcus.post(`invoices/${id}/problems/${p.id}/remind`)).toEqual({ name: 'Dana Ortiz' });
    expect((await s.marcus.send('POST', `invoices/${id}/problems/${p.id}/remind`)).status).toBe(409);
    expect((await s.marcus.send('POST', `invoices/${id}/problems/${p.id}/give`, { userId: s.tom.id })).status).toBe(422);
    await s.marcus.post(`invoices/${id}/problems/${p.id}/give`, { userId: s.amy.id, note: 'Do you know this one?' });
    expect((await s.w.mailTo(s.amy.email)).body).toContain('Do you know this one?');
    expect((await s.amy.send('POST', `invoices/${id}/ask-supplier`, { to: 'thief@evil.test', subject: 'x', text: 'x' })).status).toBe(422);
    await s.amy.post(`invoices/${id}/ask-supplier`, { to: 'billing@cascaderackshelving.test', subject: 'Order number for CR-9', text: 'Which order is this?' });
  });
});

describe('which company is meant', () => {
  const page = (number: string, billTo?: string) => ({ ...s.good, number, orderNumber: null, subtotal: '100.00', tax: '6.00', total: '106.00', lines: [['Small thing', '1', '100.00']], ...(billTo ? { billTo } : {}) });
  it('can be left to the page by somebody who works for all of them', async () => {
    const [f] = await s.amy.upload({ companyId: s.mfg, byPage: true }, { content: page('WC-1', 'Northfield Logistics') });
    const [g] = await s.amy.upload({ companyId: s.mfg, byPage: true }, { content: page('WC-2') });
    await s.w.drain();
    expect(await s.see(f!.id!)).toMatchObject({ companyId: s.log, problems: [] });
    expect((await s.see(g!.id!)).problems[0]).toMatchObject({ kind: 'unsure', facts: { fields: ['company'] } });
    const one = await s.w.person('One Company', [{ role: 'clerk', companyId: s.mfg }]);
    await expect(one.upload({ companyId: s.mfg, byPage: true }, { content: page('WC-3') })).rejects.toThrow('422');
  });
  it('is asked about when the page names another one than the person chose', async () => {
    const id = await s.add({ ...page('WC-4', 'Northfield Logistics'), subtotal: '200.00', tax: '12.00', total: '212.00', lines: [['Larger thing', '1', '200.00']] });
    const v = await s.see(id);
    expect(v).toMatchObject({ companyId: s.mfg, problems: [{ kind: 'unsure', facts: { fields: ['company'] } }] });
    await s.amy.put(`invoices/${id}`, await s.form(id, { companyId: s.log, confirmed: true }));
    expect(await s.see(id)).toMatchObject({ companyId: s.log, problems: [] });
  });
});

describe('accounts', () => {
  it('are remembered from the last invoices of a supplier', async () => {
    const account = async (number: string) => (await s.w.db.insertInto('accounts').values({ companyId: s.log, number, name: `Account ${number}` }).returning('id').executeTakeFirstOrThrow()).id;
    const [paper, toner] = [await account('6100'), await account('6200')];
    await s.supplier('Summit Office Products');
    const bill = (number: string, ...lines: [string, string][]) => { const total = lines.reduce((n, [, a]) => n + Number(a), 0).toFixed(2); return { supplierName: 'Summit Office Products', number, date: '2027-01-02', total, subtotal: total, lines: lines.map(([d, a]) => [d, '1', a]) }; };
    const coded = async (id: string) => (await s.see(id)).lines.map((l: { accountNumber: string | null }) => l.accountNumber);
    const first = await s.add(bill('SU-1', ['Copy paper', '40.00'], ['Toner', '60.00']), s.amy, s.log);
    const form = await s.form(first);
    await s.amy.put(`invoices/${first}`, { ...form, lines: form.lines.map((l: object, i: number) => ({ ...l, accountId: i ? toner : paper })) });
    const second = await s.add(bill('SU-2', ['TONER', '61.00'], ['Copy paper', '43.00'], ['Something new', '9.00']), s.amy, s.log);
    expect(await coded(second)).toEqual(['6200', '6100', null]);
    // An account that nobody may use any more is not suggested either.
    await s.w.db.updateTable('accounts').set({ active: false }).where('id', '=', toner).execute();
    const third = await s.add(bill('SU-3', ['Toner', '62.00'], ['Something new', '11.00']), s.amy, s.log);
    expect(await coded(third)).toEqual(['6100', '6100']);
  });
});

it('compares the number of a scan with how this supplier usually writes it', async () => {
  const supplier = 'Patterned Supply';
  await s.supplier(supplier);
  let n = 0;
  // Each with its own day and amount, or they would look like the same invoice sent twice.
  const scan = (number: string, more: object = {}) => { n += 1; const net = `${n * 100}.00`; return s.add({ ...s.good, supplierName: supplier, number, date: `2026-1${n % 2}-0${n}`, dueDate: '2027-02-01', orderNumber: undefined, subtotal: net, tax: `${n * 6}.00`, total: `${n * 106}.00`, lines: [[`Part ${n}`, '1', net]], engine: 'ocr', ...more }); };
  // The first ones have nothing to be compared with.
  for (const n of ['S1361497.001', 'S1361512.001', 'S1361599.002']) expect(await s.kinds(await scan(n))).not.toContain('unsure');
  const odd = await scan('51361700.001');
  expect(await s.kinds(odd)).toContain('unsure');
  expect((await s.see(odd)).unsure).toEqual(['number']);
  // Written as always, or not from a scan at all.
  expect(await s.kinds(await scan('S1361701.001'))).not.toContain('unsure');
  expect(await s.kinds(await scan('51361702.001', { engine: 'text' }))).not.toContain('unsure');
});

it('counts where the invoices are, and only those of the own companies', async () => {
  const all = await s.marcus.get('invoices/states');
  for (const [state, n] of Object.entries(all)) expect((await s.marcus.get(`invoices?state=${state}`)).total, state).toBe(n);
  expect(Object.values(all as Record<string, number>).reduce((a, b) => a + b, 0)).toBe((await s.marcus.get('invoices')).total);
  const clerk = await s.w.person('Logistics Clerk', [{ role: 'clerk', companyId: s.log }]);
  expect(await clerk.get('invoices/states')).toEqual(await s.marcus.get(`invoices/states?companyId=${s.log}`));
  expect((await clerk.send('GET', `invoices/states?companyId=${s.mfg}`)).status).toBe(404);
});

