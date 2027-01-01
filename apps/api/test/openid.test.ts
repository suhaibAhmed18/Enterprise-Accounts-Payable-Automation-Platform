import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Reach } from '../src/core/reach.js';
import { LOG, type Log } from '../src/core/tokens.js';
import { fromEntra, fromOpenId } from '../src/modules/sso/identity.js';
import { APP, Browser, FakeOpenId, member, type Tweak } from './providers.js';
import { type Client, PASSWORD, startWorld, type World } from './world.js';

const TENANT = randomUUID();
let w: World;
let idp: FakeOpenId;
let admin: Client;
let entra: string;
beforeAll(async () => {
  w = await startWorld({ ALLOW_PRIVATE_HOSTS: 'true' });
  idp = await new FakeOpenId(`/${TENANT}/v2.0`).listen();
  admin = await w.person('Group Admin', ['admin']);
  entra = (await admin.post('sign-in-providers', setup())).id;
  await pass(admin, entra);
  await admin.post(`sign-in-providers/${entra}/switch-on`);
});
afterAll(() => idp.stop());

const setup = (more: object = {}) => ({ service: 'entra', name: 'Northfield account', domains: ['northfield.test'], tenantId: TENANT, clientId: idp.clientId, clientSecret: idp.secret, loginUrl: idp.url, ...more });
const age = (who: { id: string }, minutes: number) => w.owner.query(`update app.sessions set confirmed_at = now() - interval '${minutes} minutes' where user_id = $1`, [who.id]);
const trail = async () => (await admin.get('audit?size=200')).rows as { action: string; label: string; actorName: string; data: Record<string, unknown> }[];
const lastWhy = async () => (await trail()).find((e) => e.action === 'sign_in_provider.refused')?.data.why;

/** An administrator tests a provider, as the settings page does it. */
async function pass(who: Client, id: string, claims: object = member(TENANT, who.name, who.email), at = idp) {
  const b = new Browser(w, who);
  const { id: attempt, url } = await b.ok('POST', `sign-in-providers/${id}/test`);
  const back = await b.send('GET', at.signIn(url, { ...claims }), undefined, { foreign: true });
  expect(back.to).toBe(`${APP}/sign-in/window?attempt=${attempt}&outcome=ok`);
  return (await b.ok('GET', `sign-in-tests/${attempt}`)).result as { good: boolean; findings: { good: boolean; text: string }[]; claims: [string, string][] };
}
/** The whole way of somebody who signs in. */
async function enter(claims: Record<string, unknown>, tweak: Tweak = {}, b = new Browser(w), next?: string) {
  const r = await b.send('GET', idp.signIn(await b.start(entra, next), claims, tweak), undefined, { foreign: true });
  return { b, to: r.to, me: await b.me() };
}
const refused = async (claims: Record<string, unknown>, tweak: Tweak, why: RegExp, outcome = 'failed') => {
  const r = await enter(claims, tweak);
  expect([r.me, r.to]).toEqual([null, `${APP}/sign-in?problem=${outcome}`]);
  expect(await lastWhy()).toMatch(why);
};

