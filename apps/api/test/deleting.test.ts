// What goes after years, what has to stay, and what remains of it. Time is moved by changing dates in the database.
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { AuditService } from '../src/modules/audit/audit.controller.js';
import { prune } from '../src/ops/backup.js';
import { Worker } from '../src/worker.js';
import { northfield, type Scene } from './scene.js';
import { urlOf } from './setup.js';
import type { Client } from './world.js';

let s: Scene;
let admin: Client;
const sql = (text: string, ...values: unknown[]) => s.w.owner.query(text, values).then((r) => r.rows);
const night = () => s.w.app.get(Worker).handlers.tidy.run({}, { id: '1', lastTry: true, signal: new AbortController().signal });
const settings = (change: object) => admin.get('settings').then(({ name, timeZone, codesRequired, passwordSignIn, version }) => admin.send('PUT', 'settings', { name, timeZone, codesRequired, passwordSignIn, version, ...change }));
const year = new Date().getFullYear();
/** As if everything about it had happened in the middle of that year. */
const inYear = async (id: string, y: number) => {
  await sql(`update app.invoices set received_at = make_date($2, 7, 1), read_at = make_date($2, 7, 1), approved_at = case when approved_at is null then null else make_date($2, 7, 2) end, posted_at = case when posted_at is null then null else make_date($2, 7, 3) end where id = $1`, id, y);
  await sql('update app.problems set opened_at = make_date($2, 7, 1), ended_at = case when ended_at is null then null else make_date($2, 7, 1) end where invoice_id = $1', id, y);
  await sql('update app.approvals set started_at = make_date($2, 7, 1), ended_at = case when ended_at is null then null else make_date($2, 7, 2) end where invoice_id = $1', id, y);
};
let n = 0;
const ended = async (y: number, how: 'rejected' | 'posted' = 'rejected') => {
  const id = await s.add({ ...s.good, number: `OLD-${(n += 1)}`, orderNumber: undefined, subtotal: '10.00', tax: '0.60', total: '10.60', lines: [[`Thing ${n}`, '1', '10.00']] });
  await s.marcus.post(`invoices/${id}/comments`, { text: 'Please look at this' });
  if (how === 'rejected') await s.marcus.post(`invoices/${id}/reject`, { reason: 'Not ours', version: (await s.see(id)).version });
  else await sql(`update app.invoices set state = 'posted', approved_at = now(), posted_at = now() where id = $1`, id);
  await inYear(id, y);
  return id;
};
const there = async (id: string) => (await s.marcus.send('GET', `invoices/${id}`)).status === 200;
const placeOf = async (id: string) => (await sql('select f.place from app.invoices i join app.files f on f.id = i.file_id where i.id = $1', id))[0].place as string;
const stored = (place: string) => existsSync(path.join(s.w.config.FILES_DIR!, place));

beforeAll(async () => {
  s = await northfield();
  await s.rules(s.simple);
  admin = await s.w.person('Group Admin', ['admin']);
  await s.w.person('Ruth Alvarez', ['auditor']);
});

