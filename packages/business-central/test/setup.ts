import { afterEach, expect } from 'vitest';
import { BusinessCentral } from '../src/business-central.js';
import { BcError, type BcErrorCode } from '../src/errors.js';
import { sampleId, startMock, type MockBusinessCentral, type MockOptions } from '../src/mock/index.js';
import type { Timing } from '../src/patience.js';
import type { BcSettings, OutgoingInvoice } from '../src/types.js';

const open: MockBusinessCentral[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((mock) => mock.stop()));
});

export async function mockServer(options?: MockOptions): Promise<MockBusinessCentral> {
  const mock = await startMock(options);
  open.push(mock);
  return mock;
}

/** Waits a hundredth of the time, and remembers what it was asked for. */
export class QuickTiming implements Timing {
  readonly waits: number[] = [];
  ahead = 0;
  wait(ms: number): Promise<void> {
    this.waits.push(ms);
    return new Promise((done) => setTimeout(done, ms / 100));
  }
  now(): number {
    return Date.now() + this.ahead;
  }
}

export const connect = (mock: MockBusinessCentral, more: Partial<BcSettings> = {}, timing: Timing = new QuickTiming()): BusinessCentral =>
  new BusinessCentral({ ...mock.settings, ...more }, timing);

export const COMPANY = sampleId('Harbor Supply', 'company');
export const OTHER_COMPANY = sampleId('Harbor Logistics', 'company');
export const vendorId = (number: string, company = 'Harbor Supply') => sampleId(company, 'vendor', number);
export const accountId = (number: string, company = 'Harbor Supply') => sampleId(company, 'account', number);
export const department = (code: string) => ({
  dimensionId: sampleId('Harbor Supply', 'dimension', 'DEPARTMENT'),
  valueId: sampleId('Harbor Supply', 'dimension', 'DEPARTMENT', code),
});

export const PDF = new TextEncoder().encode('%PDF-1.7 an invoice');

/** Two taxed lines and one without tax: 100.10 + 59.90 + 40.00 + 16.40 tax. */
export function approved(changes: Partial<OutgoingInvoice> = {}): OutgoingInvoice {
  return {
    vendorId: vendorId('10000'),
    vendorInvoiceNumber: 'LP-2201',
    invoiceDate: '2026-12-18',
    postingDate: '2026-12-31',
    dueDate: '2027-01-17',
    currencyCode: 'USD',
    total: '216.40',
    tax: '16.40',
    salesTax: { accountId: accountId('60900'), exemptGroup: 'NONTAXABLE' },
    lines: [
      { accountId: accountId('60100'), description: 'Corrugated boxes', quantity: '10', unitPrice: '10.01', amount: '100.10', taxed: true, costCenter: department('WHS') },
      { accountId: accountId('60200'), description: 'Labels', quantity: '1', unitPrice: '59.90', amount: '59.90', taxed: true, costCenter: department('WHS') },
      { accountId: accountId('60300'), description: 'Delivery', quantity: '1', unitPrice: '40', amount: '40', taxed: false },
    ],
    document: { name: 'LP-2201.pdf', type: 'application/pdf', content: PDF },
    ...changes,
  };
}

/** The whole invoice is booked, once, with everything that belongs to it, and nothing else is left behind. */
export function expectBookedOnce(mock: MockBusinessCentral, total = '216.40'): void {
  const company = mock.company(COMPANY);
  expect(company.ledger.map(({ amount }) => amount)).toEqual([total]);
  expect(company.drafts).toEqual([]);
  expect(company.posted).toHaveLength(1);
  const [invoice] = company.posted;
  expect(invoice!.lines.map(({ sequence }) => sequence)).toEqual([10_000, 20_000, 30_000, 40_000, 50_000]);
  expect(invoice!.lines.map(({ dimensions }) => dimensions.length)).toEqual([0, 1, 1, 0, 1]);
  expect(invoice!.attachments.map(({ fileName, content }) => [fileName, Buffer.from(content).toString()])).toEqual([
    ['LP-2201.pdf', Buffer.from(PDF).toString()],
  ]);
}

export async function failure(work: Promise<unknown>): Promise<BcError> {
  const error = await work.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(BcError);
  return error as BcError;
}

export async function expectCode(work: Promise<unknown>, code: BcErrorCode): Promise<BcError> {
  const error = await failure(work);
  expect({ code: error.code, message: error.message }).toMatchObject({ code });
  return error;
}

export async function collect<T>(items: AsyncIterable<T>): Promise<T[]> {
  const list: T[] = [];
  for await (const item of items) list.push(item);
  return list;
}

export const isWrite = ({ method }: { method: string }): boolean => method !== 'GET';
