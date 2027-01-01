import { beforeAll, expect, it } from 'vitest';
import { northfield, type Scene } from './scene.js';

let s: Scene;
const OLD = { routing: '072000326', account: '1234504471' };
const NEW = { routing: '021000021', account: '9988779036' };
beforeAll(async () => { s = await northfield(); await s.rules(s.simple); });
let n = 0;
const bill = (bank?: typeof OLD) => ({ supplierName: 'Cascade Rack & Shelving', number: `BK-${(n += 1)}`, date: new Date(Date.UTC(2020, 0, 1 + n * 7)).toISOString().slice(0, 10), subtotal: '100.00', total: '100.00', lines: [[`Thing ${n}`, '1', '100.00']], ...(bank ? { routingNumber: bank.routing, accountNumber: bank.account } : {}) });
const change = async () => (await s.marcus.get(`suppliers/${s.cascade}`)).bankChanges[0];
const call = { number: '+1 419 555 0100', person: 'Jean Miller in accounting' };

it('takes two people and a phone call to put an account on file', async () => {
  const id = await s.add(bill(OLD));
  expect((await s.see(id)).problems).toMatchObject([{ kind: 'bank', words: { head: 'The bank details of Cascade Rack & Shelving were never confirmed.' } }]);
  const c = await change();
  expect(c).toMatchObject({ last4: '4471', state: 'open' });
  expect((await s.marcus.send('POST', `suppliers/bank-changes/${c.id}/confirm`)).status).toBe(422);
  await s.marcus.post(`suppliers/bank-changes/${c.id}/called`, call);
  expect((await s.marcus.send('POST', `suppliers/bank-changes/${c.id}/confirm`)).body.error.message).toContain('second person');
  expect((await s.amy.send('POST', `suppliers/bank-changes/${c.id}/confirm`)).status).toBe(403);
  await expect(s.w.owner.query("update app.bank_changes set state = 'confirmed', decided_by = called_by where id = $1", [c.id])).rejects.toThrow('two_people');
  await s.priya.post(`suppliers/bank-changes/${c.id}/confirm`);
  expect(await s.see(id)).toMatchObject({ state: 'approval', problems: [] });
  expect((await s.see(await s.add(bill(OLD)))).problems).toEqual([]);
});

it('holds an invoice with another account, and one without any goes on', async () => {
  const bad = await s.add(bill(NEW));
  expect((await s.see(bad)).problems).toMatchObject([{ kind: 'bank', tone: 'coral', canAccept: false, words: { compare: { rows: [['Account ends', '4471', '9036']] } } }]);
  expect((await s.see(await s.add(bill()))).state).toBe('approval');
  expect((await s.marcus.send('POST', `invoices/${bad}/problems/${(await s.see(bad)).problems[0].id}/accept`, { reason: 'Looks fine' })).status).toBe(422);
  await s.marcus.post(`suppliers/bank-changes/${(await change()).id}/refuse`, { note: 'They never changed it. Fraud.' });
  expect((await s.see(bad)).problems).toMatchObject([{ kind: 'bank' }]);
  // The same account on the next invoice does not start a new round.
  await s.add(bill(NEW));
  expect((await s.marcus.get(`suppliers/${s.cascade}`)).bankChanges.filter((c: { last4: string }) => c.last4 === '9036')).toHaveLength(1);
});

it('replaces the old account only when the new one is confirmed', async () => {
  const { id } = await s.amy.post(`suppliers/${s.cascade}/bank`, { bankName: 'Other Bank', routing: NEW.routing, account: NEW.account });
  await s.marcus.post(`suppliers/bank-changes/${id}/called`, call);
  expect((await s.marcus.get(`suppliers/${s.cascade}`)).bankAccounts).toMatchObject([{ last4: '4471', active: true }]);
  await s.paul.post(`suppliers/bank-changes/${id}/confirm`);
  const now = (await s.marcus.get(`suppliers/${s.cascade}`)).bankAccounts;
  expect(now.filter((b: { active: boolean }) => b.active)).toMatchObject([{ last4: '9036', confirmedBy: 'Paul Grant' }]);
  expect((await s.see(await s.add(bill(OLD)))).problems).toMatchObject([{ kind: 'bank' }]);
});

it('never keeps or shows an account number in plain text', async () => {
  const id = await s.add(bill(OLD));
  for (const url of [`invoices/${id}`, `suppliers/${s.cascade}`, 'suppliers', 'invoices/stuck']) expect(JSON.stringify(await s.marcus.get(url)), url).not.toContain(OLD.account);
  const { rows } = await s.w.owner.query<{ t: string }>("select table_name as t from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE'");
  for (const { t } of rows) {
    const all = await s.w.owner.query(`select string_agg(x::text, ' ') as text from app.${t} x`);
    for (const secret of [OLD.account, NEW.account, Buffer.from(OLD.account).toString('hex')]) expect(all.rows[0].text?.includes(secret) ?? false, `${t} holds ${secret}`).toBe(false);
  }
});

it('refuses wrong numbers and a second supplier with the same tax ID', async () => {
  expect((await s.amy.send('POST', `suppliers/${s.cascade}/bank`, { routing: '021000022', account: '12345678' })).body.error.fields.routing).toContain('not a valid routing number');
  const me = await s.marcus.get(`suppliers/${s.cascade}`);
  await s.marcus.put(`suppliers/${s.cascade}`, { ...me, companies: [], taxId: '38-1234567' });
  expect(await s.marcus.get(`suppliers/${s.cascade}`)).toMatchObject({ taxIdLast4: '4567' });
  expect((await s.marcus.send('POST', 'suppliers', { name: 'Cascade Twin', taxId: '381234567' })).body.error.message).toContain('same tax ID');
});

it('blocks a supplier, and everything of theirs waits', async () => {
  const id = await s.add(bill());
  const me = await s.marcus.get(`suppliers/${s.cascade}`);
  expect((await s.amy.send('PUT', `suppliers/${s.cascade}`, { ...me, companies: [], blockedReason: 'Dispute' })).status).toBe(403);
  await s.marcus.put(`suppliers/${s.cascade}`, { ...me, companies: [], blockedReason: 'Dispute about deliveries' });
  expect((await s.see(id)).problems).toMatchObject([{ kind: 'supplier_blocked' }]);
  expect((await s.marcus.send('PUT', `suppliers/${s.cascade}`, { ...me, companies: [] })).body.error.code).toBe('changed');
});

it('does not let somebody confirm an account that they typed into an invoice themselves', async () => {
  const supplierId = await s.supplier('Harbor Tools');
  const id = await s.add({ ...bill(), supplierName: 'Harbor Tools' });
  await s.marcus.put(`invoices/${id}`, await s.form(id, { bank: NEW }));
  expect(await s.kinds(id)).toEqual(['bank']);
  const [c] = (await s.marcus.get(`suppliers/${supplierId}`)).bankChanges;
  expect(c).toMatchObject({ enteredBy: 'Marcus Bell', state: 'open' });
  await s.amy.post(`suppliers/bank-changes/${c.id}/called`, call);
  expect((await s.marcus.send('POST', `suppliers/bank-changes/${c.id}/confirm`)).status).toBe(403);
  await s.priya.post(`suppliers/bank-changes/${c.id}/confirm`);
  expect(await s.kinds(id)).toEqual([]);
});
