import { beforeAll, describe, expect, it } from 'vitest';
import { codeAt, matchingStep } from '../src/modules/auth/codes.js';
import { type Client, PASSWORD, startWorld, type World } from './world.js';

let w: World;
beforeAll(async () => { w = await startWorld(); });
const signIn = (c: Client, email: string, password = PASSWORD) => c.send('POST', 'auth/sign-in', { email, password });
const age = (who: Client, column: string, minutes: number) => w.owner.query(`update app.sessions set ${column} = now() - interval '${minutes} minutes' where user_id = $1`, [who.id]);

describe('signing in', () => {
  it('answers the same for an unknown address, a wrong password and somebody who left', async () => {
    const gone = await w.person('Gone Person', ['clerk']);
    await w.db.updateTable('users').set({ active: false }).where('id', '=', gone.id).execute();
    const known = await w.person('Known Person', ['clerk']);
    const answers = [await signIn(w.visitor(), 'nobody@northfield.test'), await signIn(w.visitor(), known.email, 'wrong'), await signIn(w.visitor(), gone.email)];
    for (const a of answers) expect([a.status, a.body]).toEqual([401, answers[0]!.body]);
    expect((await gone.send('GET', 'auth/me')).status).toBe(401);
  });

  it('keeps only a hash of the session and sets a safe cookie', async () => {
    const p = await w.person('Cookie Person', ['clerk']);
    const c = w.visitor();
    const r = await signIn(c, p.email.toUpperCase());
    expect(String(r.headers['set-cookie'])).toMatch(/HttpOnly.*SameSite=Lax/i);
    const { rows } = await w.owner.query("select encode(token_hash, 'escape') as t from app.sessions");
    expect(rows.some((x) => x.t.includes(c.cookie.split('=')[1]))).toBe(false);
  });

  it('pauses after five wrong tries, also for the right password, and only for that account', async () => {
    const p = await w.person('Guessed Person', ['clerk']);
    const other = await w.person('Other Person', ['clerk']);
    for (let i = 0; i < 5; i += 1) expect((await signIn(w.visitor(), p.email, `wrong ${i}`)).status).toBe(401);
    const blocked = await signIn(w.visitor(), p.email);
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect((await signIn(w.visitor(), other.email)).status).toBe(200);
  });

  it('ends a session after 12 quiet hours, on sign-out, and for every other device after a new password', async () => {
    const p = await w.person('Busy Person', ['clerk']);
    const second = w.visitor();
    await signIn(second, p.email);
    await p.post('auth/password', { current: PASSWORD, password: 'quiet harbor lemon train' });
    expect((await second.send('GET', 'auth/me')).status).toBe(401);
    expect((await p.send('GET', 'auth/me')).status).toBe(200);
    await age(p, 'seen_at', 12 * 60 + 1);
    expect((await p.send('GET', 'auth/me')).status).toBe(401);
    await signIn(p, p.email, 'quiet harbor lemon train');
    const old = p.cookie;
    await p.post('auth/sign-out');
    p.cookie = old;
    expect((await p.send('GET', 'auth/me')).status).toBe(401);
  });

  it('refuses requests that other websites cause', async () => {
    const p = await w.person('Lured Person', ['clerk']);
    expect((await p.send('POST', 'auth/sign-out', {}, { 'x-apex': '' })).status).toBe(403);
    expect((await p.send('POST', 'auth/sign-out', {}, { origin: 'https://evil.test' })).status).toBe(403);
    expect((await p.send('GET', 'auth/me')).status).toBe(200);
  });
});

