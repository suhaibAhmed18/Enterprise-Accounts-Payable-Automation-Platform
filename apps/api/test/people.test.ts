import { beforeAll, expect, it } from 'vitest';
import { type Client, startWorld, type World } from './world.js';

let w: World;
let mfg: string;
let log: string;
let boss: Client;
let local: Client;
const body = (more: object = {}) => ({ name: 'Nina New', email: `nina.${Math.random().toString(36).slice(2)}@northfield.test`, grants: [{ role: 'clerk', companyId: mfg }], ...more });
beforeAll(async () => {
  w = await startWorld();
  mfg = await w.company('Northfield Manufacturing');
  log = await w.company('Northfield Logistics');
  boss = await w.person('Group Admin', ['admin']);
  local = await w.person('Local Admin', [{ role: 'admin', companyId: mfg }]);
});

it('invites somebody, who chooses a password and can start', async () => {
  const b = body();
  const { id } = await boss.post('people', b);
  expect((await boss.get(`people/${id}`)).invited).toBe(true);
  const c = w.visitor();
  const token = (await w.mailTo(b.email)).link!.split('#')[1]!;
  expect(await c.post('auth/new-password', { token, password: 'seven brown kettles sing' })).toEqual({ next: 'done' });
  const me = await c.get('auth/me');
  expect(me.companies.map((x: { name: string }) => x.name)).toEqual(['Northfield Manufacturing']);
  expect(me.can).toContain('invoices.edit');
  expect((await boss.send('POST', `people/${id}/invite`)).status).toBe(422);
  expect((await boss.send('POST', 'people', { ...b, email: b.email.toUpperCase() })).status).toBe(409);
});

it('lets an administrator of one company give roles only there', async () => {
  const { id } = await local.post('people', body());
  for (const grants of [[{ role: 'clerk', companyId: log }], [{ role: 'clerk', companyId: null }], [{ role: 'admin', companyId: null }]]) {
    expect((await local.send('POST', 'people', body({ grants }))).status).toBe(403);
    expect((await local.send('PUT', `people/${id}`, { ...body(), grants: [{ role: 'clerk', companyId: mfg }, ...grants] })).status).toBe(403);
  }
  const other = await w.person('Other Company', [{ role: 'clerk', companyId: log }]);
  expect((await local.send('GET', `people/${other.id}`)).status).toBe(404);
  expect((await local.send('PUT', `people/${other.id}`, body())).status).toBe(404);
  expect((await local.get('people?size=200')).rows.map((r: { id: string }) => r.id)).not.toContain(other.id);
  // Taking over somebody who works for both companies through their address is not possible either.
  const both = await w.person('Both Companies', [{ role: 'clerk', companyId: mfg }, { role: 'lead', companyId: log }]);
  const now = await boss.get(`people/${both.id}`);
  expect((await local.send('PUT', `people/${both.id}`, { ...now, email: 'mine@evil.test' })).status).toBe(403);
  expect((await local.send('POST', `people/${both.id}/switch-off`)).status).toBe(403);
  expect((await local.send('POST', `people/${both.id}/reset-codes`)).status).toBe(404);
});

it('never lets anybody change their own roles or limit', async () => {
  const me = await boss.get(`people/${boss.id}`);
  expect((await boss.send('PUT', `people/${boss.id}`, { ...me, approvalLimit: '5' })).status).toBe(403);
  expect((await boss.send('PUT', `people/${boss.id}`, { ...me, grants: [...me.grants, { role: 'approver', companyId: null }] })).status).toBe(403);
  await boss.put(`people/${boss.id}`, { ...me, title: 'Head of systems' });
});

it('shows colleagues who somebody is, and only those who look after people when they were last here', async () => {
  const clerk = await w.person('Curious Clerk', ['clerk']);
  const auditor = await w.person('Internal Auditor', ['auditor']);
  const both = await w.person('Small Team', ['clerk'], { conflictReason: 'We are only three people.', title: 'AP clerk' });
  const seen = async (who: Client) => (await who.get('people?size=200')).rows.find((r: { id: string }) => r.id === both.id);
  for (const row of [await seen(clerk), await clerk.get(`people/${both.id}`)]) expect(row).toMatchObject({ name: 'Small Team', title: 'AP clerk', lastSeenAt: null, codesOn: null, conflictReason: null });
  for (const row of [await seen(boss), await seen(auditor), await both.get(`people/${both.id}`)]) expect(row).toMatchObject({ codesOn: false, conflictReason: 'We are only three people.', lastSeenAt: expect.any(String) });
});

it('wants a reason for roles that do not go together', async () => {
  const grants = [{ role: 'admin', companyId: mfg }, { role: 'controller', companyId: mfg }];
  const r = await boss.send('POST', 'people', body({ grants }));
  expect(r.status).toBe(422);
  expect(r.body.error.fields.conflictReason).toContain('add a person and approve');
  await boss.post('people', body({ grants, conflictReason: 'We are only three people.' }));
});

it('signs somebody out at once when they leave, and keeps one administrator', async () => {
  const c = await w.person('Leaving Soon', [{ role: 'clerk', companyId: mfg }]);
  await boss.post(`people/${c.id}/switch-off`);
  expect((await c.send('GET', 'auth/me')).status).toBe(401);
  await boss.post(`people/${c.id}/switch-on`);
  const own = await startWorld();
  const one = await own.person('First Admin', ['admin']);
  const two = await own.person('Second Admin', ['admin']);
  const both = await Promise.all([one.send('POST', `people/${two.id}/switch-off`), two.send('POST', `people/${one.id}/switch-off`)]);
  expect(both.map((r) => r.status).sort()).not.toEqual([204, 204]);
  const { rows } = await own.owner.query("select count(*)::int as n from app.users u join app.grants g on g.user_id = u.id where u.active and g.role = 'admin' and g.company_id is null");
  expect(rows[0].n).toBeGreaterThan(0);
});

it('keeps who is away, and who stands in', async () => {
  const kevin = await w.person('Kevin Park', [{ role: 'approver', companyId: mfg }]);
  const laura = await w.person('Laura Simmons', [{ role: 'approver', companyId: mfg }]);
  await kevin.put(`people/${kevin.id}/absence`, { from: '2030-01-04', to: '2030-01-18', standInId: laura.id });
  expect((await boss.get(`people/${kevin.id}`)).absence).toMatchObject({ from: '2030-01-04', standInName: 'Laura Simmons' });
  expect((await laura.send('DELETE', `people/${kevin.id}/absence`)).status).toBe(404);
  expect((await kevin.send('PUT', `people/${kevin.id}/absence`, { from: '2030-01-18', to: '2030-01-04', standInId: null })).status).toBe(422);
  expect((await kevin.send('PUT', `people/${kevin.id}/absence`, { from: '2030-01-04', to: '2030-01-18', standInId: kevin.id })).status).toBe(422);
  await kevin.delete(`people/${kevin.id}/absence`);
});
