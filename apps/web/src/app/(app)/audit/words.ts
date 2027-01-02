import { type Role, ROLES, showMoney } from '@apex/shared';
import { sayDay } from '@/lib/dates';
import { sayZone } from '../settings/zones';

// The words of the audit trail. A new module adds its kind of record to RECORDS. Its actions and fields need a line only when
// the words made from their names are not good enough: "order.line_added" already reads "Order line added".

/** The kinds of records, for the filter. */
export const RECORDS: Record<string, string> = {
  company: 'Companies',
  branch: 'Branches',
  department: 'Departments',
  person: 'People',
  settings: 'Settings',
  invoice: 'Invoices',
  supplier: 'Suppliers',
  order: 'Orders',
  rules: 'Approval rules',
  group: 'Groups of approvers',
  connection: 'Connections',
  mailbox: 'Mailboxes',
  key: 'Keys for other systems',
  report: 'Reports',
  sign_in_provider: 'Company accounts',
};

const ACTIONS: Record<string, string> = {
  'company.erp_linked': 'Connection to the ERP changed',
  'company.data_received': 'Data received from another system',
  'key.added': 'Key for another system made',
  'key.revoked': 'Key withdrawn',
  'report.exported': 'Table downloaded',
  'settings.key_changed': 'Secrets moved to a new key',
  'invoice.accepted': 'Accepted a difference',
  'invoice.approval_restarted': 'Started the approval again, because the invoice changed',
  'invoice.approval_started': 'Started the approval',
  'invoice.approved': 'Approved by everybody who was asked',
  'invoice.arrived': 'Invoice arrived',
  'invoice.asked_supplier': 'Wrote to the supplier',
  'invoice.changed': 'Corrected the invoice',
  'invoice.commented': 'Wrote a comment',
  'invoice.confirmed': 'Compared the invoice with the page',
  'invoice.deleted': 'Invoice deleted after the time for keeping it',
  'invoice.given': 'Passed a problem on',
  'invoice.passed': 'Passed the decision on',
  'invoice.post_failed': 'The ERP refused the invoice',
  'invoice.posted': 'Posted in the ERP',
  'invoice.problem': 'Found a problem',
  'invoice.read': 'Read the page',
  'invoice.rejected': 'Rejected the invoice',
  'invoice.reminded': 'Sent a reminder',
  'invoice.reopened': 'Opened the invoice again',
  'invoice.sent_again': 'Sent it to the ERP again',
  'invoice.step_approved': 'Approved the invoice',
  'rules.dropped': 'Draft of the rules deleted',
  'rules.published': 'Rules published',
  'rules.saved': 'Draft of the rules saved',
  'order.deleted': 'Order deleted after the time for keeping it',
  'supplier.deleted': 'Supplier deleted after the time for keeping it',
  'supplier.bank_called': 'Supplier called about an account',
  'supplier.bank_confirmed': 'New account confirmed',
  'supplier.bank_entered': 'New account entered',
  'supplier.bank_refused': 'New account refused',
  'person.added': 'Person invited',
  'person.asked_for_new_password': 'Asked for a new password',
  'person.away': 'Absence entered',
  'person.back': 'Absence ended',
  'person.confirmed': 'Confirmed who they are',
  'person.connected': 'Company account connected',
  'person.details_removed': 'Details of somebody who left removed',
  'person.disconnected': 'Company account disconnected',
  'person.codes_off': 'Codes turned off',
  'person.codes_on': 'Codes turned on',
  'person.invited_again': 'Invitation sent again',
  'person.joined': 'Invitation accepted',
  'person.new_password': 'Password changed',
  'person.signed_in': 'Signed in',
  'person.used_recovery_code': 'Recovery code used',
  'sign_in_provider.added': 'Company account added',
  'sign_in_provider.changed': 'Company account changed',
  'sign_in_provider.refused': 'Sign-in with a company account refused',
  'sign_in_provider.removed': 'Company account removed',
  'sign_in_provider.switched_off': 'Company account switched off',
  'sign_in_provider.switched_on': 'Company account switched on',
  'sign_in_provider.tested': 'Company account tested',
};

