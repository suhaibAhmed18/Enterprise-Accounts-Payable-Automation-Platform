import { beforeAll, describe, expect, it } from 'vitest';
import type { MockBusinessCentral, MockFault } from '../src/mock/index.js';
import { accountId, approved, COMPANY, connect, expectBookedOnce, expectCode, failure, isWrite, mockServer } from './setup.js';

/** What one undisturbed posting writes, in order. Every test below breaks at each of these. */
const steps = [
  'POST purchaseInvoices',
  'POST purchaseInvoiceLines',
  'POST dimensionSetLines',
  'POST purchaseInvoiceLines',
  'POST dimensionSetLines',
  'POST purchaseInvoiceLines',
  'POST purchaseInvoiceLines',
  'POST dimensionSetLines',
  'POST documentAttachments',
  'PATCH attachmentContent',
  'POST Microsoft.NAV.post',
];
const each = steps.map((name, index) => ({ step: `${index + 1}, ${name}`, index }));
const lastPart = (path: string) => path.split('/').at(-1);
const ANY_WRITE = /\/api\/v2\.0\//;

beforeAll(async () => {
  const mock = await mockServer();
  await connect(mock).post(COMPANY, approved());
  // If this changes, the tests below no longer cover every step.
  expect(mock.requests.filter(isWrite).map(({ method, path }) => `${method} ${lastPart(path)}`)).toEqual(steps);
});

/** Breaks the write with this position, whatever its method. */
function failWrite(mock: MockBusinessCentral, index: number, fault: MockFault, times = 1): void {
  const method = steps[index]!.split(' ')[0]!;
  const skip = steps.slice(0, index).filter((step) => step.startsWith(method)).length;
  mock.fail({ method, path: ANY_WRITE, skip, times, fault });
}

/** A server that loses its power after a number of writes: what it sent arrived, and it never does anything again. */
function dyingAfter(writes: number, onDeath: () => void): typeof fetch {
  let left = writes;
  return async (url, request) => {
    if (left === 0) {
      onDeath();
      return new Promise<never>(() => undefined);
    }
    const response = await fetch(url, request);
    if (request?.method !== 'GET' && !String(url).includes('/oauth2/')) left--;
    return response;
  };
}

describe('a crash, then a second attempt by a new process', () => {
  it.each(each)('after write $step', async ({ index }) => {
    const mock = await mockServer();
    await new Promise<void>((dead) => {
      void connect(mock, { fetch: dyingAfter(index + 1, dead) }).post(COMPANY, approved());
      if (index === steps.length - 1) {
        // After the last write only reading is left, so wait for the booking itself.
        const watch = setInterval(() => mock.company(COMPANY).ledger.length && (clearInterval(watch), dead()), 5);
      }
    });
    const posted = await connect(mock).post(COMPANY, approved());
    expectBookedOnce(mock);
    expect(posted.number).toBe(mock.company(COMPANY).posted[0]!.number);
    expect(posted.alreadyThere).toBe(index === steps.length - 1);
  });
});

describe('an answer that never arrives, within one call', () => {
  const quick = { timeoutMs: 150 };

  describe.each<[string, MockFault]>([
    ['the work was done and the connection broke', { kind: 'drop', when: 'after' }],
    ['the connection broke before the work', { kind: 'drop', when: 'before' }],
    ['the work was done and no answer came in time', { kind: 'hang', when: 'after' }],
    ['a gateway in between gave up', { kind: 'refuse', status: 504 }],
  ])('%s', (_name, fault) => {
    it.each(each)('at write $step', async ({ index }) => {
      const mock = await mockServer();
      failWrite(mock, index, fault);
      const posted = await connect(mock, quick).post(COMPANY, approved());
      expectBookedOnce(mock);
      expect(posted).toMatchObject({ number: mock.company(COMPANY).posted[0]!.number, alreadyThere: false });
    });
  });

  it.each(each)('the work is done long after the connection broke, at write $step', async ({ index }) => {
    const mock = await mockServer();
    failWrite(mock, index, { kind: 'late', ms: 40 });
    await connect(mock, quick).post(COMPANY, approved());
    await new Promise((done) => setTimeout(done, 80));
    expect(mock.company(COMPANY).ledger).toHaveLength(1);
    // An invoice that was created so late stays as a draft. It can not be posted, and the next call removes it.
    await connect(mock, quick).post(COMPANY, approved());
    expect(mock.company(COMPANY).ledger).toHaveLength(1);
    expect(mock.company(COMPANY).drafts).toEqual([]);
  });
});

describe('when it stays unclear', () => {
  it('says so, allows another attempt, and that one finds out', async () => {
    const mock = await mockServer();
    failWrite(mock, steps.length - 1, { kind: 'drop', when: 'after' });
    let down = false;
    const connection = connect(mock, {
      fetch: async (url, request) => {
        if (down) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
        if (String(url).includes('NAV.post')) down = true;
        return fetch(url, request);
      },
    });
    const error = await expectCode(connection.post(COMPANY, approved()), 'unreachable');
    expect(error.retry).toBe(true);
    expect(error.message).toContain('not known yet whether it is posted');

    down = false;
    expect(await connection.post(COMPANY, approved())).toMatchObject({ alreadyThere: true });
    expectBookedOnce(mock);
  });

  it('never repeats a write without looking first', async () => {
    const mock = await mockServer();
    failWrite(mock, 0, { kind: 'drop', when: 'after' }, 99);
    await failure(connect(mock).post(COMPANY, approved()));
    const kinds = mock.requests.map((request) => (isWrite(request) ? 'write' : 'look'));
    expect(kinds.join(' ')).not.toContain('write write');
  });
});

