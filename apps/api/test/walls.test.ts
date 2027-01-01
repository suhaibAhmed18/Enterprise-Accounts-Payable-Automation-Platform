// Every address of the server, tried by everybody who should not get in.
import { maySomewhere, type Permission, ROLE_KEYS } from '@apex/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { type Route, routesOf } from '../src/app.js';
import { northfield, type Scene } from './scene.js';
import type { Client } from './world.js';

let s: Scene;
let routes: Route[];
const NOBODY = '01890000-0000-7000-8000-000000000000';
const url = (r: Route, id = NOBODY) => r.path.replace(/:\w+/g, id);
const call = (who: Client, r: Route, id?: string, headers?: Record<string, string>) => who.send(r.method, url(r, id), ['POST', 'PUT', 'PATCH'].includes(r.method) ? {} : undefined, headers);
const isPermission = (r: Route) => r.rule!.need.includes('.');

beforeAll(async () => {
  s = await northfield();
  routes = routesOf(s.w.app).filter((r) => !r.path.endsWith('z'));
});

describe('walls', () => {
  it('has a rule for every address, and only a few are open to anyone', () => {
    expect(routes.length).toBeGreaterThan(80);
    expect(routes.filter((r) => r.rule!.need === 'anyone').map((r) => `${r.method} ${r.path}`).sort()).toMatchInlineSnapshot(`
      [
        "GET auth/sso/callback",
        "GET auth/sso/finish",
        "GET auth/sso/metadata",
        "GET auth/sso/ways",
        "GET v1/openapi.json",
        "POST auth/forgot-password",
        "POST auth/link",
        "POST auth/new-password",
        "POST auth/sign-in",
        "POST auth/sso/saml",
        "POST auth/sso/start",
      ]
    `);
  });
  it('lets no visitor in', async () => {
    for (const r of routes.filter((x) => x.rule!.need !== 'anyone')) expect((await call(s.w.visitor(), r)).status, r.name).toBe(401);
  });
  it('asks every role for its permission', async () => {
    for (const role of ROLE_KEYS) {
      const who = await s.w.person(`Only ${role}`, [role]);
      for (const r of routes.filter(isPermission)) {
        const allowed = maySomewhere([{ role, companyId: null }], r.rule!.need as Permission);
        const { status, body } = await call(who, r);
        if (allowed) expect(status, `${role} ${r.name}`).not.toBe(401);
        else expect([status, body.error?.code], `${role} ${r.name}`).toEqual([403, 'forbidden']);
        expect(status, `${role} ${r.name}: ${JSON.stringify(body).slice(0, 200)}`).toBeLessThan(500);
      }
    }
  }, 120_000);
  it('takes no cookie where a key is needed, and no key where a person is needed', async () => {
    const admin = await s.w.person('Key Admin', ['admin']);
    const { key } = await admin.post('api-keys', { name: 'Everything', scopes: ['invoices.read', 'invoices.add', 'invoices.post', 'master.write'], companyIds: null });
    for (const r of routes) {
      if (r.rule!.need === 'key') expect((await call(admin, r)).status, r.name).toBe(401);
      else if (r.rule!.need !== 'anyone') expect((await call(s.w.visitor(), r, undefined, { authorization: `Bearer ${key}` })).status, r.name).toBe(401);
    }
  });
  it('shows nothing of a company to people of another one', async () => {
    const secret = 'Cascade Rack & Shelving';
    await s.rules(s.simple);
    const invoice = await s.add(s.good);
    const orderId = (await s.dana.get('orders')).rows[0].id;
    for (const role of ['clerk', 'lead', 'purchasing', 'approver', 'controller', 'auditor'] as const) {
      const other = await s.w.person(`Other ${role}`, [{ role, companyId: s.log }]);
      for (const [prefix, id] of [['invoices', invoice], ['orders', orderId]] as const) {
        for (const r of routes.filter((x) => isPermission(x) && x.path.startsWith(`${prefix}/:id`))) {
          const body = r.method === 'GET' ? undefined : prefix === 'orders' ? { companyId: s.mfg, supplierId: s.cascade, number: '10482', lines: [{ lineNo: 1, description: 'x', quantity: '1', unitPrice: '1' }] } : r.path.endsWith(':id') ? await s.form(invoice) : { reason: 'x', text: 'x', version: 2, userId: other.id, from: other.id, subject: 'x', to: r.path.endsWith('pass') ? other.id : 'a@b.co' };
          const a = await other.send(r.method, url(r, id), body);
          expect([403, 404], `${role} ${r.name} answered ${a.status}`).toContain(a.status);
          expect(JSON.stringify(a.body), `${role} ${r.name}`).not.toContain(secret);
        }
      }
      for (const list of ['invoices', 'invoices/stuck', 'orders', 'approvals']) expect(JSON.stringify(await other.get(list)), `${role} ${list}`).not.toContain(secret);
      for (const list of ['invoices', 'orders']) expect((await other.send('GET', `${list}?companyId=${s.mfg}`)).status, `${role} ${list}`).toBe(404);
    }
  });
  it('refuses a request that another website started', async () => {
    // The identity provider of a company sends people back with a form of its own. What it says is signed, and it opens nothing by itself.
    const saml = routes.find((x) => x.path === 'auth/sso/saml')!;
    const posted = await call(s.w.visitor(), saml, undefined, { origin: 'https://evil.example', 'x-apex': '' });
    expect([posted.status, posted.headers['set-cookie']]).toEqual([303, undefined]);
    expect(String(posted.headers.location)).toMatch(/^http:\/\/localhost:4620\/sign-in/);
    for (const r of routes.filter((x) => x.method !== 'GET' && x.rule!.need !== 'key' && x !== saml)) {
      expect((await call(s.marcus, r, undefined, { origin: 'https://evil.example' })).status, r.name).toBe(403);
      expect((await call(s.marcus, r, undefined, { 'x-apex': '' })).status, r.name).toBe(403);
    }
  });
});
