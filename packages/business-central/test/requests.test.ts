import { describe, expect, it } from 'vitest';
import type { MockFault } from '../src/mock/index.js';
import { approved, COMPANY, connect, expectBookedOnce, expectCode, failure, mockServer, QuickTiming } from './setup.js';

const busy = (status: number, retryAfter?: string): MockFault => ({ kind: 'refuse', status, ...(retryAfter === undefined ? {} : { retryAfter }) });

describe('temporary errors', () => {
  it.each([429, 503])('%i waits as long as Business Central asks', async (status) => {
    const mock = await mockServer();
    const timing = new QuickTiming();
    mock.fail({ path: /companies/, fault: busy(status, '7') });
    expect(await connect(mock, {}, timing).companies()).toHaveLength(2);
    expect(timing.waits).toEqual([7000]);
  });

  it('understands a date in Retry-After', async () => {
    const mock = await mockServer();
    const timing = new QuickTiming();
    mock.fail({ path: /companies/, fault: busy(503, new Date(Date.now() + 20_000).toUTCString()) });
    await connect(mock, {}, timing).companies();
    expect(timing.waits[0]).toBeGreaterThan(17_000);
    expect(timing.waits[0]).toBeLessThanOrEqual(20_000);
  });

  it('otherwise waits longer each time, never exactly the same, and not forever', async () => {
    const mock = await mockServer();
    const timing = new QuickTiming();
    mock.fail({ path: /companies/, times: 99, fault: busy(502) });
    const error = await expectCode(connect(mock, {}, timing).companies(), 'busy');
    expect(error.retry).toBe(true);
    expect(mock.requests).toHaveLength(4);
    const [first, second, third] = timing.waits as [number, number, number];
    expect(timing.waits).toHaveLength(3);
    expect(first).toBeGreaterThanOrEqual(250);
    expect(first).toBeLessThanOrEqual(500);
    expect(second).toBeGreaterThanOrEqual(500);
    expect(third).toBeGreaterThanOrEqual(1000);
    expect(third).toBeLessThanOrEqual(2000);
  });

  it('leaves a very long wait to the caller', async () => {
    const mock = await mockServer();
    const timing = new QuickTiming();
    mock.fail({ path: /companies/, fault: busy(429, '600') });
    const error = await expectCode(connect(mock, {}, timing).companies(), 'busy');
    expect(error.retry).toBe(true);
    expect(timing.waits).toEqual([]);
  });

  it('reads again after a broken connection or a missing answer', async () => {
    const mock = await mockServer();
    mock.fail({ path: /companies/, fault: { kind: 'drop', when: 'after' } });
    mock.fail({ path: /companies/, fault: { kind: 'hang', when: 'before' } });
    expect(await connect(mock, { timeoutMs: 100 }).companies()).toHaveLength(2);
    expect(mock.requests).toHaveLength(3);
  });

  it('gets through when the limit is reached again and again', async () => {
    const mock = await mockServer({ throttle: { requests: 4, windowMs: 30, retryAfterSeconds: 4 } });
    await connect(mock).post(COMPANY, approved());
    expect(mock.requests.some(({ status }) => status === 429)).toBe(true);
    expectBookedOnce(mock);
  });
});

describe('writing', () => {
  it('is repeated at once only when it was turned away unread', async () => {
    const mock = await mockServer();
    mock.fail({ method: 'POST', path: /purchaseInvoices$/, times: 2, fault: busy(429, '1') });
    await connect(mock).post(COMPANY, approved());
    expect(mock.requests.slice(0, 5).map(({ method }) => method)).toEqual(['GET', 'POST', 'POST', 'POST', 'GET']);
    expectBookedOnce(mock);
  });

  it('honors Retry-After of a 503 before it looks what happened', async () => {
    const mock = await mockServer();
    const timing = new QuickTiming();
    mock.fail({ method: 'POST', path: /NAV\.post/, fault: busy(503, '9') });
    await connect(mock, {}, timing).post(COMPANY, approved());
    expect(timing.waits).toEqual([9000]);
    expectBookedOnce(mock);
  });
});

describe('without a connection', () => {
  it('says what to check', async () => {
    const mock = await mockServer();
    const bc = connect(mock, { apiUrl: 'http://127.0.0.1:1' });
    const error = await expectCode(bc.companies(), 'unreachable');
    expect(error.message).toContain('127.0.0.1:1 can not be reached');
    expect(error.retry).toBe(true);
  });

  it('names the limit when no answer comes', async () => {
    const mock = await mockServer();
    mock.fail({ path: /companies/, times: 9, fault: { kind: 'hang', when: 'before' } });
    const error = await expectCode(connect(mock, { timeoutMs: 60 }).companies(), 'unreachable');
    expect(error.details).toEqual({ cause: 'TimeoutError' });
  });

  it('does not follow a redirect with the sign-in', async () => {
    const mock = await mockServer();
    const seen: RequestInit[] = [];
    const bc = connect(mock, { fetch: (url, request) => (seen.push(request!), fetch(url, request)) });
    await bc.companies();
    expect(seen.map(({ redirect }) => redirect)).toEqual(['error', 'error']);
  });
});

it('passes on an error that is not from Business Central', async () => {
  const mock = await mockServer();
  const timing = { wait: () => Promise.resolve(), now: () => { throw new RangeError('broken clock'); } };
  await expect(connect(mock, {}, timing).companies()).rejects.toThrow(RangeError);
  await failure(connect(mock, { environment: 'Nowhere' }).companies());
});
