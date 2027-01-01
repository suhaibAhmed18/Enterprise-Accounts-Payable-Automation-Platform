import type { Role } from '@apex/shared';

/** Everybody starts where their own work waits. */
export function startOf(roles: Role[]): string {
  const has = (...some: Role[]) => some.some((r) => roles.includes(r));
  if (has('clerk', 'lead', 'purchasing', 'controller')) return '/exceptions';
  if (has('approver')) return '/approvals';
  if (has('auditor')) return '/invoices';
  return has('admin') ? '/companies' : '/account';
}

/** The three places that stand at the bottom of a phone. The rest is one tap further. */
export function tabsFor(roles: Role[]): string[] {
  const start = startOf(roles);
  if (start === '/exceptions') return ['/exceptions', '/approvals', '/invoices'];
  if (start === '/approvals') return ['/approvals', '/invoices', '/suppliers'];
  return start === '/invoices' ? ['/invoices', '/reports', '/audit'] : ['/companies', '/people', '/connections'];
}