describe('finished invoices', () => {
  it('stay without an end until somebody decides otherwise', async () => {
    const id = await ended(year - 20);
    await night();
    expect(await there(id)).toBe(true);
    await sql('delete from app.invoices where id = $1', id);
  });

  it('go only a month after the decision, and everybody who looks after the books is told', async () => {
    const id = await ended(year - 9);
    expect((await settings({ keepYears: 3 })).status).toBe(422);
    expect((await s.priya.send('PUT', 'settings', { keepYears: 7 })).status).toBe(403);
    const r = await settings({ keepYears: 7 });
    expect(r.body).toMatchObject({ keepYears: 7, oldEnough: 1 });
    const days = (Date.parse(r.body.deleteFrom) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(28);
    expect(days).toBeLessThan(31);
    for (const who of [s.priya.email, s.paul.email]) expect(await s.w.mailTo(who)).toMatchObject({ subject: 'Finished invoices will be deleted after 7 years', body: expect.stringContaining('talk to Group Admin before that day') });
    expect((await sql("select 1 from app.mails where to_address like 'ruth%' and subject like 'Finished invoices%'"))).toHaveLength(1);
    await night();
    expect(await there(id)).toBe(true);
    await sql('update app.settings set delete_from = app.today()');
    await night();
    expect(await there(id)).toBe(false);
  });

  it('count from the end of the year in which the last thing happened', async () => {
    // Kept for seven years: this year, the ones that were finished eight years ago go, and not those of seven years ago.
    const [gone, stays, decidedLater, posted] = [await ended(year - 8), await ended(year - 7), await ended(year - 8), await ended(year - 8, 'posted')];
    await sql('update app.approvals set ended_at = make_date($2, 1, 1) where invoice_id = $1', decidedLater, year - 7);
    await night();
    expect(await Promise.all([gone, stays, decidedLater, posted].map(there))).toEqual([false, true, true, false]);
  });

  it('stay while they are not finished, or belong to an order that is still open', async () => {
    const open = await s.add({ ...s.good, number: 'OPEN-1', orderNumber: undefined });
    await inYear(open, year - 12);
    const id = await ended(year - 12, 'posted');
    const [order] = await sql("select id from app.orders where number = '10482'");
    await sql('update app.invoices set order_id = $2 where id = $1', id, order.id);
    await night();
    expect([await there(open), await there(id)]).toEqual([true, true]);
    await sql("update app.orders set state = 'closed' where id = $1", order.id);
    await night();
    expect([await there(open), await there(id)]).toEqual([true, false]);
    await sql("update app.orders set state = 'open' where id = $1", order.id);
  });

  it('take their page, decisions and comments along, and leave a whole audit trail', async () => {
    const id = await ended(year - 10);
    const place = await placeOf(id);
    expect(stored(place)).toBe(true);
    const before = Number((await sql('select count(*) as n from app.audit_log'))[0].n);
    await night();
    expect(stored(place)).toBe(false);
    for (const t of ['invoice_lines', 'problems', 'comments', 'approvals', 'invoice_hands']) expect(await sql(`select 1 from app.${t} where invoice_id = $1`, id), t).toEqual([]);
    expect(await sql('select 1 from app.files where place = $1', place)).toEqual([]);
    expect(await sql('select stored from app.gone_files where place = $1', place)).toEqual([{ stored: false }]);
    const trail = await sql('select action, actor_name, label from app.audit_log where entity_id = $1 order by seq', id);
    expect(trail.at(-1)).toMatchObject({ action: 'invoice.deleted', actor_name: 'Apex AP', label: expect.stringMatching(/^OLD-/) });
    expect(trail.length).toBeGreaterThan(2);
    expect(Number((await sql('select count(*) as n from app.audit_log'))[0].n)).toBeGreaterThan(before);
    expect(await sql('select * from app.audit_check(1)')).toEqual([]);
    await s.w.app.get(AuditService).mark();
  });

  it('keep the page while another invoice stands on it', async () => {
    const [a, b] = [await ended(year - 10), await ended(year - 2)];
    const place = await placeOf(a);
    await sql('update app.invoices set file_id = (select file_id from app.invoices where id = $2) where id = $1', b, a);
    await night();
    expect([await there(a), await there(b), stored(place)]).toEqual([false, true, true]);
  });

  it('go on in the next night when the storage did not answer', async () => {
    const id = await ended(year - 10);
    const place = await placeOf(id);
    await sql("insert into app.gone_files (place) values ('2000/01/was-never-there.pdf')");
    await night();
    expect(stored(place)).toBe(false);
    expect(await sql('select 1 from app.gone_files where stored')).toEqual([]);
  });

  it('wait again when the time gets shorter, go on when it gets longer, and stop at once', async () => {
    expect((await settings({ keepYears: 5 })).body.deleteFrom > new Date().toISOString().slice(0, 10)).toBe(true);
    await sql('update app.settings set delete_from = app.today()');
    const [{ delete_from: begun }] = await sql('select delete_from::text from app.settings');
    expect((await settings({ keepYears: 10 })).body.deleteFrom).toBe(begun);
    // Something else is saved: nothing about this changes, and nobody gets an email.
    const mails = Number((await sql("select count(*) as n from app.mails where subject like '%nvoices%'"))[0].n);
    expect((await settings({ name: 'Northfield Group' })).body).toMatchObject({ keepYears: 10, deleteFrom: begun });
    expect(Number((await sql("select count(*) as n from app.mails where subject like '%nvoices%'"))[0].n)).toBe(mails);
    expect((await settings({ keepYears: null })).body).toMatchObject({ keepYears: null, deleteFrom: null, oldEnough: 0 });
    expect((await s.w.mailTo(s.priya.email)).subject).toBe('Invoices are not deleted any more');
    const id = await ended(year - 20);
    await night();
    expect(await there(id)).toBe(true);
  });
});

it('takes suppliers and orders along that nothing belongs to any more, but not what the ERP still has', async () => {
  const names = ['Gone Supplies', 'Busy Supplies', 'Known Supplies', 'Changed Supplies'];
  const [gone, busy, known, changed] = await Promise.all(names.map((name) => s.supplier(name)));
  await s.order('OLD-ORDER', gone!, [['x', '1', '1.00']]);
  await s.order('NEW-ORDER', busy!, [['x', '1', '1.00']]);
  await sql("update app.orders set state = 'closed', updated_at = make_date($1, 7, 1) where number = 'OLD-ORDER'", year - 10);
  await sql('update app.suppliers set created_at = make_date($1, 7, 1) where id = any($2)', year - 10, [gone, busy, known, changed]);
  await sql("insert into app.supplier_companies (supplier_id, company_id, erp_id) values ($1, $2, 'V-1') on conflict (supplier_id, company_id) do update set erp_id = 'V-1'", known, s.mfg);
  await sql("insert into app.bank_changes (supplier_id, routing, account, mac, last4) values ($1, 'x', 'x', 'x', '1111')", changed);
  await settings({ keepYears: 7 });
  await sql('update app.settings set delete_from = app.today()');
  await night();
  expect((await sql('select name from app.suppliers where name = any($1) order by name', names)).map((r) => r.name)).toEqual(['Busy Supplies', 'Changed Supplies', 'Known Supplies']);
  expect(await sql("select number from app.orders where number like '%-ORDER'")).toEqual([{ number: 'NEW-ORDER' }]);
  expect((await sql("select action from app.audit_log where action in ('order.deleted', 'supplier.deleted') order by action")).map((r) => r.action)).toContain('supplier.deleted');
});

it('lets go of a page in the backup once no copy of the database there is from before', async () => {
  const owner = urlOf('apex_owner', new URL(s.w.config.DATABASE_URL).pathname.slice(1));
  const dir = mkdtempSync(path.join(tmpdir(), 'apex-prune-'));
  const page = path.join(dir, 'files', '2020/01/a.pdf.apexbk');
  mkdirSync(path.dirname(page), { recursive: true });
  writeFileSync(page, 'sealed');
  const copy = (ageInDays: number) => { const name = `db-${new Date(Date.now() - ageInDays * 86_400_000).toISOString().slice(0, 19).replace(/:/g, '')}`; for (const end of ['json', 'apexbk']) writeFileSync(path.join(dir, `${name}.${end}`), '{}'); };
  await sql("insert into app.gone_files (place, gone_at, stored) values ('2020/01/a.pdf', now() - interval '5 days', false)");
  copy(8);
  copy(1);
  await prune(owner, dir);
  expect(existsSync(page)).toBe(true);
  // A week later only the newer copy is left.
  const other = mkdtempSync(path.join(tmpdir(), 'apex-prune-'));
  mkdirSync(path.dirname(path.join(other, 'files', '2020/01/a.pdf.apexbk')), { recursive: true });
  writeFileSync(path.join(other, 'files', '2020/01/a.pdf.apexbk'), 'sealed');
  writeFileSync(path.join(other, `db-${new Date(Date.now() - 86_400_000).toISOString().slice(0, 19).replace(/:/g, '')}.json`), '{}');
  await prune(owner, other);
  expect(existsSync(path.join(other, 'files', '2020/01/a.pdf.apexbk'))).toBe(false);
  expect(await sql("select 1 from app.gone_files where place = '2020/01/a.pdf'")).toEqual([]);
});

describe('the details of somebody who left', () => {
  it('can be taken out, and what they decided stays', async () => {
    const lee = await s.w.person('Lee Former', ['approver'], { title: 'Plant manager', approvalLimit: '5000' });
    const id = await s.add({ ...s.good, number: 'LEE-1', orderNumber: undefined });
    await sql('insert into app.comments (invoice_id, user_id, text) values ($1, $2, $3)', id, lee.id, 'Fine with me');
    const remove = (who: Client) => who.send('POST', `people/${lee.id}/remove-details`);
    expect((await remove(s.priya)).status).toBe(403);
    expect((await remove(admin)).body).toMatchObject({ error: { message: 'Switch this person off first.' } });
    await admin.post(`people/${lee.id}/switch-off`);
    expect((await remove(admin)).status).toBe(204);
    expect((await remove(admin)).status).toBe(204);
    const [row] = await sql('select * from app.users where id = $1', lee.id);
    expect(JSON.stringify(row)).not.toMatch(/lee|plant/i);
    expect(row).toMatchObject({ title: null, password_hash: null, codes_secret: null, approval_limit: null, active: false });
    for (const t of ['sessions', 'mail_tokens', 'absences', 'identities', 'recovery_codes']) expect(await sql(`select 1 from app.${t} where user_id = $1`, lee.id), t).toEqual([]);
    expect(await sql("select 1 from app.mails where to_address ilike 'lee%'")).toEqual([]);
    expect((await s.see(id)).comments[0]).toMatchObject({ text: 'Fine with me', by: expect.stringMatching(/^Former colleague [0-9a-f]{6}$/) });
    // It happened once, and the new entry does not repeat the name.
    const entries = await sql("select label, data from app.audit_log where action = 'person.details_removed'");
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries)).not.toContain('Lee');
  });
  it('do not come back, but the person can be added again', async () => {
    const [{ id }] = await sql("select id from app.users where name like 'Former colleague%'");
    expect((await admin.send('POST', `people/${id}/switch-on`)).status).toBe(409);
    expect((await admin.send('PUT', `people/${id}`, { name: 'Lee Former', email: 'lee@northfield.test', grants: [{ role: 'approver', companyId: null }] })).status).toBe(409);
    expect((await admin.send('POST', 'people', { name: 'Lee Former', email: 'lee.former@northfield.test', grants: [{ role: 'approver', companyId: null }] })).status).toBeLessThan(300);
  });
  it('of somebody in another company are not for the administrator of one', async () => {
    const both = await s.w.person('Both Companies', [{ role: 'clerk', companyId: s.mfg }, { role: 'clerk', companyId: s.log }]);
    const one = await s.w.person('One Admin', [{ role: 'admin', companyId: s.mfg }]);
    await admin.post(`people/${both.id}/switch-off`);
    expect((await one.send('POST', `people/${both.id}/remove-details`)).status).toBe(403);
  });
});