it('lets a whole office work from one address, and stops a flood of sign-ins', async () => {
  const p = await w.person('Office Person', ['clerk']);
  p.ip = '203.0.113.7';
  for (let i = 0; i < 100; i += 1) await p.get('auth/me');
  const c = w.visitor();
  c.ip = p.ip;
  const answers = [];
  for (let i = 0; i < 62; i += 1) answers.push((await c.send('POST', 'auth/forgot-password', { email: 'nobody@northfield.test' })).status);
  expect(answers.slice(0, 60).every((s) => s === 204)).toBe(true);
  expect(answers.at(-1)).toBe(429);
  expect((await p.send('GET', 'auth/me')).status).toBe(200);
  // Another way to write the same address is still the same address.
  const d = w.visitor();
  const again = [];
  for (let i = 0; i < 62; i += 1) again.push((await d.send('POST', '/api/auth/%66orgot-password', { email: 'nobody@northfield.test' })).status);
  expect([again[0], again.at(-1)]).toEqual([204, 429]);
});

describe('guessing', () => {
  it('a code is not easier with fifty tries at the same moment', async () => {
    const p = await w.person('Careful Person', ['clerk']);
    const { secret } = await p.post('auth/codes/start');
    await p.post('auth/codes/finish', { code: w.codeFor(secret, -1) });
    const thief = w.visitor();
    await thief.post('auth/sign-in', { email: p.email, password: PASSWORD });
    const tries = await Promise.all(Array.from({ length: 50 }, (_, i) => thief.send('POST', 'auth/code', { code: String(100_000 + i) })));
    expect(tries.filter((r) => r.status === 422).length).toBeLessThanOrEqual(5);
    expect(tries.filter((r) => r.status === 429).length).toBeGreaterThanOrEqual(45);
  });
  it('a password is not either', async () => {
    const p = await w.person('Guessed Person', ['clerk']);
    const wrong = await Promise.all(Array.from({ length: 20 }, (_, i) => w.visitor().send('POST', 'auth/sign-in', { email: p.email, password: `wrong ${i}` })));
    expect(wrong.filter((r) => r.status === 401).length).toBeLessThanOrEqual(5);
  });
  it('keeps nobody out of the place where they always sign in', async () => {
    const p = await w.person('Kept Out', ['controller']);
    for (let i = 0; i < 6; i += 1) await w.visitor().send('POST', 'auth/sign-in', { email: p.email, password: `wrong ${i}` });
    expect((await w.visitor().send('POST', 'auth/sign-in', { email: p.email, password: PASSWORD })).status).toBe(429);
    const desk = Object.assign(w.visitor(), { ip: p.ip });
    expect((await desk.send('POST', 'auth/sign-in', { email: p.email, password: PASSWORD })).status).toBe(200);
    for (let i = 0; i < 5; i += 1) expect((await desk.send('POST', 'auth/sign-in', { email: p.email, password: `wrong ${i}` })).status).toBe(401);
    expect((await desk.send('POST', 'auth/sign-in', { email: p.email, password: PASSWORD })).status).toBe(429);
  });
});

