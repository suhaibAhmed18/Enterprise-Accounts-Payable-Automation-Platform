import { describe, expect, it } from 'vitest';
import { companiesFor, conflictsIn, type Grant, mayIn, maySomewhere, PERMISSIONS, ROLE_PERMISSIONS } from '../src/index.js';

const grants: Grant[] = [
  { role: 'clerk', companyId: 'a' },
  { role: 'auditor', companyId: 'b' },
];

describe('roles', () => {
  it('count only in their own company', () => {
    expect(mayIn(grants, 'invoices.edit', 'a')).toBe(true);
    expect(mayIn(grants, 'invoices.edit', 'b')).toBe(false);
    expect(mayIn(grants, 'audit.view', 'a')).toBe(false);
    expect(mayIn(grants, 'audit.view', null)).toBe(false);
    expect(maySomewhere(grants, 'audit.view')).toBe(true);
    expect(companiesFor(grants, 'invoices.view')).toEqual(['a', 'b']);
  });
  it('for all companies include later ones', () => {
    const all: Grant[] = [{ role: 'controller', companyId: null }];
    expect(mayIn(all, 'rules.edit', 'new')).toBe(true);
    expect(companiesFor(all, 'invoices.view')).toBe('all');
  });
  it('keep administrators away from invoices', () => {
    for (const p of ['invoices.view', 'invoices.edit', 'invoices.settle', 'invoices.post', 'suppliers.confirm'] as const) expect(ROLE_PERMISSIONS.admin).not.toContain(p);
  });
  it('keep auditors from changing anything', () => {
    expect(ROLE_PERMISSIONS.auditor.filter((p) => !p.endsWith('.view'))).toEqual([]);
  });
  it('use every permission somewhere', () => {
    const used = new Set(Object.values(ROLE_PERMISSIONS).flat());
    expect(PERMISSIONS.filter((p) => !used.has(p))).toEqual([]);
  });
  it('notice two that do not go together, also across "all companies"', () => {
    expect(conflictsIn([{ role: 'auditor', companyId: null }, { role: 'lead', companyId: 'a' }])).toHaveLength(1);
    expect(conflictsIn([{ role: 'auditor', companyId: 'b' }, { role: 'lead', companyId: 'a' }])).toHaveLength(0);
  });
});
