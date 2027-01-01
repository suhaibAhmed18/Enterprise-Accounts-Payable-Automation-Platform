import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { BusinessCentral } from '../src/index.js';
import { connect, expectCode, failure, mockServer, QuickTiming } from './setup.js';

const TOKEN = /oauth2/;

describe('signing in', () => {
  it('asks for one token when many calls start together, and keeps it', async () => {
    const mock = await mockServer({ delayMs: [1, 5] });
    const bc = connect(mock);
    await Promise.all(Array.from({ length: 20 }, () => bc.companies()));
    await bc.companies();
    expect(mock.signIns).toBe(1);
  });

  it('renews the token shortly before it ends', async () => {
    const mock = await mockServer({ tokenSeconds: 3600 });
    const timing = new QuickTiming();
    const bc = connect(mock, {}, timing);
    await bc.companies();
    timing.ahead = 54 * 60_000;
    await bc.companies();
    expect(mock.signIns).toBe(1);
    timing.ahead = 56 * 60_000;
    await bc.companies();
    expect(mock.signIns).toBe(2);
  });

  it('gets one new token for all calls that are refused together, and tries each once more', async () => {
    const mock = await mockServer();
    const bc = connect(mock);
    await bc.companies();
    mock.endTokens();
    await Promise.all(Array.from({ length: 20 }, () => bc.companies()));
    expect(mock.signIns).toBe(2);
  });

  it('gives up after the second refusal and says where to look', async () => {
    const mock = await mockServer();
    mock.fail({ path: /companies/, times: 99, fault: { kind: 'refuse', status: 401, code: 'Authentication_InvalidCredentials' } });
    const error = await expectCode(connect(mock).companies(), 'sign_in');
    expect(error.message).toContain('Microsoft Entra applications');
    expect(error.retry).toBe(false);
    expect(mock.requests).toHaveLength(2);
  });

  it('waits when the sign-in service is busy', async () => {
    const mock = await mockServer();
    const timing = new QuickTiming();
    mock.fail({ path: TOKEN, fault: { kind: 'refuse', status: 429, retryAfter: '4' } });
    mock.fail({ path: TOKEN, fault: { kind: 'drop', when: 'before' } });
    expect(await connect(mock, {}, timing).companies()).toHaveLength(2);
    expect(timing.waits[0]).toBe(4000);
    expect(timing.waits).toHaveLength(2);
  });

  it.each([
    ['clientSecret', 'wrong-secret', 'The client secret is wrong'],
    ['clientId', 'wrong-id', 'does not know this client ID'],
    ['tenantId', 'wrong-tenant', 'does not know this tenant ID'],
  ])('says what is wrong with the %s', async (field, value, words) => {
    const mock = await mockServer();
    const error = await expectCode(connect(mock, { [field]: value }).companies(), 'sign_in');
    expect(error.message).toContain(words);
    expect(error.retry).toBe(false);
  });
});

describe('secrets', () => {
  it('never show in an error, in the client or in what the client logs', async () => {
    const secret = 'very-secret-value';
    const mock = await mockServer();
    const shown: string[] = [];
    const show = (value: unknown) => shown.push(inspect(value, { depth: 20, showHidden: true }), JSON.stringify(value) ?? '');

    // The refusal of the mock repeats the secret, as a careless server could.
    const wrong = connect(mock, { clientSecret: secret });
    show(await failure(wrong.companies()));
    show(wrong);

    const bc = connect(mock);
    await bc.companies();
    show(bc);
    for (const fault of [{ kind: 'drop', when: 'before' }, { kind: 'refuse', status: 400 }, { kind: 'refuse', status: 401 }, { kind: 'hang', when: 'before' }] as const) {
      mock.fail({ path: /companies/, times: 4, fault });
      show(await failure(connect(mock, { timeoutMs: 50 }).companies()));
      mock.clearFaults();
    }
    const everything = shown.join('\n');
    expect(everything).not.toContain(secret);
    expect(everything).not.toContain(mock.settings.clientSecret);
    expect(everything).not.toContain('mock-token');
  });

  it('only travel encrypted, except on this computer', async () => {
    const mock = await mockServer();
    const settings = mock.settings;
    expect(() => new BusinessCentral({ ...settings, apiUrl: 'http://bc.example.com' })).toThrow(/must start with https/);
    expect(() => new BusinessCentral({ ...settings, loginUrl: 'http://login.example.com' })).toThrow(/must start with https/);
  });
});
