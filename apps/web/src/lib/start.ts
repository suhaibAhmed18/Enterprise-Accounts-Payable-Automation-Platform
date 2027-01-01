import type { Role } from '@apex/shared';

/** Everybody starts where their own work waits. */
export function startOf(roles: Role[]): string {
  const has = (...some: Role[]) => some.some((r) => roles.includes(r));
  if (has('clerk', 'lead', 'purchasing', 'controller')) return '/exceptions';
  if (has('approver')) return '/approvals';
  if (has('auditor')) return '/invoices';
  return has('admin') ? '/companies' : '/account';
}
