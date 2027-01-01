import { randomInt } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import type { Rule } from '@apex/shared';
import { sql } from 'kysely';
import { Actor, SYSTEM } from '../core/actor.js';
import { Database } from '../core/db.js';
import { Work } from '../core/work.js';
import { ApprovalsService } from '../modules/approvals/approvals.service.js';
import { RulesService } from '../modules/approvals/rules.service.js';
import { hashPassword } from '../modules/auth/passwords.js';
import { PostingService } from '../modules/erp/posting.service.js';
import { InvoicesService } from '../modules/invoices/invoices.service.js';
import { ReadingService } from '../modules/invoices/reading.js';
import { OrdersService } from '../modules/orders/orders.controller.js';
import { SuppliersService } from '../modules/suppliers/suppliers.service.js';
import { type DemoInvoice, draw } from './draw.js';

const iso = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
const WORDS = ['amber', 'canoe', 'harbor', 'maple', 'pebble', 'lantern', 'orchard', 'velvet', 'thunder', 'meadow', 'copper', 'willow'];

/** Fills an empty installation with Northfield, an invented group of companies, and sends real pages through the real product. */
export async function demo(app: INestApplicationContext, say: (line: string) => void): Promise<void> {
  const k = app.get(Database).k;
  if (await k.selectFrom('companies').select('id').limit(1).executeTakeFirst()) throw new Error('This installation already has companies. The demo data is only for an empty one.');
  const work = app.get(Work);
  const password = Array.from({ length: 4 }, () => WORDS[randomInt(WORDS.length)]).join(' ');
  const passwordHash = await hashPassword(password);

  // ------------------------------------------ companies and people
  await k.updateTable('settings').set({ name: 'Northfield', timeZone: 'America/Detroit' }).execute();
  const place = { street: '4100 Northfield Blvd', city: 'Grand Rapids', state: 'MI', zip: '49512', taxRate: '6', orderNeededAbove: '2500' };
  const company = async (name: string, code: string) => (await k.insertInto('companies').values({ name, code, ...place }).returning('id').executeTakeFirstOrThrow()).id;
  const mfg = await company('Northfield Manufacturing', 'MFG');
  const log = await company('Northfield Logistics', 'LOG');
  const dis = await company('Northfield Distribution', 'DIS');
  const names = { [mfg]: 'Northfield Manufacturing', [log]: 'Northfield Logistics', [dis]: 'Northfield Distribution' };
  for (const [companyId, list] of [[mfg, ['Production', 'Maintenance']], [log, ['Transport', 'Office']], [dis, ['Warehouse']]] as const) await k.insertInto('departments').values(list.map((name) => ({ companyId, name }))).execute();
  const person = async (name: string, title: string, role: string, more: object = {}) => {
    const { id } = await k.insertInto('users').values({ name, title, email: `${name.toLowerCase().replace(' ', '.')}@northfield.example`, passwordHash, ...more }).returning('id').executeTakeFirstOrThrow();
    await k.insertInto('grants').values({ userId: id, role }).execute();
    const grants = [{ role: role as 'lead', companyId: null }];
    return new Actor('person', id, name, grants);
  };
  const marcus = await person('Marcus Bell', 'AP lead', 'lead');
  const amy = await person('Amy Chen', 'AP clerk', 'clerk');
  const dana = await person('Dana Ortiz', 'Purchasing', 'purchasing');
  const tom = await person('Tom Reyes', 'Plant manager', 'approver');
  const kevin = await person('Kevin Park', 'Logistics director', 'approver');
  const laura = await person('Laura Simmons', 'Operations director', 'approver');
  const priya = await person('Priya Nair', 'Finance controller', 'controller');
  const paul = await person('Paul Grant', 'Group controller', 'controller');
  await person('Dana Whitfield', 'IT', 'admin');
  await person('Ruth Alvarez', 'Internal audit', 'auditor');
  say('10 people in 3 companies');

  // ------------------------------------------ suppliers, with accounts that two people confirmed
  const suppliers = app.get(SuppliersService);
  const make = async (name: string, street: string, city: string, style: 0 | 1 | 2 | 3, account: string, more: { taxId?: string; known?: boolean; ordersNotNeeded?: boolean } = {}) => {
    const s: DemoInvoice['supplier'] & { id?: string; bank: DemoInvoice['bank'] } = { name, street, city, style, phone: `(555) 01${randomInt(10)}-${String(randomInt(10_000)).padStart(4, '0')}`, email: `billing@${name.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '')}.example`, taxId: more.taxId, bank: { name: 'First Harbor Bank', routing: '072000326', account } };
    if (more.known === false) return s;
    const [town, rest] = city.split(', ') as [string, string];
    const { id } = await suppliers.save(marcus, null, { name, email: s.email, phone: s.phone, street, city: town, state: rest.slice(0, 2), zip: rest.slice(3), taxId: more.taxId ?? undefined, termsDays: 30, ordersNotNeeded: more.ordersNotNeeded ?? false, blockedReason: null, companies: [] });
    const { id: change } = await suppliers.addBank(amy, id, { bankName: 'First Harbor Bank', routing: '072000326', account });
    await suppliers.called(marcus, change, { number: s.phone, person: 'Accounting', note: null });
    await suppliers.confirm(priya, change);
    return { ...s, id };
  };
  const cascade = await make('Cascade Rack & Shelving', '2210 Industrial Pkwy', 'Toledo, OH 43612', 0, '4400123318', { taxId: '34-5551201' });
  const ironwood = await make('Ironwood Machine Repair', '88 Foundry Rd', 'Muskegon, MI 49441', 3, '7100446102');
  const bluewater = await make('Bluewater Freight', '1400 Harbor Dr', 'Holland, MI 49423', 1, '5600912290', { taxId: '38-5557740' });
  const meridian = await make('Meridian Packaging', '505 Corrugated Way', 'Kalamazoo, MI 49001', 2, '8800234471', { taxId: '38-5553302' });
  const tricounty = await make('Tri-County Electrical', '37 Depot St', 'Lansing, MI 48906', 0, '3300785527');
  const summit = await make('Summit Office Products', '910 Commerce Ave', 'Plano, TX 75074', 1, '2200458143');
  const lakeshore = await make('Lakeshore Janitorial', '240 Pine St', 'Holland, MI 49423', 3, '6600304420', { ordersNotNeeded: true });
  await make('Redline Tools LLC', '71 Forge St', 'Detroit, MI 48207', 2, '9900127744', { taxId: '38-5552285' });
  const redline = await make('Redline Tool Rental', '6 Quarry Ln', 'Grand Rapids, MI 49503', 3, '1200567015', { known: false, taxId: '38-5557741' });
  say('8 suppliers');

  // ------------------------------------------ orders
  const orders = app.get(OrdersService);
  const order = (number: string, s: { id?: string }, companyId: string, lines: [string, string, string][], daysAgo = 20) =>
    orders.save(dana, null, { companyId, supplierId: s.id!, number, orderDate: iso(daysAgo), currency: 'USD', state: 'open', buyerId: dana.id, lines: lines.map(([description, quantity, unitPrice], i) => ({ lineNo: i + 1, itemNumber: null, description, quantity, unitPrice, accountId: null })) });
  await order('10482', cascade, mfg, [['Pallet rack beam, 96 in', '250', '42.00'], ['Wire deck, 42 x 46 in', '180', '21.75']]);
  await order('10455', bluewater, log, [['Truckload, Holland to Columbus', '12', '1575.00']]);
  await order('10461', meridian, dis, [['Corrugated box, 18 x 12 x 10 in', '24000', '1.85'], ['Stretch wrap, case', '120', '24.50']]);
  await order('10439', tricounty, dis, [['LED high bay fixture, 150 W', '24', '228.50'], ['Mounting kit', '24', '14.75']]);
  await order('10490', summit, log, [['Copy paper, case', '40', '46.90'], ['Toner cartridge, black', '10', '108.25']]);

  // ------------------------------------------ who approves
  const rules = app.get(RulesService);
  const directors = await rules.saveGroup(priya, null, { name: 'Directors', members: [kevin.id!] });
  const step = (name: string, ...approvers: Rule['steps'][number]['approvers']): Rule['steps'][number] => ({ name, need: 'one', approvers });
  const list: Rule[] = [
    { id: 'credits', name: 'Logistics above $5,000', when: [{ field: 'company', is: 'oneOf', values: [log] }, { field: 'amount', is: 'above', value: '5000' }], steps: [step('Director', { kind: 'group', id: directors.id })] },
    { id: 'large', name: 'Above $20,000', when: [{ field: 'amount', is: 'above', value: '20000' }], steps: [step('Operations', { kind: 'person', id: laura.id! }), step('Finance', { kind: 'role', role: 'controller' })] },
    { id: 'plant', name: 'Everything else', when: [], steps: [step('Manager', { kind: 'person', id: tom.id! })] },
  ];
  const draft = await rules.saveDraft(priya, { rules: list, note: 'First version', version: 0 });
  await rules.publish(paul, draft.id);

  // ------------------------------------------ invoices, each one a real page that is read, checked and sent on its way
  const invoices = app.get(InvoicesService);
  const reading = app.get(ReadingService);
  const approvals = app.get(ApprovalsService);
  const posting = app.get(PostingService);
  const bill = async (companyId: string, by: Actor | 'mail', v: Omit<DemoInvoice, 'to' | 'bank'> & { bank?: DemoInvoice['bank'] | null; supplier: DemoInvoice['supplier'] & { bank?: DemoInvoice['bank'] } }) => {
    const bytes = await draw({ ...v, to: { name: names[companyId]!, street: place.street, city: 'Grand Rapids, MI 49512' }, bank: v.bank === null ? undefined : (v.bank ?? v.supplier.bank) });
    const name = `${v.supplier.name.split(' ')[0]!.toLowerCase()}-${v.number.toLowerCase()}.pdf`;
    const { id } = await work.run(by === 'mail' ? SYSTEM : by, (ctx) => invoices.add(ctx, { name, bytes }, { companyId, source: by === 'mail' ? 'email' : 'upload', sender: by === 'mail' ? v.supplier.email : null }));
    await reading.run(id, true);
    return id;
  };
  const approve = async (id: string, ...who: Actor[]) => { for (const a of who) { const v = await k.selectFrom('invoices').select(['version', 'state']).where('id', '=', id).executeTakeFirstOrThrow(); if (v.state === 'approval') await approvals.approve(a, id, { comment: null, version: v.version }); } };
  const age = async (id: string, days: number) => {
    await sql`update app.problems set opened_at = opened_at - make_interval(hours => ${Math.round(days * 24)}), owned_at = opened_at where invoice_id = ${id}`.execute(k);
    await sql`update app.invoices set received_at = received_at - make_interval(hours => ${Math.round(days * 24) + 1}) where id = ${id}`.execute(k);
  };

  // Three months of ordinary invoices, so that lists and reports have something to show.
  const usual: [DemoInvoice['supplier'] & { bank?: DemoInvoice['bank'] }, string, [string, string, string][], string | undefined][] = [
    [lakeshore, log, [['Cleaning, offices and hall', '1', '1180.00']], undefined], [summit, log, [['Copy paper, case', '8', '46.90']], '6'], [bluewater, log, [['Truckload, Holland to Columbus', '2', '1575.00']], undefined],
    [tricounty, dis, [['Service call, electrician, hours', '6', '94.00']], '6'], [ironwood, mfg, [['Preventive maintenance, hours', '10', '145.00']], undefined], [meridian, dis, [['Packing tape, case', '20', '61.40']], undefined],
  ];
  let count = 0;
  for (let week = 12; week >= 2; week -= 1) {
    const [s, companyId, lines, taxRate] = usual[week % usual.length]!;
    const id = await bill(companyId, 'mail', { supplier: s, number: `${s.name.slice(0, 2).toUpperCase()}-${4100 + week * 37}`, date: iso(week * 7 + 2), dueDate: iso(week * 7 - 28), lines: lines.map(([d, q, p]) => [d, String(Number(q) + (week % 3)), p]), taxRate });
    await approve(id, tom, kevin);
    await age(id, week * 7);
    const v = await k.selectFrom('invoices').select(['id', 'companyId', 'number', 'state']).where('id', '=', id).executeTakeFirstOrThrow();
    if (v.state === 'posting') {
      await work.run(SYSTEM, (ctx) => posting.finish(ctx, v, { id: null, number: `PI-${1000 + count}` }));
      await sql`update app.invoices set approved_at = received_at + interval '26 hours', posted_at = received_at + interval '27 hours' where id = ${id}`.execute(k);
    }
    count += 1;
  }

  // The eight that are stuck, as people know them from the first design.
  const day = (d: number) => iso(d);
  const stuck: [string, number][] = [];
  stuck.push([await bill(mfg, 'mail', { supplier: ironwood, number: 'IW-3391', date: day(8), dueDate: day(-22), lines: [['Spindle repair, labor hours', '18', '145.00'], ['Spindle bearing set', '1', '1365.00']] }), 5]);
  await k.insertInto('absences').values({ userId: kevin.id!, firstDay: day(3), lastDay: day(-11), standInId: null }).execute();
  stuck.push([await bill(log, 'mail', { supplier: bluewater, number: 'BF-70218', date: day(7), dueDate: day(-23), order: '10455', lines: [['Truckload, Holland to Columbus', '6', '1575.00']] }), 4]);
  stuck.push([await bill(mfg, amy, { supplier: cascade, number: 'CR-48213', date: day(5), dueDate: day(-25), order: '10482', lines: [['Pallet rack beam, 96 in', '250', '46.50'], ['Wire deck, 42 x 46 in', '180', '21.75'], ['Freight', '1', '640.00']], taxRate: '6' }), 3]);
  stuck.push([await bill(dis, 'mail', { supplier: meridian, number: 'MP-11874', date: day(3), dueDate: day(-27), order: '10461', lines: [['Corrugated box, 18 x 12 x 10 in', '12000', '1.85'], ['Stretch wrap, case', '60', '24.50'], ['Freight', '1', '640.00']], bank: { name: 'Coastal Online Bank', routing: '021000021', account: '5511809036' }, note: 'Please note our new bank details.' }), 2]);
  const failed = await bill(dis, amy, { supplier: tricounty, number: 'TC-90117', date: day(8), dueDate: day(-22), order: '10439', lines: [['LED high bay fixture, 150 W', '24', '228.50'], ['Mounting kit', '24', '14.75']], taxRate: '6' });
  await approve(failed, tom);
  await sql`insert into app.problems (invoice_id, kind, key, grouping, facts, owner_id, owner_role) values (${failed}, 'export', 'demo', 'waiting', ${JSON.stringify({ code: 'closed_period', message: 'The posting date is in a month that is closed for posting. Nothing was posted, so sending it again is safe.', next: 'Choose a posting date in an open month and send it again.', compare: { left: 'Business Central', right: 'This invoice', rows: [['Posting date', 'This month is closed', day(8)]] } })}::jsonb, ${priya.id}, 'lead')`.execute(k);
  stuck.push([failed, 1]);
  stuck.push([await bill(log, 'mail', { supplier: summit, number: 'SO-55620', date: day(2), dueDate: day(-28), order: '10490', lines: [['Copy paper, case', '12', '46.90'], ['Toner cartridge, black', '2', '108.25']], taxRate: '8.25' }), 1]);
  stuck.push([await bill(mfg, 'mail', { supplier: redline, number: 'RT-4406', date: day(1), dueDate: day(-14), lines: [['Scissor lift, weekly rental', '2', '1090.00']], taxRate: '6' }), 0.3]);
  const twin: Parameters<typeof bill>[2] = { supplier: lakeshore, number: 'LJ-2207', date: day(13), dueDate: day(-17), lines: [['Cleaning, November', '1', '1240.00']] };
  const first = await bill(log, 'mail', twin);
  await approve(first, tom);
  await age(first, 9);
  stuck.push([await bill(log, amy, { ...twin, note: 'Second copy' }), 0.2]);
  for (const [id, days] of stuck) await age(id, days);
  // A few that wait for somebody right now.
  await bill(mfg, 'mail', { supplier: ironwood, number: 'IW-3402', date: day(1), dueDate: day(-29), lines: [['Belt replacement, labor hours', '4', '145.00'], ['Drive belt', '2', '88.50']] });
  await bill(mfg, amy, { supplier: cascade, number: 'CR-48240', date: day(1), dueDate: day(-29), lines: [['Safety clips, box of 100', '6', '38.00']], taxRate: '6' });
  say(`${count + stuck.length + 3} invoices, ${stuck.length} of them stuck`);
  await app.get(Database).k.updateTable('mails').set({ state: 'sent', body: '', sentAt: new Date() }).execute();
  await sql`delete from jobs.job where name in ('mail', 'read')`.execute(k).catch(() => undefined);
  say(`\nSign in as marcus.bell@northfield.example, priya.nair@northfield.example, tom.reyes@northfield.example or anybody else.\nThe password of all of them is:  ${password}\n`);
}
