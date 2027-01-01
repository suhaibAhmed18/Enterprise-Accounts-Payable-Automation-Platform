import { startOf, tabsFor } from '@/lib/start';
import { describe, expect, it } from 'vitest';
import { readDay, sayDay, showDay, toDate, toDay } from '@/lib/dates';
import { refuseFile, showSize } from '@/lib/files';
import { safeNext } from '@/lib/api';

describe('reading a typed day', () => {
  it.each([
    ['2/1/2027', '2027-02-01'],
    ['02/01/2027', '2027-02-01'],
    [' 2-1-27 ', '2027-02-01'],
    ['2.1.2027', '2027-02-01'],
    ['02012027', '2027-02-01'],
    ['020127', '2027-02-01'],
    ['2/29/2028', '2028-02-29'],
  ])('reads %s', (typed, day) => expect(readDay(typed)).toBe(day));

  it.each(['', 'soon', '2/30/2027', '2/29/2027', '13/1/2027', '0/5/2027', '2/1/207', '2027-02-01'])('refuses "%s"', (typed) =>
    expect(readDay(typed)).toBeNull(),
  );

  it('shows a day without moving it to another one', () => {
    expect(showDay('2027-02-01')).toBe('02/01/2027');
    expect(sayDay('2027-02-01')).toBe('Feb 1, 2027');
    expect(toDay(toDate('2027-12-31'))).toBe('2027-12-31');
  });
});

describe('checking a file before it is sent', () => {
  const rule = { endings: ['pdf', 'png', 'jpg'], maxMB: 1 };
  it('lets a good file through', () => expect(refuseFile({ name: 'Invoice 12.PDF', size: 5000 }, rule)).toBeNull());
  it('says which kinds are possible', () => {
    expect(refuseFile({ name: 'invoice.docx', size: 5000 }, rule)).toBe('Choose a PDF, PNG or JPG file.');
    expect(refuseFile({ name: 'pdf', size: 5000 }, rule)).toBe('Choose a PDF, PNG or JPG file.');
  });
  it('refuses empty and large files', () => {
    expect(refuseFile({ name: 'a.pdf', size: 0 }, rule)).toBe('This file is empty.');
    expect(refuseFile({ name: 'a.pdf', size: 1024 * 1024 }, rule)).toBeNull();
    expect(refuseFile({ name: 'a.pdf', size: 1024 * 1024 + 1 }, rule)).toBe('This file is larger than 1 MB.');
  });
  it('shows sizes people know', () => {
    expect(showSize(10)).toBe('1 KB');
    expect(showSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

it('starts everybody where their work waits, and nobody where they may not look', () => {
  expect([startOf(['clerk']), startOf(['approver']), startOf(['approver', 'purchasing']), startOf(['auditor']), startOf(['admin']), startOf([])]).toEqual(['/exceptions', '/approvals', '/exceptions', '/invoices', '/companies', '/account']);
});

it('goes only to pages of ours after signing in', () => {
  const at = (next: string) => new URL(safeNext(next), 'https://ap.northfield.test').origin;
  for (const next of ['/\t/evil.test', '/\n/evil.test', '//evil.test', '/\\evil.test', 'https://evil.test', '/\u0009\\evil.test', '/ /evil.test']) expect(at(next), JSON.stringify(next)).toBe('https://ap.northfield.test');
  expect(safeNext('/invoices?search=rack%20%26%20co&page=2')).toBe('/invoices?search=rack%20%26%20co&page=2');
});

it('puts three places at the thumb that the person may open', () => {
  expect(tabsFor(['lead'])).toEqual(['/exceptions', '/approvals', '/invoices']);
  expect(tabsFor(['approver'])[0]).toBe('/approvals');
  expect(tabsFor(['admin'])).toEqual(['/companies', '/people', '/connections']);
});
