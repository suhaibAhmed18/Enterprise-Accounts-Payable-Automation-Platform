import { beforeAll, describe, expect, it } from 'vitest';
import { Worker } from '../src/worker.js';
import { type Client, startWorld, type World } from './world.js';

let w: World;
let boss: Client;
beforeAll(async () => { w = await startWorld(); boss = await w.person('Group Admin', ['admin']); });
const company = (more: object = {}) => ({ name: 'Northfield Distribution', code: 'dis', state: 'mi', taxRate: '6', ...more });

it('keeps companies, branches and departments', async () => {
  const { id } = await boss.post('companies', company());
  expect((await boss.send('POST', 'companies', company({ name: 'Another' }))).status).toBe(409);
  const { id: branch } = await boss.post('branches', { companyId: id, name: 'Kalamazoo', state: 'MI' });
  const other = await w.company('Separate Company');
  await boss.post('departments', { companyId: id, branchId: branch, name: 'Warehouse' });
  // A branch of another company does not fit.
  expect((await boss.send('POST', 'departments', { companyId: other, branchId: branch, name: 'Warehouse' })).status).toBe(422);
  const tree = await boss.get('org');
  expect(tree.companies.find((c: { id: string }) => c.id === id)).toMatchObject({ code: 'DIS', state: 'MI', priceTolerance: '2.0000' });
  const local = await w.person('Other Admin', [{ role: 'admin', companyId: other }]);
  expect((await local.get('org')).companies).toHaveLength(1);
  expect((await local.send('PUT', `companies/${id}`, company())).status).toBe(403);
  expect((await local.send('POST', 'companies', company({ name: 'Mine', code: 'MINE' }))).status).toBe(403);
  expect((await local.send('PUT', `branches/${branch}`, { companyId: other, name: 'Stolen' })).status).toBe(404);
  expect((await local.send('PUT', 'settings', await boss.get('settings'))).status).toBe(403);
});

it('tells everybody who is signed in whom to ask about their data, and nobody else', async () => {
  const settings = await boss.get('settings');
  expect(settings.privacyContact).toBeNull();
  expect((await boss.send('PUT', 'settings', { ...settings, privacyContact: 'not an address' })).body.error.fields.privacyContact).toContain('name@company.com');
  await boss.put('settings', { ...settings, privacyContact: ' Privacy@Northfield.test ' });
  const clerk = await w.person('Any Clerk', ['clerk']);
  expect((await clerk.get('auth/me')).privacyContact).toBe('privacy@northfield.test');
  expect((await clerk.send('GET', 'settings')).status).toBe(403);
  const visitor = w.visitor();
  expect((await visitor.send('GET', 'auth/me')).status).toBe(401);
  expect(JSON.stringify((await visitor.send('GET', 'auth/sso/ways')).body)).not.toContain('northfield');
  // A change that does not mention it leaves it alone. An empty field takes it away.
  const { version, privacyContact: _, ...rest } = await boss.get('settings');
  await boss.put('settings', { ...rest, version, timeZone: 'America/Chicago' });
  const now = await boss.get('settings');
  expect(now.privacyContact).toBe('privacy@northfield.test');
  await boss.put('settings', { ...now, privacyContact: '' });
  expect((await boss.get('settings')).privacyContact).toBeNull();
});

it('lets go of what nobody needs any more', async () => {
  const company = await w.company('Tidy Company');
  const box = await w.db.insertInto('mailboxes').values({ name: 'Invoices', companyId: company, host: 'mail.test', username: 'invoices', secret: Buffer.from('x') }).returning('id').executeTakeFirstOrThrow();
  const day = (ago: number) => new Date(Date.now() - ago * 86_400_000);
  await w.db.insertInto('messages').values([91, 89].map((ago) => ({ mailboxId: box.id, messageKey: `mail ${ago}`, sender: 'ana@supplier.test', subject: 'Invoice', state: 'nothing', receivedAt: day(ago) }))).execute();
  const text = (ago: number) => day(ago).toISOString().slice(0, 10);
  await w.db.insertInto('absences').values([[9, 3], [9, -3]].map(([from, to]) => ({ userId: boss.id, firstDay: text(from!), lastDay: text(to!) }))).execute();
  await w.app.get(Worker).handlers.tidy.run({}, { id: '1', lastTry: true, signal: new AbortController().signal });
  expect(await w.db.selectFrom('messages').select(['messageKey', 'sender', 'subject']).orderBy('receivedAt').execute()).toEqual([{ messageKey: 'mail 91', sender: null, subject: null }, { messageKey: 'mail 89', sender: 'ana@supplier.test', subject: 'Invoice' }]);
  expect(await w.db.selectFrom('absences').select('lastDay').where('userId', '=', boss.id).execute()).toEqual([{ lastDay: text(-3) }]);
});

