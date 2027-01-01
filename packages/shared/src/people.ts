// Who may do what. A role counts in one company, or in all of them.

export const ROLES = {
  clerk: { name: 'AP clerk', help: 'Adds and corrects invoices and keeps supplier records.' },
  lead: { name: 'AP lead', help: 'Does what a clerk does, settles differences, confirms bank details and sends invoices to the ERP.' },
  purchasing: { name: 'Purchasing', help: 'Adds orders, and answers questions about orders and prices.' },
  approver: { name: 'Approver', help: 'Sees the invoices of the company and decides the ones that the rules send to them.' },
  controller: { name: 'Finance controller', help: 'Sees everything in the company, settles differences and writes the approval rules.' },
  admin: { name: 'Administrator', help: 'Sets up companies, people and connections. Cannot approve or change an invoice by being an administrator.' },
  auditor: { name: 'Auditor', help: 'Sees everything, including the audit trail. Changes nothing.' },
} as const;
export type Role = keyof typeof ROLES;
export const ROLE_KEYS = Object.keys(ROLES) as [Role, ...Role[]];

export const PERMISSIONS = [
  'invoices.view',
  'invoices.edit',
  'invoices.settle',
  'invoices.answer',
  'invoices.post',
  'suppliers.view',
  'suppliers.edit',
  'suppliers.confirm',
  'orders.view',
  'orders.edit',
  'rules.view',
  'rules.edit',
  'reports.view',
  'audit.view',
  'people.view',
  'people.edit',
  'org.view',
  'org.edit',
  'erp.view',
  'erp.edit',
  'settings.edit',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const look: Permission[] = ['invoices.view', 'suppliers.view', 'orders.view', 'org.view', 'people.view'];
const clerk: Permission[] = [...look, 'invoices.edit', 'suppliers.edit'];
export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  clerk,
  lead: [...clerk, 'invoices.settle', 'invoices.answer', 'invoices.post', 'suppliers.confirm', 'reports.view', 'rules.view', 'erp.view'],
  purchasing: [...look, 'invoices.answer', 'orders.edit'],
  approver: look,
  controller: [
    ...look,
    'invoices.settle',
    'invoices.answer',
    'invoices.post',
    'suppliers.confirm',
    'rules.view',
    'rules.edit',
    'reports.view',
    'audit.view',
    'erp.view',
  ],
  admin: ['org.view', 'org.edit', 'people.view', 'people.edit', 'erp.view', 'erp.edit', 'settings.edit', 'rules.view', 'audit.view'],
  auditor: [...look, 'rules.view', 'reports.view', 'audit.view', 'erp.view'],
};

/** Two roles that one person should not hold in the same company, and why. */
export const DUTY_CONFLICTS: readonly { a: Role; b: Role; risk: string }[] = [
  { a: 'auditor', b: 'admin', risk: 'They would be checking their own changes.' },
  { a: 'auditor', b: 'controller', risk: 'They would be checking their own decisions.' },
  { a: 'auditor', b: 'lead', risk: 'They would be checking their own work.' },
  { a: 'admin', b: 'controller', risk: 'They could add a person and approve through them.' },
  { a: 'admin', b: 'lead', risk: 'They could add a person and release invoices through them.' },
];

export interface Grant {
  role: Role;
  /** Null means all companies, also those that are added later. */
  companyId: string | null;
}

export const mayIn = (grants: readonly Grant[], permission: Permission, companyId: string | null): boolean =>
  grants.some((g) => (g.companyId === null || g.companyId === companyId) && ROLE_PERMISSIONS[g.role].includes(permission));
/** Whether they may do it in at least one company. */
export const maySomewhere = (grants: readonly Grant[], permission: Permission): boolean =>
  grants.some((g) => ROLE_PERMISSIONS[g.role].includes(permission));
/** The companies where they may do it, or 'all'. */
export const companiesFor = (grants: readonly Grant[], permission: Permission): 'all' | string[] => {
  const fitting = grants.filter((g) => ROLE_PERMISSIONS[g.role].includes(permission));
  if (fitting.some((g) => g.companyId === null)) return 'all';
  return [...new Set(fitting.map((g) => g.companyId as string))];
};
export const conflictsIn = (grants: readonly Grant[]): { a: Role; b: Role; risk: string }[] =>
  DUTY_CONFLICTS.filter(({ a, b }) =>
    grants.some((x) => x.role === a && grants.some((y) => y.role === b && (x.companyId === null || y.companyId === null || x.companyId === y.companyId))),
  );
