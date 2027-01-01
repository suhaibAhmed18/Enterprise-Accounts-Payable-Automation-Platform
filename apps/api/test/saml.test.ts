import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { LOG, type Log } from '../src/core/tokens.js';
import { fromSaml } from '../src/modules/sso/identity.js';
import { APP, Browser, FakeSaml, type Said, selfSigned } from './providers.js';
import { type Client, startWorld, type World } from './world.js';

let w: World;
let idp: FakeSaml;
let admin: Client;
let id: string;
beforeAll(async () => {
  w = await startWorld({ ALLOW_PRIVATE_HOSTS: 'true' });
  idp = new FakeSaml();
  admin = await w.person('Group Admin', ['admin']);
  id = (await admin.post('sign-in-providers', setup())).id;
  const b = new Browser(w, admin);
  const t = await b.ok('POST', `sign-in-providers/${id}/test`);
  expect((await b.post(idp.form(t.url, says(admin.email)))).to).toBe(`${APP}/sign-in/window?attempt=${t.id}&outcome=ok`);
  expect((await b.ok('GET', `sign-in-tests/${t.id}`)).result).toMatchObject({ good: true });
  await admin.post(`sign-in-providers/${id}/switch-on`);
});

const setup = (more: object = {}) => ({ service: 'saml', name: 'Northfield SAML', domains: ['northfield.test'], entityId: idp.entityId, signInUrl: idp.signInUrl, certificates: idp.certificate, ...more });
const says = (email: string, more: Said = {}): Said => ({ nameId: `id of ${email}`, attributes: { email, displayName: 'From SAML' }, ...more });
const lastWhy = async () => ((await admin.get('audit?size=50')).rows as { action: string; data: { why: string } }[]).find((e) => e.action === 'sign_in_provider.refused')?.data.why;
const late = `${APP}/sign-in?problem=late`;

async function enter(said: Said | ((url: string) => string), b = new Browser(w)) {
  const url = await b.start(id);
  const r = await b.post(idp.form(url, typeof said === 'function' ? said(url) : said));
  return { b, url, to: r.to, me: await b.me() };
}
const refused = async (said: Said | ((url: string) => string), why: RegExp, outcome = 'failed') => {
  const r = await enter(said);
  expect([r.me, r.to]).toEqual([null, `${APP}/sign-in?problem=${outcome}`]);
  expect(await lastWhy()).toMatch(why);
};

describe('signing in with SAML', () => {
  it('asks with our address, and takes a signed answer that the page of the provider posts', async () => {
    const p = await w.person('Dana Whitfield', ['clerk']);
    const b = new Browser(w);
    const url = await b.start(id, '/approvals');
    const asked = idp.read(url);
    expect(asked).toMatchObject({ acs: `${APP}/api/auth/sso/saml`, sp: `${APP}/api/auth/sso/metadata` });
    // Our own random value, and nothing about the person or where they want to go.
    expect(asked.relay).toMatch(/^[\w-]{43}$/);
    expect(asked.xml).not.toMatch(/ForceAuthn|RequestedAuthnContext/);
    expect((await b.post(idp.form(url, says(p.email)))).to).toBe(`${APP}/approvals`);
    expect(await b.me()).toMatchObject({ id: p.id, signedInWith: 'saml', provider: 'Northfield SAML' });
    // The same person with another address, and a response that is signed as well.
    expect((await enter(says('moved@elsewhere.test', { nameId: `id of ${p.email}`, signResponse: true }))).me.id).toBe(p.id);
  });
  it('tells the provider about us', async () => {
    const r = await new Browser(w).send('GET', 'auth/sso/metadata');
    expect([r.status, r.headers['content-type']]).toEqual([200, 'application/samlmetadata+xml; charset=utf-8']);
    for (const part of [`entityID="${APP}/api/auth/sso/metadata"`, `Location="${APP}/api/auth/sso/saml"`, 'WantAssertionsSigned="true"', 'bindings:HTTP-POST']) expect(r.body).toContain(part);
  });
  it('accepts the old and the new certificate while the provider changes them', async () => {
    const p = await w.person('Rolf Rollover', ['clerk']);
    const next = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const signed = says(p.email, { key: next.privateKey });
    await refused(signed, /not signed/);
    const bare = (pem: string) => pem.replace(/-----[^-]+-----/g, '').trim();
    await admin.put(`sign-in-providers/${id}`, setup({ certificates: `${bare(idp.certificate)}\n\n${bare(selfSigned(next, 'Next'))}` }));
    const list = (await admin.get('sign-in-providers')).providers[0];
    expect([list.active, list.certificates.length]).toEqual([true, 2]);
    expect((await enter(signed)).me.id).toBe(p.id);
    expect((await enter(says(p.email))).me.id).toBe(p.id);
    await admin.put(`sign-in-providers/${id}`, setup());
    await refused(signed, /not signed/);
  });
  it('ends the session when the provider says so', async () => {
    const p = await w.person('Short Stay', ['clerk']);
    await enter(says(p.email, { sessionUntil: Date.now() + 3_600_000 }));
    const s = await w.db.selectFrom('sessions').select('expiresAt').where('userId', '=', p.id).where('signedInWith', '=', 'saml').executeTakeFirstOrThrow();
    expect((s.expiresAt.getTime() - Date.now()) / 60_000).toBeCloseTo(60, 0);
  });
});

