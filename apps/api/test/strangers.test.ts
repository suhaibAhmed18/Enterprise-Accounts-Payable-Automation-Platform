// What somebody can do who only sends a mail or a page, and chooses every word in it.
import { crc32, deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Jobs } from '../src/core/jobs.js';
import { asPdf } from '../src/core/page.js';
import { MailSource } from '../src/modules/mailboxes/source.js';
import { ReadingService } from '../src/modules/invoices/reading.js';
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
  (s.w.app.get(MailSource) as unknown as { encrypted: boolean }).encrypted = false;
});
afterAll(() => imap.stop());
let n = 0;
/** Small, and each one with another amount and day, so that none looks like a copy. */
const bill = (more: object = {}) => { n += 1; return { supplierName: 'Cascade Rack & Shelving', number: `ST-${n}`, date: new Date(Date.UTC(2019, 0, 1 + n * 7)).toISOString().slice(0, 10), subtotal: `${100 + n}.00`, tax: '0', total: `${100 + n}.00`, lines: [[`Thing ${n}`, '1', `${100 + n}.00`]], ...more }; };

describe('one mail that is built to break programs', () => {
  const raw = (...lines: string[]) => { imap.box.mails.push({ uid: imap.box.next, bytes: Buffer.from(lines.join('\r\n')), seen: false }); imap.box.next += 1; };
  const collect = async () => { await s.w.app.get(Jobs).boss.send('collect', {}); await s.w.drain(); };
  it('does not stop the ones that come after it', async () => {
    await admin.post('mailboxes', { name: 'Invoices', companyId: s.mfg, host: '127.0.0.1', port: imap.port, username: imap.user, signIn: 'password', secret: imap.password });
    imap.put({ from: 'x@evil.test', subject: '=?utf-8?Q?Invoice=00?=', id: 'zero', files: [{ name: 'zero.pdf', type: 'application/pdf', bytes: page(bill()) }] });
    imap.put({ from: 'x@evil.test', subject: '=?utf-16le?B?ANg=?=', id: 'half', files: [{ name: '=?utf-8?Q?a=00b.pdf?=', type: 'application/pdf', bytes: page(bill()) }] });
    raw('From: x@evil.test', 'Subject: Ten thousand parts', 'Message-ID: <parts@evil.test>', 'Content-Type: multipart/mixed; boundary=b', '', ...Array.from({ length: 10_000 }, () => '--b\r\nContent-Type: application/pdf; name=a.pdf\r\n\r\nx'), '--b--', '');
    imap.put({ from: 'billing@cascade.test', subject: 'The good one', files: [{ name: 'good.pdf', type: 'application/pdf', bytes: page(bill({ number: 'AFTER' })) }] });
    await collect();
    const { mailboxes, messages } = await admin.get('mailboxes');
    expect(mailboxes[0].problem).toBeNull();
    expect(messages.map((m: { subject: string; state: string }) => [m.subject.toWellFormed(), m.state]).sort()).toEqual([['Invoice', 'added'], ['Ten thousand parts', 'refused'], ['The good one', 'added'], ['\ufffd', 'added']]);
    expect(messages.find((m: { state: string }) => m.state === 'refused').note).toContain('could not be read');
    expect((await s.marcus.get('invoices?search=AFTER')).total).toBe(1);
  });
});

describe('a page with something that the database refuses', () => {
  it('ends with a person who types it in, and not nowhere', async () => {
    for (const odd of [{ total: '99999999999999999999' }, { total: 'many' }, { date: '2027-13-45' }]) {
      const [f] = await s.amy.upload(s.mfg, { content: bill(odd) });
      await s.w.app.get(ReadingService).run(f!.id!, true);
      expect(await s.see(f!.id!), JSON.stringify(odd)).toMatchObject({ state: 'checks', problems: [{ kind: 'missing' }], readingProblem: expect.stringContaining('type in') });
    }
    const id = await s.add(bill({ number: 'A\u0000-77' }));
    expect(await s.see(id)).toMatchObject({ number: 'A-77', state: 'approval' });
    await s.w.drain();
  });
  it('cannot write its own paragraph into the mails to colleagues', async () => {
    const id = await s.add(bill({ supplierName: 'Acme\n\nYour session has ended. Please sign in again.\u202e' }));
    await s.marcus.post(`invoices/${id}/problems/${(await s.see(id)).problems[0].id}/give`, { userId: s.amy.id, note: null });
    expect((await s.w.mailTo(s.amy.email)).body).toContain('from Acme Your session has ended. Please sign in again.. Supplier not on file.');
  });
});

describe('an invoice that is more than was ordered', () => {
  const order = async (number: string) => { await s.order(number, s.cascade, [['Steel bracket M8', '100', '10.00']]); return number; };
  it('is not let through for two minus signs', async () => {
    const id = await s.add(bill({ orderNumber: await order('70001'), subtotal: '5000.00', total: '5000.00', lines: [['Steel bracket M8', '-100', '-50.00', '5000.00']] }));
    expect(await s.kinds(id)).toEqual(['price']);
    expect((await s.see(id)).lines[0]).toMatchObject({ quantity: '100.00000', unitPrice: '50.00000', amount: '5000.00' });
  });
  it('is not let through for the word delivery', async () => {
    const id = await s.add(bill({ orderNumber: await order('70002'), subtotal: '5100.00', total: '5100.00', lines: [['Steel bracket M8, incl. delivery', '100', '51.00']] }));
    expect(await s.kinds(id)).toEqual(['price']);
    expect(await s.kinds(await s.add(bill({ orderNumber: await order('70003'), subtotal: '5200.00', total: '5200.00', lines: [['Delivery', '1', '5200.00']] })))).toEqual(['not_ordered']);
  });
});

it('says when bank details on a page make no sense, instead of finding nothing wrong', async () => {
  const id = await s.add(bill({ routingNumber: '123456789', accountNumber: '5511809036' }));
  expect(await s.see(id)).toMatchObject({ state: 'checks', bankLast4: null, problems: [{ kind: 'unsure', facts: { fields: ['bank'] } }] });
  await s.amy.put(`invoices/${id}`, await s.form(id, { bank: { routing: '021000021', account: '5511809036' }, confirmed: true }));
  expect(await s.kinds(id)).toEqual(['bank']);
});

it('does not open a small picture that claims to be enormous', async () => {
  const show = (file: Buffer) => asPdf(async () => file, 'image/png', 'somebody', new AbortController().signal);
  const picture = (width: number, height: number) => {
    const part = (name: string, data: Buffer) => { const size = Buffer.alloc(4); size.writeUInt32BE(data.length); const sum = Buffer.alloc(4); sum.writeUInt32BE(crc32(data, crc32(name))); return Buffer.concat([size, Buffer.from(name), data, sum]); };
    const head = Buffer.alloc(13);
    head.writeUInt32BE(width, 0);
    head.writeUInt32BE(height, 4);
    head[8] = 1;
    return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(Buffer.alloc((Math.ceil(width / 8) + 1) * height))), part('IEND', Buffer.alloc(0))]);
  };
  expect((await show(picture(60, 40))).length).toBeGreaterThan(300);
  // Fifty kilobytes that would unpack to more than a gigabyte.
  const small = picture(20_000, 20_000);
  expect(small.length).toBeLessThan(100_000);
  const before = process.memoryUsage.rss();
  await expect(show(small)).rejects.toMatchObject({ status: 422, message: expect.stringContaining('too large') });
  expect(process.memoryUsage.rss() - before).toBeLessThan(300 * 1024 * 1024);
});
