// What is inside stays inside: the network of the server, and links that open accounts.
import { beforeAll, describe, expect, it } from 'vitest';
import { Vault } from '../src/core/crypto.js';
import { forLog } from '../src/core/errors.js';
import { Mailer } from '../src/core/mail.js';
import { ErpService } from '../src/modules/erp/erp.service.js';
import { MailSource } from '../src/modules/mailboxes/source.js';
import { startImap } from './imap.js';
import { type Client, startWorld, type World } from './world.js';

let w: World;
let admin: Client;
let company: string;
beforeAll(async () => { w = await startWorld(); company = await w.company('Northfield Manufacturing'); admin = await w.person('Group Admin', ['admin']); });

// Entered while it was harmless. Then whoever owns the name changes where it leads.
describe('a name that leads into the network afterwards', () => {
  const vault = () => w.app.get(Vault);
  it('opens nothing for a mailbox', async () => {
    const imap = await startImap();
    (w.app.get(MailSource) as unknown as { encrypted: boolean }).encrypted = false;
    try {
      const body = { name: 'Invoices', companyId: company, host: 'localhost', port: imap.port, username: imap.user, signIn: 'password', secret: imap.password };
      expect((await admin.send('POST', 'mailboxes', body)).body.error.fields).toHaveProperty('host');
      const { id } = await w.db.insertInto('mailboxes').values({ name: 'Moved', companyId: company, host: 'localhost', port: imap.port, username: imap.user, secret: Buffer.alloc(0) }).returning('id').executeTakeFirstOrThrow();
      await w.db.updateTable('mailboxes').set({ secret: vault().seal(imap.password, `mailbox ${id}`) }).where('id', '=', id).execute();
      expect((await admin.send('POST', `mailboxes/${id}/test`)).status).toBe(502);
      expect(imap.box.logins).toBe(0);
    } finally {
      await imap.stop();
    }
  });
  it('opens nothing for the ERP', async () => {
    const { id } = await w.db.insertInto('connections').values({ name: 'Moved', kind: 'business_central', settings: JSON.stringify({ tenantId: 't', environment: 'e', clientId: 'c', apiUrl: 'https://localhost:1', loginUrl: 'https://localhost:1' }) }).returning('id').executeTakeFirstOrThrow();
    await w.db.updateTable('connections').set({ secret: vault().seal('not so secret', `connection ${id}`) }).where('id', '=', id).execute();
    const erp = w.app.get(ErpService) as unknown as { fetch: typeof fetch };
    await expect(erp.fetch('https://localhost:1/token')).rejects.toMatchObject({ status: 422 });
    const r = await admin.send('POST', `connections/${id}/test`);
    expect(r.status).toBe(502);
  }, 60_000);
});

it('keeps no link that opens an account in the database when a mail could not be delivered', async () => {
  const email = 'nina.new@northfield.test';
  await admin.post('people', { name: 'Nina New', email, grants: [{ role: 'clerk', companyId: company }] });
  const mail = await w.db.selectFrom('mails').select('id').where('toAddress', '=', email).executeTakeFirstOrThrow();
  const mailer = w.app.get(Mailer);
  // Without a mail server the text goes into the log. This one is full.
  const { log } = mailer as unknown as { log: { info: () => void } };
  const { info } = log;
  log.info = () => { throw new Error('No room'); };
  try {
    await expect(mailer.send(mail.id, false)).rejects.toThrow('No room');
    expect((await w.mailTo(email)).body).toContain('/welcome#');
    await expect(mailer.send(mail.id, true)).rejects.toThrow('No room');
  } finally { log.info = info; }
  expect(await w.db.selectFrom('mails').select(['state', 'body']).where('id', '=', mail.id).executeTakeFirst()).toEqual({ state: 'failed', body: '' });
});

it('writes no row of the database into the log', async () => {
  const err = await w.owner.query("insert into app.invoices (company_id, source, state, supplier_name) values ($1, 'upload', 'approval', 'Cascade Rack')", [company]).then(() => null, (e: Error) => e);
  expect(JSON.stringify(err)).toContain('Cascade Rack');
  const line = JSON.stringify(forLog(err!));
  expect(line).not.toContain('Cascade Rack');
  expect(line).toContain('invoices_check');
});

it('writes no email address into the log, and leaves the rest of a message alone', () => {
  const said = "Can't send mail - all recipients were rejected: 550 5.1.1 <ana.lopez+ap@mail.supplier-one.example>: unknown";
  expect(forLog(said)).toBe("Can't send mail - all recipients were rejected: 550 5.1.1 <[address]>: unknown");
  const line = JSON.stringify(forLog(Object.assign(new Error(said), { stack: 'Error\n    at send (/app/node_modules/.pnpm/@nestjs+core@12.8.0/node_modules/core.js:1:1)' })));
  expect(line).not.toContain('ana.lopez');
  expect(line).toContain('@nestjs+core@12.8.0');
});