describe('the one address that other websites may post to', () => {
  const form = { 'content-type': 'application/x-www-form-urlencoded' };
  it('is the only one, and does nothing for a browser that is signed in', async () => {
    const b = new Browser(w, admin);
    expect((await b.send('POST', 'auth/sso/saml', '', { foreign: true, headers: form })).to).toBe(late);
    for (const url of ['auth/sign-out', 'auth/sso/start', 'auth/sso/confirm', 'auth/sso/saml/', 'auth/sso/saml/x', 'sign-in-providers']) {
      const r = await b.send('POST', url, '', { foreign: true, headers: form });
      expect([403, 404]).toContain(r.status);
    }
    expect((await b.send('PUT', 'auth/sso/saml', '', { foreign: true, headers: form })).status).toBe(404);
  });
  it('signs nobody in by itself: the browser has to show its cookie afterwards', async () => {
    const p = await w.person('Lured Person', ['clerk']);
    const attacker = new Browser(w);
    const victim = new Browser(w);
    const answer = idp.form(await attacker.start(id), says(p.email));
    // The attacker lets the browser of the victim post the answer of the attacker.
    victim.jar.set([...attacker.jar.keys()][0]!, 'x'.repeat(43));
    expect((await victim.post(answer)).to).toBe(late);
    expect(await victim.me()).toBeNull();
    expect((await victim.send('POST', 'auth/sso/saml', new URLSearchParams(answer).toString(), { foreign: true, headers: form })).headers['set-cookie']).toBeUndefined();
  });
  it('takes no answer that nobody asked for', async () => {
    const p = await w.person('Ursula Unasked', ['clerk']);
    const b = new Browser(w);
    const url = await b.start(id);
    for (const RelayState of ['', '/invoices', 'https://evil.test', 'x'.repeat(43)]) expect((await b.post({ ...idp.form(url, says(p.email, { inResponseTo: null })), RelayState })).to).toBe(late);
    expect((await b.send('GET', `auth/sso/finish?state=${idp.read(url).relay}`)).to).toBe(late);
    // Not through the door of the other protocol either.
    expect((await b.send('GET', `auth/sso/callback?code=x&state=${idp.read(await b.start(id)).relay}`)).to).toBe(`${APP}/sign-in?problem=failed`);
    expect(await lastWhy()).toMatch(/does not belong/);
    await refused(says(p.email, { inResponseTo: null }), /does not belong/);
    await refused(says(p.email, { inResponseTo: '_of-another-request' }), /does not belong/);
    // The request in the signed part counts, not the one outside.
    await refused((u) => idp.wrap(idp.read(u), idp.sign(idp.assertion(idp.read(u), says(p.email, { inResponseTo: '_of-another-request' })), 'Assertion')), /does not belong/);
    await refused((u) => idp.wrap(idp.read(u), idp.sign(idp.assertion(idp.read(u), says(p.email, { inResponseTo: null })), 'Assertion')), /does not belong/);
  });
});