describe('the audit trail', () => {
  it('shows what changed, by whom, and only inside the own company', async () => {
    const { id } = await boss.post('companies', company({ name: 'Audited', code: 'AUD' }));
    await boss.put(`companies/${id}`, company({ name: 'Audited', code: 'AUD', taxRate: '6.0', priceTolerance: '5' }));
    const rows = (await boss.get(`audit?entity=company&entityId=${id}`)).rows;
    expect(rows[0]).toMatchObject({ action: 'company.changed', actorName: 'Group Admin', data: { priceTolerance: ['2.0000', '5'] } });
    expect(Object.keys(rows[0].data)).toEqual(['priceTolerance']);
    const auditor = await w.person('Local Auditor', [{ role: 'auditor', companyId: id }]);
    const seen = (await auditor.get('audit?size=200')).rows;
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((r: { companyId: string }) => r.companyId === id)).toBe(true);
  });

  it('writes nothing when the change itself fails', async () => {
    const before = (await boss.get('audit')).total;
    await boss.send('POST', 'companies', company({ code: 'AUD', name: 'Twice' }));
    expect((await boss.get('audit')).total).toBe(before);
  });

  it('cannot be changed by the program, and notices when somebody else does', async () => {
    for (const sql of ["update app.audit_log set action = 'x'", 'delete from app.audit_log', 'truncate app.audit_log', 'update app.audit_head set seq = 0', 'delete from app.audit_marks'])
      await expect(w.db.executeQuery({ sql, parameters: [], query: { kind: 'RawNode' } } as never)).rejects.toThrow(/permission denied|cannot be changed/);
    await expect(w.owner.query("update app.audit_log set action = 'x'")).rejects.toThrow('cannot be changed');
    expect(await boss.post('audit/check')).toMatchObject({ good: true });

    // Somebody with full access to the database switches the protection off and rewrites an entry.
    await w.owner.query('alter table app.audit_log disable trigger all');
    await w.owner.query("update app.audit_log set actor_name = 'Somebody Else' where seq = 3");
    expect(await boss.post('audit/check')).toMatchObject({ good: false, problem: 'Entry 3 is changed.' });
  });

  it('notices removed entries and a trail that was written anew', async () => {
    const own = await startWorld();
    const admin = await own.person('Only Admin', ['admin']);
    for (const n of [1, 2, 3]) await admin.post('companies', company({ name: `Company ${n}`, code: `N${n}` }));
    const { AuditService } = await import('../src/modules/audit/audit.controller.js');
    await own.app.get(AuditService).mark();
    expect((await admin.post('audit/check')).good).toBe(true);
    await own.owner.query('alter table app.audit_log disable trigger all');
    await own.owner.query('create table keep as select * from app.audit_log where seq = 2; delete from app.audit_log where seq = 2');
    expect((await admin.post('audit/check')).problem).toContain('missing');
    await own.owner.query('insert into app.audit_log select * from keep');
    expect((await admin.post('audit/check')).good).toBe(true);
    // A forged chain that fits in itself still does not fit the mark, which needs a key outside the database.
    await own.owner.query(`do $$ declare e app.audit_log; p bytea := sha256('Apex AP audit trail'); begin
      for e in select * from app.audit_log order by seq loop e.actor_name := 'Forged'; e.prev := p; e.hash := sha256(p || convert_to(app.audit_text(e), 'UTF8')); p := e.hash;
        update app.audit_log set actor_name = e.actor_name, prev = e.prev, hash = e.hash where seq = e.seq; end loop; update app.audit_head set hash = p; end $$`);
    expect((await admin.post('audit/check')).problem).toContain('written anew');
  });

  it('keeps its order when many people work at once', async () => {
    const own = await startWorld();
    const admin = await own.person('Fast Admin', ['admin']);
    await Promise.all(Array.from({ length: 25 }, (_, n) => admin.post('companies', company({ name: `Parallel ${n}`, code: `P${n}` }))));
    expect(await admin.post('audit/check')).toMatchObject({ good: true, entries: 26 });
  });
});