/** Decides how a value is shown. `company`, `branch` and `person` are ids, and the page looks up the name. */
export type Kind = 'money' | 'percent' | 'zone' | 'inUse' | 'roles' | 'company' | 'branch' | 'person';
/** By the name of the field, or as "person.from" when it means something else there. */
const FIELDS: Record<string, string | [label: string, kind: Kind]> = {
  active: ['State', 'inUse'],
  addCompanyId: ['New people get it in', 'company'],
  addPeople: 'New people are added by themselves',
  addRole: 'Role of new people',
  approvalLimit: ['May approve up to', 'money'],
  branchId: ['Branch', 'branch'],
  clientId: 'Client ID',
  codesRequired: 'Codes required for everybody',
  companyId: ['Company', 'company'],
  conflictReason: 'Why these roles together',
  grants: ['Roles', 'roles'],
  keepYears: 'Years until finished invoices are deleted',
  domains: 'Email domains',
  email: 'Email address',
  emailFrom: 'Attribute with the email address',
  entityId: 'Entity ID',
  managerId: ['Manager', 'person'],
  orderNeededAbove: ['Order number needed above', 'money'],
  passwordSignIn: 'Sign-in with a password',
  loginUrl: 'Sign-in address of Microsoft',
  priceTolerance: ['Allowed price difference', 'percent'],
  standInId: ['Stands in', 'person'],
  signInUrl: 'Sign-in address',
  taxRate: ['Sales tax rate', 'percent'],
  tenantId: 'Directory (tenant) ID',
  timeZone: ['Time zone', 'zone'],
  zip: 'ZIP code',
  'person.address': 'Email address there',
  'person.provider': 'Company account',
  'person.subject': 'Lasting id there',
  'person.left': 'Recovery codes left',
  'person.managerId': ['Reports to', 'person'],
  'person.withCode': 'With a code',
  'sign_in_provider.address': 'Email address',
  'sign_in_provider.subject': 'Lasting id there',
  'sign_in_provider.why': 'Reason',
};

/** "approvalLimit" and "line_added" become "approval limit" and "line added". */
const plain = (name: string) => name.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[._-]+/g, ' ').trim().toLowerCase();
const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** One record of this kind: "Purchase order". */
export const sayRecord = (entity: string) => sentence(plain(entity));

export interface Change {
  field: string;
  label: string;
  kind?: Kind;
  before?: unknown;
  after: unknown;
}
/** A change keeps the old and the new value of every field as a pair. Everything else keeps plain values. */
export function readData(entity: string, data: Record<string, unknown>): { changed: boolean; changes: Change[] } {
  const all = Object.entries(data);
  const changed = all.length > 0 && all.every(([, v]) => Array.isArray(v) && v.length === 2);
  return {
    changed,
    changes: all
      // What was left empty when something was added tells nobody anything.
      .filter(([, v]) => changed || (v !== null && v !== '' && !(Array.isArray(v) && !v.length)))
      .map(([field, v]) => {
        const words = FIELDS[`${entity}.${field}`] ?? FIELDS[field] ?? sentence(plain(field));
        const [label, kind] = typeof words === 'string' ? [words, undefined] : words;
        return changed ? { field, label, kind, before: (v as unknown[])[0], after: (v as unknown[])[1] } : { field, label, kind, after: v };
      }),
  };
}

export function sayAction(action: string, data: Record<string, unknown> = {}): string {
  const entity = action.split('.')[0]!;
  // Switching something off is stored as a change of one field, but it is what somebody looks for.
  const active = Object.keys(data).length === 1 && Array.isArray(data.active) ? data.active[1] : undefined;
  if (action.endsWith('.changed') && typeof active === 'boolean') return `${sentence(plain(entity))} switched ${active ? 'on' : 'off'}`;
  return ACTIONS[action] ?? sentence(plain(action));
}

/** A value in words. Ids that need a look at the server get `name`. */
export function sayValue(value: unknown, kind?: Kind, name: (kind: 'company' | 'branch' | 'person', id: string) => string = (_, id) => id): string {
  if (value === null || value === undefined || value === '') return 'Empty';
  if (kind === 'inUse') return value ? 'In use' : 'Switched off';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (kind === 'money' && !Number.isNaN(Number(value))) return showMoney(String(value));
  if (kind === 'percent') return `${Number(value)}%`;
  if (kind === 'zone') return sayZone(String(value));
  if (kind === 'company' || kind === 'branch' || kind === 'person') return name(kind, String(value));
  if (Array.isArray(value)) return value.length ? value.map((v) => (kind === 'roles' ? sayRole(String(v), name) : sayValue(v))).join(kind === 'roles' ? '\n' : ', ') : 'Empty';
  if (typeof value === 'object') return Object.entries(value).map(([k, v]) => `${sentence(plain(k))}: ${sayValue(v)}`).join(', ');
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return sayDay(text);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return sayTime(text);
  return text;
}

/** A role is stored as "clerk" and the id of the company, or "clerk all". */
function sayRole(text: string, name: (kind: 'company', id: string) => string): string {
  const [role, where] = text.split(' ');
  return `${ROLES[role as Role]?.name ?? sentence(plain(role!))}, ${where === 'all' ? 'all companies' : where ? name('company', where) : 'unknown company'}`;
}

export const sayTime = (at: string, exact = false) => new Date(at).toLocaleString('en-US', exact ? { dateStyle: 'long', timeStyle: 'long' } : { dateStyle: 'medium', timeStyle: 'short' });