describe('signing in with Microsoft Entra ID', () => {
  it('connects a person once by the address, and then knows them by their id', async () => {
    const p = await w.person('Dana Whitfield', ['clerk']);
    const who = member(TENANT, 'Dana Whitfield', p.email.toUpperCase());
    const first = await enter(who, {}, undefined, '/invoices?page=2');
    expect(first.to).toBe(`${APP}/invoices?page=2`);
    expect(first.me).toMatchObject({ name: 'Dana Whitfield', signedInWith: 'oidc', provider: 'Northfield account' });
    expect((await w.mailTo(p.email)).subject).toBe('You can now sign in with Northfield account');
    // A new name and a new address over there are still the same person.
    expect((await enter({ ...who, preferred_username: 'dana.miller@northfield.test' })).me.id).toBe(p.id);
    const mine = (await trail()).filter((e) => e.label === 'Dana Whitfield').map((e) => e.action);
    // The last one is the password, with which every person of these tests begins.
    expect(mine).toEqual(['person.signed_in', 'person.signed_in', 'person.connected', 'person.signed_in']);
    // Nothing is left that could be used again.
    expect(await w.db.selectFrom('signInAttempts').select('id').where('purpose', '=', 'sign_in').execute()).toHaveLength(0);
  });

  it('asks for the code of the provider with PKCE, a state and a nonce, and binds them to the browser', async () => {
    const b = new Browser(w);
    const r = await b.send('POST', 'auth/sso/start', { providerId: entra });
    const q = new URL(r.body.url).searchParams;
    expect(Object.fromEntries(q)).toMatchObject({ response_type: 'code', code_challenge_method: 'S256', scope: 'openid profile email', redirect_uri: `${APP}/api/auth/sso/callback` });
    expect(q.get('state')!.length).toBeGreaterThan(40);
    expect(q.get('nonce')!.length).toBeGreaterThan(40);
    expect(q.has('prompt')).toBe(false);
    expect(String(r.headers['set-cookie'])).toMatch(/^apex-go-[\w-]{10}=[\w-]{43}; Max-Age=600; Path=\/; HttpOnly; SameSite=Lax/);
    // The database keeps neither of them in a readable form.
    const { rows } = await w.owner.query("select a::text || encode(sealed, 'escape') as t from app.sign_in_attempts a");
    for (const { t } of rows) for (const secret of [q.get('state')!, q.get('nonce')!, [...b.jar.values()][0]!]) expect(t).not.toContain(secret);
  });

  it('uses a secure cookie name when the address is https', async () => {
    const own = await startWorld({ APP_URL: 'https://ap.northfield.test', ALLOW_PRIVATE_HOSTS: 'true' });
    const id = randomUUID();
    await own.db.insertInto('signInProviders').values({ id, name: 'X', kind: 'saml', settings: JSON.stringify({ entityId: 'x', signInUrl: 'https://idp.test/', certificates: [], emailFrom: null }), domains: ['x.test'], active: true, testedAt: new Date() }).execute();
    const r = await own.app.inject({ method: 'POST', url: '/api/auth/sso/start', payload: { providerId: id }, headers: { 'x-apex': '1' } });
    expect(String(r.headers['set-cookie'])).toMatch(/^__Host-apex-go-[\w-]{10}=[\w-]{43}; Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  });
});

describe('who it is', () => {
  it('does not believe an address that Microsoft does not vouch for ("nOAuth")', async () => {
    const victim = await w.person('Vera Victim', ['controller']);
    // Somebody writes the address of the victim into their own profile. The claim `email` then says it.
    await refused(member(TENANT, 'Mallory', 'mallory@northfield.test', { email: victim.email }), {}, /Nobody here has this email address/, 'nobody');
    await refused(member(TENANT, 'Mallory', 'mallory@other.test', { email: victim.email, xms_edov: false }), {}, /allowed domains/, 'nobody');
    await refused(member(TENANT, 'Mallory', victim.email, { acct: 1 }), {}, /guest/, 'nobody');
    await refused(member(TENANT, 'Mallory', victim.email, { acct: undefined }), {}, /"acct"/, 'nobody');
    expect((await enter(member(TENANT, 'Vera', 'v.victim@mail.northfield.test', { email: victim.email, xms_edov: true }))).me.id).toBe(victim.id);
  });
  it('refuses accounts of another directory, also with a good signature and the right address', async () => {
    const p = await w.person('Tina Tenant', ['clerk']);
    await refused(member(randomUUID(), 'Tina', p.email), {}, /another Microsoft directory/, 'nobody');
    await refused(member(TENANT, 'Tina', p.email), { claims: { iss: `${idp.url}/${randomUUID()}/v2.0` } }, /another provider/);
    await refused(member(TENANT, 'Tina', p.email, { oid: undefined }), {}, /does not|did not say who/, 'nobody');
  });
  it('accepts only the domains of this provider, and no subdomain', async () => {
    const p = await w.person('Dora Domain', ['clerk']);
    for (const address of ['dora@gmail.test', 'dora@evil.northfield.test', 'dora@northfield.test.evil.test']) {
      await w.db.updateTable('users').set({ email: address }).where('id', '=', p.id).execute();
      await refused(member(TENANT, 'Dora', address), {}, /allowed domains/, 'nobody');
    }
    expect(fromEntra({ tid: TENANT, oid: randomUUID(), acct: 0, preferred_username: '"a@evil.test"@northfield.test' }, TENANT).address).toBeNull();
  });
  it('keeps switched-off people out, connected or not, and says to them what it says to strangers', async () => {
    const known = await w.person('Gone Known', ['clerk']);
    const who = member(TENANT, 'Gone', known.email);
    expect((await enter(who)).me.id).toBe(known.id);
    const fresh = await w.person('Gone Fresh', ['clerk']);
    await w.db.updateTable('users').set({ active: false }).where('id', 'in', [known.id, fresh.id]).execute();
    await refused(who, {}, /switched off/, 'nobody');
    await refused(member(TENANT, 'Gone', fresh.email), {}, /switched off/, 'nobody');
    await refused(member(TENANT, 'Stranger', 'stranger@northfield.test'), {}, /Nobody here/, 'nobody');
  });
  it('never hands the account of somebody to the next person with the same address', async () => {
    const p = await w.person('Jo Smith', ['approver']);
    const old = (await enter(member(TENANT, 'Jo Smith', p.email))).me;
    expect(old.id).toBe(p.id);
    const next = member(TENANT, 'Jo Smith the second', p.email);
    await refused(next, {}, /already connected to another account/, 'nobody');
    // An administrator may decide that it is the same person after all. The old sessions end with the old connection.
    const [link] = await admin.get(`people/${p.id}/identities`);
    expect(link).toMatchObject({ provider: 'Northfield account', address: p.email });
    await admin.delete(`identities/${link.id}`);
    expect((await enter(next)).me.id).toBe(p.id);
  });
  it('adds new people only when that is switched on, with the role that was chosen', async () => {
    const company = await w.company('Northfield Logistics');
    const version = async () => (await admin.get('sign-in-providers')).providers.find((p: { id: string }) => p.id === entra).version;
    expect((await admin.send('PUT', `sign-in-providers/${entra}`, setup({ addPeople: true, addRole: 'admin' }))).body.error.fields).toHaveProperty('addRole');
    await admin.put(`sign-in-providers/${entra}`, setup({ addPeople: true, addRole: 'clerk', addCompanyId: company, version: await version() }));
    const { me } = await enter(member(TENANT, 'New Person', 'new.person@northfield.test'));
    expect(me).toMatchObject({ name: 'New Person', grants: [{ role: 'clerk', companyId: company }] });
    await refused(member(TENANT, 'Outsider', 'new.person@elsewhere.test'), {}, /allowed domains/, 'nobody');
    expect((await admin.send('PUT', `sign-in-providers/${entra}`, setup({ version: 1 }))).status).toBe(409);
    await admin.put(`sign-in-providers/${entra}`, setup());
    await refused(member(TENANT, 'Later Person', 'later.person@northfield.test'), {}, /Nobody here/, 'nobody');
  });
  it('takes an address from other providers only when they say that they checked it', () => {
    const base = { sub: '1', email: 'a@northfield.test' };
    expect(fromOpenId({ ...base, email_verified: true }).address).toBe('a@northfield.test');
    for (const email_verified of [false, undefined, 'true', 1]) expect(fromOpenId({ ...base, email_verified })).toMatchObject({ address: null, doubt: 'unvouched' });
    // A private Google account can have any address. Only `hd` says that the company runs it.
    const google = { ...base, email_verified: true, iss: 'https://accounts.google.com' };
    expect(fromOpenId(google).address).toBeNull();
    expect(fromOpenId({ ...google, hd: 'other.test' }).address).toBeNull();
    expect(fromOpenId({ ...google, hd: 'northfield.test' }).address).toBe('a@northfield.test');
  });
});

describe('attacks on the way back', () => {
  const someone = async () => { const p = await w.person('Sam Safe', ['clerk']); return member(TENANT, 'Sam Safe', p.email); };
  const late = `${APP}/sign-in?problem=late`;

  it('refuses tokens that are not from this provider, not for us, or not for this sign-in', async () => {
    const who = await someone();
    const hour = Math.floor(Date.now() / 1000) - 3600;
    await refused(who, { sign: 'none' }, /not signed/);
    await refused(who, { sign: 'hmac' }, /not signed/);
    await refused(who, { sign: 'stranger' }, /not signed/);
    await refused(who, { header: { kid: 'two' } }, /not signed/);
    await refused(who, { claims: { iss: 'https://login.evil.test' } }, /another provider/);
    await refused(who, { claims: { aud: randomUUID() } }, /another application/);
    await refused(who, { claims: { aud: [idp.clientId, 'other'], azp: 'other' } }, /another application/);
    await refused(who, { claims: { nonce: 'x'.repeat(43) } }, /does not belong/);
    await refused(who, { claims: { nonce: undefined } }, /a part of it is missing/);
    await refused(who, { claims: { iat: hour, exp: hour + 600 } }, /too old/);
    await refused(who, { claims: { nbf: hour + 7200 } }, /too old or not valid yet/);
    expect((await enter(who)).me.name).toBe('Sam Safe');
  });

  it('refuses a wrong state, no state, and a state of somebody else', async () => {
    const who = await someone();
    const b = new Browser(w);
    const back = new URL(idp.signIn(await b.start(entra), who));
    const real = back.searchParams.get('state')!;
    for (const state of ['', 'x'.repeat(43), `${real.slice(0, 10)}${'x'.repeat(33)}`]) {
      back.searchParams.set('state', state);
      expect((await b.send('GET', back.href)).to).toBe(late);
    }
    expect((await b.send('GET', `${APP}/api/auth/sso/callback?state=${real}&state=${real}&code=1`)).to).toBe(late);
    expect(await b.me()).toBeNull();
  });

  it('works only in the browser that started, so nobody can be signed in to the account of an attacker', async () => {
    const who = await someone();
    const attacker = new Browser(w);
    const victim = new Browser(w);
    const link = idp.signIn(await attacker.start(entra), who);
    expect((await victim.send('GET', link, undefined, { foreign: true })).to).toBe(late);
    expect(await victim.me()).toBeNull();
    // Also when the victim is in the middle of signing in themselves, or has a cookie with the right name.
    await victim.start(entra);
    const [name] = [...attacker.jar.keys()];
    victim.jar.set(name!, [...victim.jar.values()][0]!);
    expect((await victim.send('GET', link, undefined, { foreign: true })).to).toBe(late);
    expect(await victim.me()).toBeNull();
  });

  it('can only be started from our own pages', async () => {
    const b = new Browser(w);
    expect((await b.send('POST', 'auth/sso/start', { providerId: entra }, { foreign: true })).status).toBe(403);
    expect((await b.send('POST', 'auth/sso/start', { providerId: entra }, { headers: { origin: 'https://evil.test' } })).status).toBe(403);
    expect((await b.send('GET', 'auth/sso/start')).status).toBe(404);
  });

  it('uses every answer once, and for ten minutes', async () => {
    const who = await someone();
    const b = new Browser(w);
    const jar = async () => { const url = await b.start(entra); return { link: idp.signIn(url, who), jar: new Map(b.jar) }; };
    const one = await jar();
    expect((await b.send('GET', one.link)).to).toBe(`${APP}/`);
    const thief = new Browser(w);
    for (const [k, v] of one.jar) thief.jar.set(k, v);
    expect((await thief.send('GET', one.link)).to).toBe(late);
    expect(await thief.me()).toBeNull();
    // Two at the same moment: one of them wins.
    const two = await jar();
    const [x, y] = [new Browser(w), new Browser(w)];
    for (const t of [x, y]) for (const [k, v] of two.jar) t.jar.set(k, v);
    const both = await Promise.all([x.send('GET', two.link), y.send('GET', two.link)]);
    expect(both.map((r) => r.to).sort()).toEqual([`${APP}/`, late]);
    // The attempt of a test stays for its result, and is used up all the same.
    const a = new Browser(w, admin);
    const t = await a.ok('POST', `sign-in-providers/${entra}/test`);
    const before = new Map(a.jar);
    const twice = idp.signIn(t.url, member(TENANT, 'Group Admin', admin.email));
    expect((await a.send('GET', twice)).to).toContain('outcome=ok');
    for (const [k, v] of before) a.jar.set(k, v);
    expect((await a.send('GET', twice)).to).toBe(late);
    expect((await a.ok('GET', `sign-in-tests/${t.id}`)).result.good).toBe(true);
    const old = await jar();
    await w.owner.query("update app.sign_in_attempts set expires_at = now() - interval '1 second'");
    expect((await b.send('GET', old.link)).to).toBe(late);
  });

  it('sends the proof for the code along, so a stolen code is worth nothing', async () => {
    const who = await someone();
    const thief = new Browser(w);
    const b = new Browser(w);
    const stolen = new URL(idp.signIn(await b.start(entra), who)).searchParams.get('code')!;
    const own = new URL(idp.signIn(await thief.start(entra), who));
    own.searchParams.set('code', stolen);
    expect((await thief.send('GET', own.href)).to).toBe(late);
    expect(await thief.me()).toBeNull();
  });

  it('lets no other directory in, even if Microsoft described itself as the one for all of them', async () => {
    // For this very address the library replaces {tenantid} by whatever the token says.
    const real = globalThis.fetch;
    const all = await new FakeOpenId(`/${TENANT}/v2.0`).listen();
    vi.spyOn(globalThis, 'fetch').mockImplementation((url, init) => real(String(url).replace('https://login.microsoftonline.com', all.url), init));
    vi.spyOn(w.app.get(Reach), 'url').mockResolvedValue();
    all.lies = { issuer: 'https://login.microsoftonline.com/{tenantid}/v2.0' };
    const { id } = await admin.post('sign-in-providers', { ...setup({ name: 'Real address' }), loginUrl: null, clientId: all.clientId, clientSecret: all.secret });
    const b = new Browser(w, admin);
    const t = await b.ok('POST', `sign-in-providers/${id}/test`);
    const other = randomUUID();
    await b.send('GET', all.signIn(t.url, member(other, 'X', admin.email), { claims: { iss: `https://login.microsoftonline.com/${other}/v2.0` } }));
    expect((await b.ok('GET', `sign-in-tests/${t.id}`)).result.findings[0].text).toContain('another provider');
    vi.restoreAllMocks();
    all.stop();
    await admin.delete(`sign-in-providers/${id}`);
  });

  it('keeps codes, tokens, secrets and claims out of the log', async () => {
    const log = w.app.get<Log>(LOG);
    const lines: string[] = [];
    for (const level of ['info', 'warn', 'error', 'debug'] as const) vi.spyOn(log, level).mockImplementation((...args: unknown[]) => void lines.push(inspect(args, { depth: 20 })));
    const who = await someone();
    const secrets = [idp.secret, String(who.preferred_username), String(who.oid)];
    for (const tweak of [{ sign: 'stranger' }, { claims: { aud: 'x' } }, { claims: { exp: 1 } }, { claims: { nonce: 'n' } }, {}] as Tweak[]) {
      const b = new Browser(w);
      const back = idp.signIn(await b.start(entra), who, tweak);
      secrets.push(...new URL(back).searchParams.values(), ...[...b.jar.values()]);
      await b.send('GET', back);
      secrets.push(...[...b.jar.values()]);
    }
    vi.restoreAllMocks();
    expect(lines.length).toBeGreaterThan(8);
    for (const s of secrets) expect(lines.join('\n')).not.toContain(s);
  });

  it('never leads to another website afterwards', async () => {
    const who = await someone();
    for (const next of ['https://evil.test', '//evil.test', '/\\evil.test', '/\t/evil.test', 'javascript:alert(1)', '/%0d%0aset-cookie:x', '\\\\evil.test', '/sign-in?x', '/api/auth/me', '']) {
      const { to, me } = await enter(who, {}, undefined, next);
      expect(new URL(to).origin).toBe(APP);
      expect(to.startsWith(`${APP}/%0d`) || to === `${APP}/`).toBe(true);
      expect(me).not.toBeNull();
    }
  });

  it('says it plainly when somebody cancels, and repeats nothing of what stands in the address', async () => {
    const b = new Browser(w);
    const state = new URL(await b.start(entra)).searchParams.get('state')!;
    const r = await b.send('GET', `${APP}/api/auth/sso/callback?error=access_denied&error_description=${encodeURIComponent('<b>Call 555-0100</b>')}&state=${state}`);
    expect(r.to).toBe(`${APP}/sign-in?problem=canceled`);
    expect(JSON.stringify(await trail())).not.toContain('555-0100');
  });
});

it('slows down an address that keeps trying, but not for what the provider did wrong', async () => {
  const b = new Browser(w);
  const back = async (query: (state: string) => string) => b.send('GET', `${APP}/api/auth/sso/callback?${query(new URL(await b.start(entra)).searchParams.get('state')!)}`);
  for (let i = 0; i < 41; i += 1) await back((state) => `error=server_error&state=${state}`);
  const stranger = member(TENANT, 'Stranger', 'stranger@northfield.test');
  for (let i = 0; i < 40; i += 1) await b.send('GET', idp.signIn(await b.start(entra), stranger));
  const r = await b.send('POST', 'auth/sso/start', { providerId: entra });
  expect([r.status, r.body.error.code]).toEqual([429, 'too_many']);
  expect((await new Browser(w).send('POST', 'auth/sso/start', { providerId: entra })).status).toBe(200);
});

describe('sessions', () => {
  it('end after twelve hours, skip our own codes, and end at once when the provider is switched off', async () => {
    await w.db.updateTable('settings').set({ codesRequired: true }).execute();
    const p = await w.person('Shift Worker', ['clerk']);
    const { b, me } = await enter(member(TENANT, 'Shift Worker', p.email));
    expect(me.codesRequired).toBe(true);
    expect((await b.send('GET', 'org')).status).toBe(200);
    await w.db.updateTable('settings').set({ codesRequired: false }).execute();
    const s = await w.db.selectFrom('sessions').select('expiresAt').where('userId', '=', p.id).where('signedInWith', '=', 'oidc').executeTakeFirstOrThrow();
    expect((s.expiresAt.getTime() - Date.now()) / 3_600_000).toBeCloseTo(12, 1);
    await admin.post(`sign-in-providers/${entra}/switch-off`);
    expect(await b.me()).toBeNull();
    expect((await p.send('GET', 'auth/me')).status).toBe(200);
    expect((await new Browser(w).send('POST', 'auth/sso/start', { providerId: entra })).status).toBe(404);
    await admin.post(`sign-in-providers/${entra}/switch-on`);
  });
  it('do not start when the provider is switched off while somebody is there', async () => {
    const p = await w.person('Slow Typer', ['clerk']);
    const b = new Browser(w);
    const url = await b.start(entra);
    await admin.post(`sign-in-providers/${entra}/switch-off`);
    expect((await b.send('GET', idp.signIn(url, member(TENANT, 'Slow Typer', p.email)))).to).toBe(`${APP}/sign-in?problem=failed`);
    expect(await b.me()).toBeNull();
    expect(await w.db.selectFrom('identities').select('id').where('userId', '=', p.id).execute()).toHaveLength(0);
    await admin.post(`sign-in-providers/${entra}/switch-on`);
  });
});

describe('confirm that it is you', () => {
  const now = () => Math.floor(Date.now() / 1000);
  it('sends people through the provider again, and wants to see that they really signed in', async () => {
    const boss = await w.person('Company Admin', ['admin']);
    const who = member(TENANT, 'Company Admin', boss.email);
    const { b } = await enter(who);
    const settings = await b.ok('GET', 'settings');
    // The provider let them in without asking anything, so this session is not fresh.
    expect((await b.send('PUT', 'settings', settings)).body.error.code).toBe('confirm');
    expect((await b.send('POST', 'auth/confirm', { password: PASSWORD })).status).toBe(422);

    const again = async (claims: Record<string, unknown>, via = b) => {
      const { id, url } = await b.ok('POST', 'auth/sso/confirm');
      expect(new URL(url).searchParams.get('prompt')).toBe('login');
      expect(new URL(url).searchParams.has('max_age')).toBe(false);
      const r = await via.send('GET', idp.signIn(url, claims), undefined, { foreign: true });
      return r.to.replace(`${APP}/sign-in/window?attempt=${id}&outcome=`, '');
    };
    expect(await again({ ...who, auth_time: now() - 600 })).toBe('no_time');
    expect(await again({ ...who, auth_time: undefined })).toBe('no_time');
    // A time that is still to come would be fresh for ever.
    expect(await again({ ...who, auth_time: now() + 3600 })).toBe('no_time');
    expect(await again(member(TENANT, 'Somebody Else', 'else@northfield.test'))).toBe('nobody');
    expect((await b.send('PUT', 'settings', settings)).body.error.code).toBe('confirm');
    expect(await again(who)).toBe('ok');
    expect((await b.send('PUT', 'settings', settings)).status).toBe(200);
    expect((await trail()).some((e) => e.action === 'person.confirmed' && e.label === 'Company Admin')).toBe(true);
  });
  it('counts only for the session that asked', async () => {
    const p = await w.person('Two Sessions', ['admin']);
    const who = member(TENANT, 'Two Sessions', p.email);
    const { b } = await enter(who);
    const other = (await enter(who)).b;
    const { id, url } = await b.ok('POST', 'auth/sso/confirm');
    const session = [...b.jar].find(([k]) => k === 'apex')!;
    b.jar.set('apex', other.jar.get('apex')!);
    expect((await b.send('GET', idp.signIn(url, who))).to).toBe(`${APP}/sign-in/window?attempt=${id}&outcome=late`);
    b.jar.set(...session);
    for (const x of [b, other]) expect((await x.send('PUT', 'settings', {})).status).not.toBe(200);
  });
  it('is not offered to people with a password', async () => {
    expect((await admin.send('POST', 'auth/sso/confirm')).status).toBe(409);
  });
  it('is not needed right after a real sign-in', async () => {
    const p = await w.person('Just Typed', ['admin']);
    const { b } = await enter(member(TENANT, 'Just Typed', p.email, { auth_time: now() - 60 }));
    expect((await b.send('PUT', 'settings', await b.ok('GET', 'settings'))).status).toBe(200);
  });
});

describe('setting it up', () => {
  it('is for administrators of all companies, and asks who they are', async () => {
    const company = await w.company('Northfield Retail');
    const local = await w.person('Local Admin', [{ role: 'admin', companyId: company }]);
    for (const [method, url] of [['GET', 'sign-in-providers'], ['POST', `sign-in-providers/${entra}/test`], ['POST', `sign-in-providers/${entra}/switch-off`], ['DELETE', `sign-in-providers/${entra}`], ['GET', `people/${local.id}/identities`]] as const) expect((await local.send(method, url)).status).toBe(403);
    expect((await local.send('POST', 'sign-in-providers', setup({ name: 'Mine' }))).status).toBe(403);
    await age(admin, 16);
    for (const [method, url, body] of [['POST', 'sign-in-providers', setup({ name: 'Two' })], ['PUT', `sign-in-providers/${entra}`, setup()], ['POST', `sign-in-providers/${entra}/switch-off`], ['POST', `sign-in-providers/${entra}/test`], ['DELETE', `sign-in-providers/${entra}`]] as const)
      expect((await admin.send(method, url, body)).body.error.code).toBe('confirm');
    await admin.post('auth/confirm', { password: PASSWORD });
  });

  it('keeps the secret to itself, and asks for it again when it would go somewhere else', async () => {
    const { id } = await admin.post('sign-in-providers', setup({ name: 'Spare' }));
    await admin.put(`sign-in-providers/${id}`, setup({ name: 'Spare account', clientSecret: undefined }));
    for (const more of [{ loginUrl: 'http://127.0.0.1:1' }, { tenantId: randomUUID() }]) expect((await admin.send('PUT', `sign-in-providers/${id}`, setup({ name: 'Spare account', clientSecret: undefined, ...more }))).body.error.fields).toHaveProperty('clientSecret');
    const seen = JSON.stringify([await admin.get('sign-in-providers'), await admin.get('audit?size=200')]);
    expect(seen).not.toContain(idp.secret);
    const { rows } = await w.owner.query("select encode(secret, 'escape') as s from app.sign_in_providers where secret is not null");
    for (const r of rows) expect(r.s).not.toContain(idp.secret);
    await admin.delete(`sign-in-providers/${id}`);
  });

  it('looks at every address, also at those that the provider names', async () => {
    const own = await startWorld();
    const boss = await own.person('Outer Admin', ['admin']);
    const other = { service: 'openid', name: 'Other', domains: ['x.test'], clientId: 'x', clientSecret: 'long enough' };
    for (const issuer of ['http://127.0.0.1:1', 'https://127.0.0.1', 'https://169.254.169.254/latest', 'https://user:pass@example.com', 'ftp://x', 'nonsense']) expect((await boss.send('POST', 'sign-in-providers', { ...other, issuer })).body.error.fields).toHaveProperty('issuer');
    expect((await boss.send('POST', 'sign-in-providers', setup({ loginUrl: 'https://10.0.0.1' }))).body.error.fields).toHaveProperty('loginUrl');
    expect((await boss.send('POST', 'sign-in-providers', { ...other, issuer: 'https://login.microsoftonline.com/common/v2.0' })).body.error.fields.issuer).toContain('Entra');
    expect((await admin.send('POST', 'sign-in-providers', setup({ name: 'All tenants', tenantId: 'common' }))).body.error.fields).toHaveProperty('tenantId');

    const liar = await new FakeOpenId().listen();
    liar.lies = { token_endpoint: 'http://169.254.169.254/token' };
    const { id } = await admin.post('sign-in-providers', { ...other, issuer: liar.url, clientId: liar.clientId, clientSecret: liar.secret, name: 'Liar' });
    const b = new Browser(w, admin);
    const { id: attempt, url } = await b.ok('POST', `sign-in-providers/${id}/test`);
    const calls = vi.spyOn(globalThis, 'fetch');
    await b.send('GET', liar.signIn(url, { sub: '1' }));
    // Not even tried. Behind this address the cloud keeps the keys of the server.
    expect(calls).not.toHaveBeenCalled();
    vi.restoreAllMocks();
    expect((await b.ok('GET', `sign-in-tests/${attempt}`)).result).toMatchObject({ good: false, findings: [{ text: expect.stringContaining('could not be reached') }] });
    liar.stop();
    await admin.delete(`sign-in-providers/${id}`);
  });

  it('shows what came back before anybody can use it, and says what is missing', async () => {
    const { id } = await admin.post('sign-in-providers', setup({ name: 'Under test' }));
    expect((await admin.send('POST', `sign-in-providers/${id}/switch-on`)).body.error.message).toContain('Test it first');
    expect((await new Browser(w).send('GET', 'auth/sso/ways')).body.providers.map((p: { name: string }) => p.name)).toEqual(['Northfield account']);

    const guest = await pass(admin, id, member(TENANT, 'Guest', 'guest@partner.test', { acct: 1 }));
    expect(guest).toMatchObject({ good: false });
    expect((await admin.send('POST', `sign-in-providers/${id}/switch-on`)).status).toBe(409);
    const noTime = await pass(admin, id, member(TENANT, 'Group Admin', admin.email, { auth_time: undefined }));
    expect(noTime.good).toBe(true);
    expect(noTime.findings.find((f) => !f.good)?.text).toContain('auth_time');
    const good = await pass(admin, id);
    expect(good.findings.every((f) => f.good)).toBe(true);
    expect(good.findings.map((f) => f.text)).toContain('This is Group Admin.');
    expect(Object.fromEntries(good.claims)).toMatchObject({ preferred_username: admin.email, tid: TENANT });
    for (const noise of ['nonce', 'exp']) expect(Object.fromEntries(good.claims)).not.toHaveProperty(noise);
    // A test signs nobody in and connects nobody.
    expect(await w.db.selectFrom('identities').select('id').where('providerId', '=', id).execute()).toHaveLength(0);
    await admin.post(`sign-in-providers/${id}/switch-on`);
    // Another application over there has to be tested again.
    expect(await admin.put(`sign-in-providers/${id}`, setup({ name: 'Under test', clientId: randomUUID() }))).toMatchObject({ testAgain: true });
    expect((await admin.send('POST', `sign-in-providers/${id}/switch-on`)).status).toBe(409);
    await admin.delete(`sign-in-providers/${id}`);
  });

  it('tells the administrator when the secret is wrong, and everybody else nothing', async () => {
    const { id } = await admin.post('sign-in-providers', setup({ name: 'Wrong secret', clientSecret: 'not the right one' }));
    const b = new Browser(w, admin);
    const { id: attempt, url } = await b.ok('POST', `sign-in-providers/${id}/test`);
    await b.send('GET', idp.signIn(url, member(TENANT, 'X', admin.email)));
    expect((await b.ok('GET', `sign-in-tests/${attempt}`)).result.findings[0].text).toContain('does not accept the client secret');
    const other = await w.person('Other Admin', ['admin']);
    expect((await other.send('GET', `sign-in-tests/${attempt}`)).status).toBe(404);
    await admin.delete(`sign-in-providers/${id}`);
  });

  it('does not move to another issuer while people are connected', async () => {
    const r = await admin.send('PUT', `sign-in-providers/${entra}`, setup({ tenantId: randomUUID() }));
    expect([r.status, r.body.error.message]).toEqual([409, expect.stringContaining('People already sign in')]);
  });
});

it('switches passwords off only after an administrator has come in through the provider, and then keeps the door open', async () => {
  const own = await startWorld({ ALLOW_PRIVATE_HOSTS: 'true' });
  const boss = await own.person('Only Admin', ['admin']);
  const clerk = await own.person('Plain Clerk', ['clerk']);
  const settings = await boss.get('settings');
  const off = () => boss.send('PUT', 'settings', { ...settings, passwordSignIn: false });
  expect([(await off()).status, (await boss.get('settings')).passwordSignIn]).toEqual([409, true]);
  const { id } = await boss.post('sign-in-providers', setup());
  const b = new Browser(own, boss);
  const t = await b.ok('POST', `sign-in-providers/${id}/test`);
  await b.send('GET', idp.signIn(t.url, member(TENANT, 'Only Admin', boss.email)));
  await boss.post(`sign-in-providers/${id}/switch-on`);
  // A test is not enough, and neither is a clerk.
  expect((await off()).status).toBe(409);
  const c = new Browser(own);
  await c.send('GET', idp.signIn(await c.start(id), member(TENANT, 'Plain Clerk', clerk.email)));
  expect((await c.me()).name).toBe('Plain Clerk');
  expect((await off()).status).toBe(409);
  const a = new Browser(own);
  await a.send('GET', idp.signIn(await a.start(id), member(TENANT, 'Only Admin', boss.email)));
  expect((await clerk.send('GET', 'auth/me')).status).toBe(200);
  expect((await off()).status).toBe(200);
  // Whoever is still in with a password is out, except for administrators.
  expect([(await clerk.send('GET', 'auth/me')).status, (await boss.send('GET', 'auth/me')).status]).toEqual([401, 200]);

  expect((await c.send('GET', 'auth/sso/ways')).body).toEqual({ providers: [{ id, name: 'Northfield account' }], passwords: false });
  for (const [method, url, body] of [['POST', `sign-in-providers/${id}/switch-off`], ['DELETE', `sign-in-providers/${id}`], ['PUT', `sign-in-providers/${id}`, setup({ clientId: randomUUID() })]] as const) expect((await boss.send(method, url, body)).status).toBe(409);
  expect((await c.me()).name).toBe('Plain Clerk');

  // No way around it: not with the old password, not with a link from an email. Only administrators keep theirs.
  expect((await own.visitor().send('POST', 'auth/sign-in', { email: clerk.email, password: PASSWORD })).body.error.code).toBe('use_sso');
  expect((await own.visitor().send('POST', 'auth/sign-in', { email: boss.email, password: PASSWORD })).status).toBe(200);
  await own.visitor().post('auth/forgot-password', { email: clerk.email });
  expect(await own.db.selectFrom('mails').select('id').where('toAddress', '=', clerk.email).where('subject', 'like', '%password%').execute()).toHaveLength(0);
  await boss.post('people', { name: 'New Clerk', email: 'new.clerk@northfield.test', grants: [{ role: 'clerk', companyId: null }] });
  const mail = await own.mailTo('new.clerk@northfield.test');
  expect(mail.link).toBe(`${APP}/sign-in`);
  await boss.put('settings', { ...settings, passwordSignIn: true, version: undefined });
  await own.visitor().post('auth/forgot-password', { email: 'new.clerk@northfield.test' });
  const token = (await own.mailTo('new.clerk@northfield.test')).link!.split('#')[1]!;
  await boss.put('settings', { ...settings, passwordSignIn: false, version: undefined });
  expect((await own.visitor().send('POST', 'auth/new-password', { token, password: 'purple window seven boats' })).status).toBe(422);
});

describe('another OpenID Connect provider', () => {
  it('works with the address from the userinfo, and asks for a new sign-in with max_age', async () => {
    const okta = await new FakeOpenId('/oauth2/default').listen();
    const { id } = await admin.post('sign-in-providers', { service: 'openid', name: 'Okta', domains: ['northfield.test'], issuer: okta.issuer, clientId: okta.clientId, clientSecret: okta.secret });
    const b = new Browser(w, admin);
    const t = await b.ok('POST', `sign-in-providers/${id}/test`);
    expect(new URL(t.url).searchParams.get('max_age')).toBe('0');
    await b.send('GET', okta.signIn(t.url, { sub: 'okta-1' }, { userinfo: { email: admin.email, email_verified: true, name: 'Group Admin' } }));
    expect((await b.ok('GET', `sign-in-tests/${t.id}`)).result).toMatchObject({ good: true });
    await admin.post(`sign-in-providers/${id}/switch-on`);
    const p = await w.person('Olga Okta', ['clerk']);
    const go = async (userinfo: object, sub = 'okta-2') => { const c = new Browser(w); const r = await c.send('GET', okta.signIn(await c.start(id), { sub }, { userinfo: userinfo as Record<string, unknown> })); return [r.to, (await c.me())?.id]; };
    expect(await go({ email: p.email, email_verified: false })).toEqual([`${APP}/sign-in?problem=nobody`, undefined]);
    // Answers about somebody else do not count.
    expect((await go({ sub: 'okta-9', email: p.email, email_verified: true }))[1]).toBeUndefined();
    expect(await go({ email: p.email, email_verified: true })).toEqual([`${APP}/`, p.id]);
    okta.stop();
    // A provider that is down is said plainly, and does not take anybody else with it.
    await admin.put(`sign-in-providers/${id}`, { service: 'openid', name: 'Okta', domains: ['northfield.test'], issuer: okta.issuer, clientId: okta.clientId });
    const down = await new Browser(w).send('POST', 'auth/sso/start', { providerId: id });
    expect([down.status, down.body.error.message]).toEqual([502, 'Okta cannot be reached at the moment. Try again in a few minutes.']);
    await admin.delete(`sign-in-providers/${id}`);
  });
});
