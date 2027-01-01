import { describe, expect, it } from 'vitest';
import { readData, sayAction, sayValue } from './words';

const name = (kind: string, id: string) => `${kind} ${id}`;

describe('what happened, in words', () => {
  it.each([
    ['person.signed_in', 'Signed in'],
    ['person.switched_off', 'Person switched off'],
    ['company.added', 'Company added'],
    ['settings.changed', 'Settings changed'],
    ['sign_in_provider.refused', 'Sign-in with a company account refused'],
    // From modules that do not exist yet.
    ['purchase_order.line_added', 'Purchase order line added'],
    ['approvalRule.changed', 'Approval rule changed'],
  ])('reads %s', (action, words) => expect(sayAction(action)).toBe(words));

  it('says it when a change only switched something off or on', () => {
    expect(sayAction('branch.changed', { active: [true, false] })).toBe('Branch switched off');
    expect(sayAction('branch.changed', { active: [false, true] })).toBe('Branch switched on');
    expect(sayAction('branch.changed', { active: [true, false], name: ['A', 'B'] })).toBe('Branch changed');
  });
});

describe('what an entry keeps', () => {
  it('reads old and new values', () => {
    expect(readData('company', { taxRate: ['6.0000', '6.5'], name: ['A', 'B'] })).toEqual({
      changed: true,
      changes: [
        { field: 'taxRate', label: 'Sales tax rate', kind: 'percent', before: '6.0000', after: '6.5' },
        { field: 'name', label: 'Name', kind: undefined, before: 'A', after: 'B' },
      ],
    });
  });
  it('does not take a list of two roles for an old and a new value', () => {
    const { changed, changes } = readData('person', { email: 'a@b.test', grants: ['clerk all', 'lead 1'], conflictReason: null });
    expect(changed).toBe(false);
    expect(changes.map((c) => [c.label, c.after])).toEqual([['Email address', 'a@b.test'], ['Roles', ['clerk all', 'lead 1']]]);
  });
  it('makes words for fields that nobody described', () => expect(readData('invoice', { dueDate: ['2027-01-02', null] }).changes[0].label).toBe('Due date'));
  it('uses the words of the kind of record first', () => {
    expect(readData('person', { managerId: ['1', '2'] }).changes[0].label).toBe('Reports to');
    expect(readData('department', { managerId: ['1', '2'] }).changes[0].label).toBe('Manager');
  });
});

describe('values in words', () => {
  it.each([
    [null, undefined, 'Empty'],
    [true, undefined, 'Yes'],
    [false, 'inUse', 'Switched off'],
    ['5000.00', 'money', '$5,000.00'],
    ['8.2500', 'percent', '8.25%'],
    ['2027-02-01', undefined, 'Feb 1, 2027'],
    ['command line', undefined, 'command line'],
    ['America/New_York', 'zone', 'New York, Eastern Time'],
    ['7', 'person', 'person 7'],
    [['clerk all', 'lead 7'], 'roles', 'AP clerk, all companies\nAP lead, company 7'],
    [['a', 2], undefined, 'a, 2'],
    [[], undefined, 'Empty'],
    [{ unitPrice: '4.50', open: true }, undefined, 'Unit price: 4.50, Open: Yes'],
  ] as const)('%j as %s', (value, kind, words) => expect(sayValue(value, kind, name)).toBe(words));
});
