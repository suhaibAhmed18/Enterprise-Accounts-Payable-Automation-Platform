import { describe, expect, it } from 'vitest';
import { makePlan } from '../src/plan.js';
import type { OutgoingInvoice, OutgoingLine } from '../src/types.js';
import { accountId, approved, COMPANY, department } from './setup.js';

const plan = (changes: Partial<OutgoingInvoice> = {}) => makePlan(COMPANY, approved(changes));
const line = (changes: Partial<OutgoingLine> = {}): OutgoingLine => ({
  accountId: accountId('60300'), description: 'Delivery', quantity: '1', unitPrice: '10', amount: '10', taxed: true, ...changes,
});
const one = (changes: Partial<OutgoingLine>, total: string) => plan({ lines: [line(changes)], tax: '0', total }).lines[0]!;

describe('the plan for an invoice', () => {
  it('recognizes the same invoice whatever the case, spaces and content', () => {
    expect(plan({ vendorInvoiceNumber: ' lp-2201' }).key).toBe(plan({ postingDate: '2027-01-02' }).key);
    expect(plan({ vendorInvoiceNumber: 'LP-2202' }).key).not.toBe(plan().key);
  });

  it('marks other content with another reference', () => {
    const marker = plan().marker;
    expect(marker).toMatch(/^Sent by Apex AP, reference [0-9a-f]{16}-[0-9a-f]{16}$/);
    expect(plan().marker).toBe(marker);
    const others = [
      plan({ postingDate: '2027-01-02' }),
      plan({ lines: approved().lines.map((each) => ({ ...each, description: 'Other' })) }),
      plan({ document: { name: 'LP-2201.pdf', type: 'application/pdf', content: new Uint8Array([1]) } }),
      plan({ salesTax: { accountId: accountId('60300') } }),
    ];
    expect(new Set([marker, ...others.map((other) => other.marker)]).size).toBe(5);
  });

  it.each([
    [{ quantity: '3', unitPrice: '3.333333', amount: '10.00' }, '10', '3', '3.33333'],
    [{ quantity: '2.5', unitPrice: '4', amount: '10' }, '10', '2.5', '4'],
    [{ quantity: '-2', unitPrice: '5', amount: '-10' }, '-10', '-2', '5'],
    [{ quantity: '2', unitPrice: '5.5', amount: '10' }, '10', '1', '10'],
    [{ quantity: '0', unitPrice: '0', amount: '10' }, '10', '1', '10'],
    [{ quantity: '1', unitPrice: '1.005', amount: '1.01' }, '1.01', '1', '1.005'],
  ])('sends %j so that the amount is exact', (changes, total, quantity, unitCost) => {
    const planned = one(changes, total);
    expect([planned.quantity.toFixed(), planned.unitCost.toFixed()]).toEqual([quantity, unitCost]);
  });

  it('adds without floats', () => {
    const cents = Array.from({ length: 10 }, () => line({ unitPrice: '0.1', amount: '0.1' }));
    expect(plan({ lines: cents, tax: '0.2', total: '1.2' }).total.toFixed()).toBe('1.2');
  });

  it('gives the tax line a cost center only when the taxed lines agree', () => {
    const taxLine = (...centers: OutgoingLine['costCenter'][]) =>
      plan({ lines: centers.map((costCenter) => line(costCenter ? { costCenter } : {})), tax: '1', total: String(centers.length * 10 + 1) }).lines.at(-1)!;
    expect(taxLine(department('OPS'), department('OPS')).costCenter).toEqual(department('OPS'));
    expect(taxLine(department('OPS'), department('ADM')).costCenter).toBeUndefined();
    expect(taxLine(department('OPS'), undefined).costCenter).toBeUndefined();
  });

  it('makes no tax line without tax', () => {
    expect(plan({ lines: [line()], tax: '0', total: '10' }).lines).toHaveLength(1);
  });

  it('cuts long descriptions and cleans file names', () => {
    expect(one({ description: 'x'.repeat(120) }, '10').description).toHaveLength(100);
    const name = (given: string) => plan({ document: { name: given, type: '', content: new Uint8Array() } }).document!.name;
    expect(name('a/b:c?.pdf')).toBe('a-b-c-.pdf');
    expect(name(`${'n'.repeat(300)}.pdf`)).toBe(`${'n'.repeat(246)}.pdf`);
    expect(name('')).toBe('invoice.pdf');
  });

  it.each<[string, Partial<OutgoingInvoice>, RegExp]>([
    ['no number', { vendorInvoiceNumber: '  ' }, /no number of the supplier/],
    ['a number that is too long', { vendorInvoiceNumber: '1'.repeat(36) }, /longer than the 35 characters/],
    ['no lines', { lines: [] }, /no lines/],
    ['an amount in words', { total: '1,000.00' }, /The total is not a number: "1,000.00"/],
    ['a wrong line amount', { lines: [line({ amount: 'NaN' })] }, /amount of line 1/],
    ['an impossible date', { postingDate: '2026-13-01' }, /posting date is not a date/],
    ['a wrong account', { lines: [line({ accountId: '60300' })], tax: '0', total: '10' }, /account of line 1 has no valid/],
  ])('refuses %s', (_what, changes, words) => {
    expect(() => plan(changes)).toThrow(words);
  });
});