describe('attacks on the answer', () => {
  const email = async () => (await w.person('Vera Victim', ['controller'])).email;

  it('refuses what is not signed, or signed by somebody else, or in a weak way', async () => {
    const v = await email();
    const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 });
    await refused(says(v, { sign: false }), /not signed/);
    // A signature around the whole answer does not replace the one of the assertion.
    await refused(says(v, { sign: false, signResponse: true }), /not signed/);
    await refused(says(v, { key: stranger.privateKey }), /not signed/);
    await refused(says(v, { method2: { signature: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1' } }), /outdated/);
    await refused(says(v, { method2: { digest: 'http://www.w3.org/2000/09/xmldsig#sha1' } }), /outdated/);
    // Our copy of the certificate is public, so it must never count as a password.
    await refused(says(v, { method2: { signature: 'http://www.w3.org/2000/09/xmldsig#hmac-sha1', hmac: idp.certificate } }), /outdated/);
    await refused((u) => idp.xml(u, says(v)).replace(/<ds:SignatureValue>|<SignatureValue>/, '$&AAAA'), /not signed/);
  });

  it('refuses every change after the signature', async () => {
    const v = await email();
    const mine = 'mallory@northfield.test';
    for (const [from, to] of [[`id of ${mine}`, `id of ${v}`], [`>${mine}<`, `>${v}<`]]) await refused((u) => idp.xml(u, says(mine)).replaceAll(from!, to!), /not signed/);
  });

  it('refuses signature wrapping, wherever the genuine assertion is moved to', async () => {
    const v = await email();
    const mine = says('mallory@northfield.test');
    const pieces = (u: string) => {
      const asked = idp.read(u);
      const genuine = idp.sign(idp.assertion(asked, mine), 'Assertion');
      const signature = /<Signature[\s\S]*<\/Signature>/.exec(genuine)![0];
      return { asked, genuine, signature, evil: idp.assertion(asked, says(v)) };
    };
    const put = (evil: string, what: string) => evil.replace('</saml:Issuer>', `</saml:Issuer>${what}`);
    const idOf = (x: string) => /ID="([^"]+)"/.exec(x)![1]!;
    const shapes: ((u: string) => string)[] = [
      (u) => { const { asked, genuine, evil } = pieces(u); return idp.wrap(asked, evil + genuine); },
      (u) => { const { asked, genuine, evil } = pieces(u); return idp.wrap(asked, genuine + evil); },
      (u) => { const { asked, genuine, evil } = pieces(u); return idp.wrap(asked, evil + `<samlp:Extensions>${genuine}</samlp:Extensions>`); },
      (u) => { const { asked, genuine, signature, evil } = pieces(u); return idp.wrap(asked, put(evil, signature) + `<samlp:Extensions>${genuine}</samlp:Extensions>`); },
      (u) => { const { asked, genuine, signature, evil } = pieces(u); return idp.wrap(asked, put(evil, signature.replace('</Signature>', `<Object>${genuine.replace(signature, '')}</Object></Signature>`))); },
      (u) => { const { asked, genuine, signature, evil } = pieces(u); return idp.wrap(asked, put(evil.replace(idOf(evil), idOf(genuine)), signature.replace('</Signature>', `<Object>${genuine.replace(signature, '')}</Object></Signature>`))); },
      (u) => { const { asked, genuine, evil } = pieces(u); return idp.wrap(asked, evil.replace('</saml:Assertion>', `${genuine}</saml:Assertion>`)); },
      // The signature stands outside of what it signs.
      (u) => { const { asked, genuine, signature, evil } = pieces(u); return idp.wrap(asked, evil + signature + `<x>${genuine.replace(signature, '')}</x>`); },
      // The genuine one stays in its place, and an unsigned one hides beside it.
      (u) => { const { asked, genuine, evil } = pieces(u); return idp.wrap(asked, genuine + `<samlp:Extensions>${evil}</samlp:Extensions>`); },
    ];
    for (const shape of shapes) await refused(shape, /not built as it should be/);
    // Without our own look at it, the library still has to refuse. See the script that breaks each check once.
    expect(shapes).toHaveLength(9);
  });

  it('refuses comments, document types and everything else that parsers read in different ways', async () => {
    const v = await email();
    const [user, host] = v.split('@');
    // Signed for "victim@northfield.test.evil.test". A comment would cut it off for a careless reader, and no signature notices.
    const long = says(`${v}.evil.test`, { nameId: `id of ${v}.evil.test` });
    await refused((u) => idp.xml(u, long).replaceAll(`${host}.evil.test`, `${host}<!-- -->.evil.test`), /not built/);
    await refused((u) => idp.xml(u, says(v)).replace(`>${user}@`, `><![CDATA[${user}]]>@`), /not built/);
    await refused((u) => `<!DOCTYPE x [<!ENTITY e SYSTEM "file:///etc/passwd">]>${idp.xml(u, says(v)).replace('From SAML', '&e;')}`, /not built/);
    await refused((u) => `<!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>${idp.xml(u, says(v))}`, /not built/);
    await refused((u) => idp.xml(u, says(v)).replace('<samlp:Status>', '<?php x?><samlp:Status>'), /not built/);
    await refused((u) => idp.xml(u, says(v)).replace('<samlp:Status>', '<samlp:Status'), /not built/);
    await refused(() => 'not xml at all', /not built/);
    await refused(() => '', /not built/);
    await refused((u) => idp.xml(u, says(v)).replaceAll('samlp:Response', 'samlp:LogoutResponse'), /not built/);
    await refused((u) => idp.wrap(idp.read(u), ''), /not built/);
    await refused((u) => idp.wrap(idp.read(u), '<saml:EncryptedAssertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion"/>'), /encrypted/);
    await refused(says(v, { attributes: { email: v, photo: 'a'.repeat(400_000) } }), /not built/);
  });

  it('refuses answers for somebody else, for another address, and from another provider', async () => {
    const v = await email();
    await refused(says(v, { audience: 'https://other-app.test' }), /another application/);
    await refused(says(v, { audience: null }), /another application/);
    await refused(says(v, { issuer: 'https://idp.evil.test' }), /another provider/);
    await refused(says(v, { recipient: 'https://other-app.test/acs' }), /another address/);
    await refused(says(v, { recipient: null }), /another address/);
    await refused(says(v, { destination: 'https://other-app.test/acs' }), /another address/);
    await refused(says(v, { method: 'urn:oasis:names:tc:SAML:2.0:cm:sender-vouches' }), /another address/);
    // Two confirmations, and each of them fits only in a part.
    const second = (change: (one: string) => string) => (x: string) => x.replace(/<saml:SubjectConfirmation .*<\/saml:SubjectConfirmation>/, (one) => one.replace(/Recipient="[^"]+"/, 'Recipient="https://other-app.test/acs"') + change(one));
    await refused(says(v, { before: second((one) => one.replace(/InResponseTo="[^"]+"/, 'InResponseTo="_of-another-request"')) }), /another address/);
    await refused(says(v, { before: second((one) => one.replace(/NotOnOrAfter="[^"]+"/, `NotOnOrAfter="${new Date(Date.now() - 600_000).toISOString()}"`)) }), /another address/);
    expect((await enter(says(v, { before: second((one) => one) }))).me).not.toBeNull();
    expect((await enter(says(v, { destination: null }))).me).not.toBeNull();
  });

  it('allows two minutes between the clocks, and no more', async () => {
    const v = await email();
    const at = (minutes: number) => Date.now() + minutes * 60_000;
    await refused(says(v, { until: at(-3) }), /too old/);
    await refused(says(v, { from: at(3) }), /not valid yet/);
    expect((await enter(says(v, { until: at(-1) }))).me).not.toBeNull();
    expect((await enter(says(v, { from: at(1) }))).me).not.toBeNull();
  });

  it('keeps answers and names out of the log', async () => {
    const log = w.app.get<Log>(LOG);
    const lines: string[] = [];
    for (const level of ['info', 'warn', 'error', 'debug'] as const) vi.spyOn(log, level).mockImplementation((...args: unknown[]) => void lines.push(inspect(args, { depth: 20 })));
    const v = await email();
    for (const more of [{ audience: `https://${v}` }, { issuer: `https://${v}` }, { sign: false }, { nameId: v, format: 'urn:oasis:names:tc:SAML:2.0:nameid-format:transient' }, {}] as Said[]) await enter(says(v, more));
    vi.restoreAllMocks();
    expect(lines.length).toBeGreaterThan(8);
    expect(lines.join('\n')).not.toContain(v);
    expect(lines.join('\n')).not.toContain('Assertion');
  });

  it('takes every assertion once, even if everything else were reset', async () => {
    const v = await email();
    const b = new Browser(w);
    const url = await b.start(id);
    const jar = new Map(b.jar);
    const form = idp.form(url, says(v));
    expect((await b.post(form)).to).toBe(`${APP}/`);
    const thief = new Browser(w);
    for (const [k, x] of jar) thief.jar.set(k, x);
    expect((await thief.post(form)).to).toBe(late);
    // Two copies at the same moment.
    const second = idp.form(await b.start(id), says(v));
    const both = await Promise.all([b.post(second), b.post(second)]);
    expect(both.filter((r) => r.to === `${APP}/`)).toHaveLength(1);
    // As if the attempt had not been used up: the assertion itself is remembered.
    const c = new Browser(w);
    const again = await c.start(id);
    const assertion = idp.sign(idp.assertion(idp.read(again), says(v)), 'Assertion');
    const answer = idp.form(again, idp.wrap(idp.read(again), assertion));
    await c.send('POST', 'auth/sso/saml', new URLSearchParams(answer).toString(), { foreign: true, headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    await w.owner.query("update app.sign_in_attempts set stage = 'sent', answer = null");
    expect((await c.post(answer)).to).toBe(`${APP}/sign-in?problem=failed`);
    expect(await lastWhy()).toMatch(/used before/);
  });
});

describe('who it is', () => {
  const tid = randomUUID();
  const sts = `https://sts.windows.net/${tid}/`;
  const ms = (n: string) => `http://schemas.microsoft.com/identity/claims/${n}`;
  const upn = 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name';
  const nameId = { value: 'dana@northfield.test', format: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress' };

  it('uses the object id of Microsoft Entra, never the address in the name id', () => {
    const oid = randomUUID();
    const a = { [ms('objectidentifier')]: [oid], [ms('identityprovider')]: [sts], [upn]: ['dana@northfield.test'] };
    expect(fromSaml(sts, nameId, a, null)).toEqual({ subject: oid, address: 'dana@northfield.test', doubt: null });
    expect(() => fromSaml(sts, nameId, {}, null)).toThrow(/did not say who/);
    expect(fromSaml(sts, nameId, { ...a, [ms('identityprovider')]: [`https://sts.windows.net/${randomUUID()}/`] }, null)).toMatchObject({ address: null, doubt: 'guest' });
    expect(fromSaml(sts, nameId, { ...a, acct: ['1'] }, null)).toMatchObject({ address: null, doubt: 'guest' });
    expect(fromSaml(sts, nameId, { [ms('objectidentifier')]: [oid], [upn]: ['dana@northfield.test'] }, null)).toMatchObject({ address: null, doubt: 'no_acct' });
  });
  it('wants a name that stays the same, and one address', async () => {
    const p = await w.person('Nora Name', ['clerk']);
    await refused(says(p.email, { format: 'urn:oasis:names:tc:SAML:2.0:nameid-format:transient' }), /stays the same/, 'nobody');
    await refused(says(p.email, { nameId: '' }), /stays the same/, 'nobody');
    await refused(says(p.email, { attributes: { email: [p.email, 'second@northfield.test'] } }), /does not vouch/, 'nobody');
    await refused(says(p.email, { attributes: {} }), /does not vouch/, 'nobody');
    await refused(says('nora@elsewhere.test'), /allowed domains/, 'nobody');
    await refused(says('nobody@northfield.test'), /Nobody here/, 'nobody');
    expect(fromSaml('x', nameId, {}, null).address).toBe('dana@northfield.test');
    expect(fromSaml('x', { value: '7', format: null }, { mail: ['a@b.test'], work: ['c@d.test'] }, 'work').address).toBe('c@d.test');
    const own = await enter(says(p.email));
    expect(own.me.id).toBe(p.id);
    await w.db.updateTable('users').set({ active: false }).where('id', '=', p.id).execute();
    await refused(says(p.email), /switched off/, 'nobody');
  });
});

it('confirms with a new sign-in, and looks at the time in the signed answer', async () => {
  const p = await w.person('Company Admin', ['admin']);
  const { b } = await enter(says(p.email, { signedInAt: Date.now() - 3_600_000 }));
  const settings = await b.ok('GET', 'settings');
  const save = async () => (await b.send('PUT', 'settings', settings)).body.error?.code ?? 'saved';
  expect(await save()).toBe('confirm');
  const again = async (more: Said) => {
    const { id: attempt, url } = await b.ok('POST', 'auth/sso/confirm');
    expect(idp.read(url).xml).toContain('ForceAuthn="true"');
    return (await b.post(idp.form(url, says(p.email, more)))).to.replace(`${APP}/sign-in/window?attempt=${attempt}&outcome=`, '');
  };
  expect(await again({ signedInAt: Date.now() - 600_000 })).toBe('no_time');
  expect(await again({ signedInAt: null })).toBe('no_time');
  expect(await again({ nameId: 'somebody else' })).toBe('nobody');
  expect(await again({ sign: false })).toBe('failed');
  expect(await save()).toBe('confirm');
  expect(await again({})).toBe('ok');
  expect(await save()).toBe('saved');
});

it('understands certificates as people paste them, and refuses what would not protect anybody', async () => {
  const bad = async (certificates: string) => (await admin.send('POST', 'sign-in-providers', setup({ name: 'Bad', certificates }))).body.error.fields?.certificates;
  const weak = generateKeyPairSync('rsa', { modulusLength: 1024 });
  const curve = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  expect(await bad('hello')).toContain('not a certificate');
  expect(await bad(idp.certificate.slice(0, 400))).toContain('BEGIN CERTIFICATE');
  expect(await bad(idp.key.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString())).toContain('BEGIN CERTIFICATE');
  expect(await bad(selfSigned(weak, 'Weak'))).toContain('weak key');
  expect(await bad(selfSigned(curve, 'Curve'))).toBeTruthy();
  expect((await admin.send('POST', 'sign-in-providers', setup({ name: 'Bad', signInUrl: 'javascript:alert(1)' }))).body.error.fields).toHaveProperty('signInUrl');
});

it('warns when the provider names people by an address that can move on', async () => {
  const b = new Browser(w, admin);
  const t = await b.ok('POST', `sign-in-providers/${id}/test`);
  await b.post(idp.form(t.url, says(admin.email, { nameId: admin.email })));
  const { good, findings } = (await b.ok('GET', `sign-in-tests/${t.id}`)).result;
  expect([good, findings.find((f: { good: boolean }) => !f.good).text]).toEqual([true, expect.stringContaining('The name ID is an email address')]);
});

it('forgets used assertions and old attempts at night', async () => {
  await w.owner.query("update app.saml_assertions set expires_at = now() - interval '1 second'; update app.sign_in_attempts set expires_at = now() - interval '1 second'");
  const { Worker } = await import('../src/worker.js');
  await w.app.get(Worker).handlers.tidy.run({}, { id: '1', lastTry: true, signal: new AbortController().signal });
  const { rows } = await w.owner.query('select (select count(*) from app.saml_assertions) + (select count(*) from app.sign_in_attempts) as n');
  expect(Number(rows[0].n)).toBe(0);
});