describe('codes', () => {
  it('match the published test values', () => {
    // RFC 6238, appendix B, for the secret "12345678901234567890"
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    for (const [time, code] of [[59, '287082'], [1111111109, '081804'], [1234567890, '005924'], [2000000000, '279037']] as const) expect(codeAt(secret, Math.floor(time / 30))).toBe(code);
    expect(matchingStep(secret, '287082', 59_000 + 30_000)).toBe(1);
    expect(matchingStep(secret, '287082', 59_000 + 61_000)).toBeNull();
  });

  it('are asked for after the password, work once, and open nothing before that', async () => {
    const p = await w.person('Careful Person', ['clerk']);
    const { secret, link } = await p.post('auth/codes/start');
    expect(link).toContain(`secret=${secret}`);
    expect((await p.send('POST', 'auth/codes/finish', { code: '000000' })).status).toBe(422);
    const { recoveryCodes } = await p.post('auth/codes/finish', { code: w.codeFor(secret, -1) });
    expect(recoveryCodes).toHaveLength(10);

    const c = w.visitor();
    expect((await signIn(c, p.email)).body).toEqual({ next: 'code' });
    const half = c.cookie;
    expect((await c.send('GET', 'auth/me')).body.error.code).toBe('code');
    expect((await c.send('GET', 'org')).status).toBe(401);
    expect((await c.send('POST', 'auth/code', { code: w.codeFor(secret, -1) })).status).toBe(422);
    await c.post('auth/code', { code: w.codeFor(secret) });
    expect(c.cookie).not.toBe(half);
    expect((await c.get('auth/me')).codesOn).toBe(true);

    const again = w.visitor();
    await signIn(again, p.email);
    expect((await again.send('POST', 'auth/code', { code: w.codeFor(secret) })).status).toBe(422);
    await again.post('auth/code', { code: `${recoveryCodes[0].slice(0, 5)}-${recoveryCodes[0].slice(5).toLowerCase()}` });
    const third = w.visitor();
    await signIn(third, p.email);
    expect((await third.send('POST', 'auth/code', { code: recoveryCodes[0] })).status).toBe(422);
    expect((await w.mailTo(p.email)).subject).toContain('recovery code');
  });

  it('can be made a duty, and then nothing works before they are set up', async () => {
    const own = await startWorld();
    const admin = await own.person('Strict Admin', ['admin']);
    await own.db.updateTable('settings').set({ codesRequired: true }).execute();
    expect((await admin.send('GET', 'org')).body.error.code).toBe('set_up_codes');
    expect((await admin.get('auth/me')).codesRequired).toBe(true);
    const { secret } = await admin.post('auth/codes/start');
    await admin.post('auth/codes/finish', { code: own.codeFor(secret) });
    await admin.get('org');
    expect((await admin.send('POST', 'auth/codes/stop')).status).toBe(422);
  });
});

describe('links in emails', () => {
  it('let somebody choose a new password once, and close every session', async () => {
    const p = await w.person('Forgetful Person', ['clerk']);
    await w.visitor().post('auth/forgot-password', { email: p.email });
    const token = (await w.mailTo(p.email)).link!.split('#')[1]!;
    await w.visitor().post('auth/forgot-password', { email: 'nobody@northfield.test' });
    const c = w.visitor();
    expect(await c.post('auth/link', { token })).toMatchObject({ purpose: 'reset', name: 'Forgetful Person' });
    expect((await c.send('POST', 'auth/new-password', { token, password: 'password1234' })).status).toBe(422);
    expect((await c.send('POST', 'auth/new-password', { token, password: 'Forgetful1234' })).status).toBe(422);
    await c.post('auth/new-password', { token, password: 'purple window seven boats' });
    expect((await c.send('POST', 'auth/new-password', { token, password: 'purple window eight boats' })).status).toBe(422);
    expect((await p.send('GET', 'auth/me')).status).toBe(401);
    expect((await c.get('auth/me')).name).toBe('Forgetful Person');
  });

  it('are too old after an hour, and the text leaves the database once it is sent', async () => {
    const p = await w.person('Slow Person', ['clerk']);
    await w.visitor().post('auth/forgot-password', { email: p.email });
    const token = (await w.mailTo(p.email)).link!.split('#')[1]!;
    await w.drain();
    expect((await w.mailTo(p.email)).body).toBe('');
    await w.owner.query("update app.mail_tokens set expires_at = now() - interval '1 second' where user_id = $1", [p.id]);
    expect((await w.visitor().send('POST', 'auth/link', { token })).status).toBe(422);
  });
});

it('asks again who it is before sensitive steps', async () => {
  const admin = await w.person('Fresh Admin', ['admin']);
  await age(admin, 'confirmed_at', 16);
  const settings = await admin.get('settings');
  expect((await admin.send('PUT', 'settings', settings)).body.error.code).toBe('confirm');
  expect((await admin.send('POST', 'auth/confirm', { password: 'wrong' })).status).toBe(422);
  await admin.post('auth/confirm', { password: PASSWORD });
  await admin.put('settings', settings);
});