describe('many calls for the same invoice at the same time', () => {
  it('20 calls in one process', async () => {
    const mock = await mockServer({ delayMs: [0, 8] });
    const bc = connect(mock);
    const all = await Promise.all(Array.from({ length: 20 }, () => bc.post(COMPANY, approved())));
    expectBookedOnce(mock);
    expect(new Set(all.map(({ number }) => number)).size).toBe(1);
    expect(all.filter(({ alreadyThere }) => !alreadyThere)).toHaveLength(1);
    expect(mock.company(COMPANY).invoices).toHaveLength(1);
  });

  it.each([1, 2, 3])('20 processes that do not know of each other, round %i', async () => {
    const mock = await mockServer({ delayMs: [0, 12] });
    const all = await Promise.all(Array.from({ length: 20 }, () => connect(mock).post(COMPANY, approved())));
    const company = mock.company(COMPANY);
    expect(company.ledger.map(({ amount }) => amount)).toEqual(['216.40']);
    expect(company.drafts).toEqual([]);
    expect(new Set(all.map(({ id }) => id))).toEqual(new Set([company.posted[0]!.id]));
    expect(all.filter(({ alreadyThere }) => !alreadyThere)).toHaveLength(1);
  });

  it('different invoices do not wait for each other', async () => {
    const mock = await mockServer({ delayMs: [5, 10] });
    const bc = connect(mock);
    const numbers = Array.from({ length: 8 }, (_, index) => `LP-${index}`);
    await Promise.all(numbers.map((vendorInvoiceNumber) => bc.post(COMPANY, approved({ vendorInvoiceNumber }))));
    expect(mock.company(COMPANY).ledger.map(({ externalNumber }) => externalNumber).sort()).toEqual(numbers);
    const creations = mock.requests.slice(0, 20).filter(({ method, path }) => method === 'POST' && path.endsWith('/purchaseInvoices'));
    expect(creations.length).toBeGreaterThan(1);
  });
});

it.each(each.slice(1))('starts again when somebody deletes our draft just before write $step', async ({ index }) => {
  const mock = await mockServer();
  const company = mock.company(COMPANY);
  let writes = 0;
  const bc = connect(mock, {
    fetch: (url, request) => {
      if (request?.method !== 'GET' && !String(url).includes('/oauth2/') && writes++ === index) company.delete(company.drafts[0]!);
      return fetch(url, request);
    },
  });
  expect(await bc.post(COMPANY, approved())).toMatchObject({ alreadyThere: false });
  expectBookedOnce(mock);
});

it('never deletes an invoice that is posted at the very moment when its draft is removed', async () => {
  const mock = await mockServer();
  const company = mock.company(COMPANY);
  // With this setting, Business Central deletes posted invoices too.
  company.data.allowDeletionBefore = '2099-01-01';
  company.vendor(approved().vendorId).taxLiable = true;
  let posted = false;
  const bc = connect(mock, {
    fetch: (url, request) => {
      if (request?.method === 'DELETE' && !posted) {
        posted = true;
        company.post(company.drafts[0]!);
      }
      return fetch(url, request);
    },
  });
  // Business Central adds 16.40 tax to our tax line here, so the draft has to go. A person posts it first.
  const error = await expectCode(bc.post(COMPANY, approved({ salesTax: { accountId: accountId('60900') } })), 'duplicate');
  expect(posted).toBe(true);
  expect(company.posted).toHaveLength(1);
  expect(error.details).toMatchObject({ number: company.posted[0]!.number, total: '232.80', approved: '216.40' });
});

describe('everything at once', () => {
  it.each([1, 2, 3, 4, 5, 6])('several processes, lost answers, throttling and slow requests, round %i', async (round) => {
    const mock = await mockServer({ delayMs: [0, 6], throttle: { requests: 60, windowMs: 40, retryAfterSeconds: 1 } });
    for (const [index, kind] of (['drop', 'hang', 'drop'] as const).entries()) {
      mock.fail({ method: 'POST', path: ANY_WRITE, skip: round * (index + 2), times: 2, fault: { kind, when: round % 2 ? 'after' : 'before' } });
    }
    mock.fail({ path: /NAV\.post/, fault: { kind: 'drop', when: 'after' } });
    const attempts = await Promise.allSettled(Array.from({ length: 5 }, () => connect(mock, { timeoutMs: 200 }).post(COMPANY, approved())));
    for (const attempt of attempts) if (attempt.status === 'rejected') expect(attempt.reason).toMatchObject({ retry: true });
    await connect(mock).post(COMPANY, approved());
    expect(mock.company(COMPANY).ledger.map(({ amount }) => amount)).toEqual(['216.40']);
    expect(mock.company(COMPANY).drafts).toEqual([]);
  });
});
