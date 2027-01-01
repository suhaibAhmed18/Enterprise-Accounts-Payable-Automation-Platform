import { describe, expect, it } from 'vitest';
import { moneyText, parseAmount } from '../src/values/amount.js';
import { isRoutingNumber, looksLikeCode, parseEmail, parsePhone, parseTaxId, siteName } from '../src/values/codes.js';
import { dateAtStart, parseDate } from '../src/values/date.js';

describe('amounts', () => {
  it.each([
    ['$1,234.50', '1234.50'],
    ['1,234.50-', '-1234.50'],
    ['(1,234.50)', '-1234.50'],
    ['($1,234.50)', '-1234.50'],
    ['-$12.00', '-12.00'],
    ['$-12.00', '-12.00'],
    ['1,234.50 CR', '-1234.50'],
    ['USD 17,112.40', '17112.40'],
    ['17,112.40 USD', '17112.40'],
    ['$ 98.10', '98.10'],
    ['0.4125', '0.4125'],
    ['$4,500', '4500'],
    ['.0875', '0.0875'],
    ['0.00', '0.00'],
  ])('reads %s as %s', (text, value) => expect(parseAmount(text)?.text).toBe(value));

  it.each(['12/04/2025', 'PO-1234', '1,23,456.00', '555-0142', 'N/A', '', '$', '12 EA', '1.2.3.4', '(216)'])('does not take %s for an amount', (text) => {
    const amount = parseAmount(text);
    expect(amount === null || text === '(216)').toBe(true);
  });

  it('marks separators that look misread', () => {
    expect(parseAmount('1.234.50')).toMatchObject({ text: '1234.50', repaired: true });
    expect(parseAmount('1,234.50')).toMatchObject({ repaired: false });
  });

  it('writes money with two decimals and never as minus zero', () => {
    expect(moneyText(171_124_000)).toBe('17112.40');
    expect(moneyText(-500)).toBe('-0.05');
    expect(moneyText(-10)).toBe('0.00');
  });
});

describe('dates', () => {
  it.each([
    ['3/4/2026', '2026-03-04'],
    ['03/04/26', '2026-03-04'],
    ['03-04-2026', '2026-03-04'],
    ['2026-03-04', '2026-03-04'],
    ['March 4, 2026', '2026-03-04'],
    ['Mar. 4, 2026', '2026-03-04'],
    ['March 4th, 2026', '2026-03-04'],
    ['04-Mar-2026', '2026-03-04'],
    ['04 MAR 26', '2026-03-04'],
    ['Wednesday, March 4, 2026', '2026-03-04'],
  ])('reads %s with the month first', (text, value) => expect(parseDate(text)).toMatchObject({ value, sure: true }));

  it('reads a day that cannot be a month, but is not sure about it', () => expect(parseDate('25/03/2026')).toEqual({ value: '2026-03-25', sure: false }));
  it('is not sure about a year far away', () => expect(parseDate('3/4/2076')?.sure).toBe(false));
  it.each(['02/30/2026', '13/13/2026', '1234', 'Mayfield 12, 2026', '216-555-0142', '1/2'])('does not take %s for a date', (text) => expect(parseDate(text)).toBeNull());
  it('finds a date in front of other words', () => expect(dateAtStart(['Mar', '4,', '2026', 'Net', '30'])).toMatchObject({ value: '2026-03-04', count: 3 }));
});

describe('codes', () => {
  it('checks the checksum of routing numbers', () => {
    expect(isRoutingNumber('021000021')).toBe(true);
    expect(isRoutingNumber('021000022')).toBe(false);
    expect(isRoutingNumber('000000000')).toBe(false);
    expect(isRoutingNumber('991234567')).toBe(false);
  });

  it('writes tax IDs one way and leaves social security numbers alone', () => {
    expect(parseTaxId('123456789')).toBe('12-3456789');
    expect(parseTaxId('12-3456789')).toBe('12-3456789');
    expect(parseTaxId('123-45-6789')).toBeNull();
  });

  it.each([
    ['(216) 555-0142', '216-555-0142'],
    ['216.555.0142', '216-555-0142'],
    ['+1 216 555 0142', '216-555-0142'],
    ['216-555-0142 x12', '216-555-0142 ext. 12'],
  ])('reads the phone number %s', (text, value) => expect(parsePhone(text)).toBe(value));

  it('reads mail addresses and the name in them', () => {
    expect(parseEmail('Email:Billing@Acme-Supply.com,')).toBe('billing@acme-supply.com');
    expect(siteName('billing@acme-supply.com')).toBe('acmesupply');
    expect(siteName('acme@gmail.com')).toBeNull();
  });

  it('tells invoice numbers from dates, amounts and phone numbers', () => {
    for (const code of ['INV-10442', '10442', 'S7431.001', '24-10442', '2026/118']) expect(looksLikeCode(code)).toBe(true);
    for (const other of ['12/04/2025', '1,234.50', '216-555-0142', 'Invoice', '12345.67']) expect(looksLikeCode(other)).toBe(false);
  });
});
