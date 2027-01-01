import { type Approver, type Condition, type ListField, type Rule, ROLES, showMoney, type Step } from '@apex/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Option } from '@/ui';

interface Named { id: string; name: string; companyName?: string; code?: string; number?: string }
export interface Choices { companies: Named[]; branches: Named[]; departments: Named[]; costCenters: Named[]; accounts: Named[]; suppliers: Named[]; people: { id: string; name: string; title: string | null; active: boolean }[]; groups: Group[] }
export interface Group { id: string; name: string; members: { id: string; name: string; active: boolean }[] }
export interface Trouble { ruleId: string; message: string; serious: boolean }
export interface Version { id: string; version: number; rules: Rule[]; note: string | null; createdAt: string; createdById: string | null; createdBy: string | null; publishedAt: string | null; publishedBy: string | null }
export interface Overview { live: Version | null; draft: (Version & { trouble: Trouble[] }) | null; old: Omit<Version, 'rules'>[]; groups: Group[] }

export const useRuleChoices = () => useQuery({ queryKey: ['rules', 'choices'], queryFn: () => api.get<Choices>('rules/choices') });

const LIST: Record<ListField, { from: keyof Choices; name: string; none: string }> = {
  company: { from: 'companies', name: 'Company', none: 'No company with this name.' },
  branch: { from: 'branches', name: 'Branch', none: 'No branch with this name.' },
  department: { from: 'departments', name: 'Department', none: 'No department with this name.' },
  costCenter: { from: 'costCenters', name: 'Cost center', none: 'No cost center with this name.' },
  account: { from: 'accounts', name: 'Account', none: 'No account with this number or name.' },
  supplier: { from: 'suppliers', name: 'Supplier', none: 'No supplier with this name.' },
};
export const listOf = (field: ListField) => LIST[field];
export const optionsOf = (c: Choices, field: ListField): Option[] => (c[LIST[field].from] as Named[]).map((x) => ({ value: x.id, label: [x.number ?? x.code, x.name].filter(Boolean).join(' '), note: x.companyName }));

/** What a condition can be about, as the first words of the sentence. */
export const FIELDS: { value: Condition['field']; label: string }[] = [
  { value: 'amount', label: 'Amount' }, { value: 'company', label: 'Company' }, { value: 'branch', label: 'Branch' }, { value: 'department', label: 'Department' }, { value: 'costCenter', label: 'Cost center' }, { value: 'account', label: 'Account' }, { value: 'supplier', label: 'Supplier' }, { value: 'order', label: 'Purchase order' }, { value: 'accepted', label: 'Accepted difference' },
];
const or = (names: string[]) => (names.length < 2 ? (names[0] ?? 'nothing') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`);

export function sayCondition(c: Condition, choices: Choices): string {
  if (c.field === 'amount') return c.is === 'above' ? `the amount is above ${showMoney(c.value)}` : `the amount is ${showMoney(c.value)} or less`;
  if (c.field === 'order') return c.is === 'there' ? 'it belongs to a purchase order' : 'it has no purchase order';
  if (c.field === 'accepted') return c.is === 'yes' ? 'somebody accepted a difference' : 'nobody had to accept a difference';
  const all = optionsOf(choices, c.field);
  const names = c.values.map((id) => all.find((o) => o.value === id)?.label ?? 'something that is switched off');
  return `the ${LIST[c.field].name.toLowerCase()} is ${c.is === 'noneOf' ? 'not ' : ''}${or(names)}`;
}
export const sayWhen = (r: Pick<Rule, 'when'>, choices: Choices): string => (r.when.length ? `When ${r.when.map((c) => sayCondition(c, choices)).join(', and ')}` : 'Every invoice that no rule above fits');

const ROLE_WORDS = { approver: 'any approver of the company', controller: 'any finance controller', lead: 'the AP lead' } as const;
export function sayApprover(a: Approver, choices: Choices): string {
  if (a.kind === 'role') return ROLE_WORDS[a.role];
  if (a.kind === 'departmentManager') return 'the manager of the department';
  if (a.kind === 'person') return choices.people.find((p) => p.id === a.id)?.name ?? 'Somebody who left';
  return choices.groups.find((g) => g.id === a.id)?.name ?? 'A group that was deleted';
}
/** Somebody in a group, or several people in a step: does one decide for all of them? */
export const many = (s: Pick<Step, 'approvers'>, choices: Choices): boolean => s.approvers.length > 1 || s.approvers.some((a) => a.kind === 'role' || (a.kind === 'group' && (choices.groups.find((g) => g.id === a.id)?.members.length ?? 0) > 1));
export const sayStep = (s: Step, choices: Choices): string => {
  const names = s.approvers.map((a) => sayApprover(a, choices));
  const list = names.length < 2 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return many(s, choices) ? `${list}, ${s.need === 'all' ? 'all of them' : 'whoever is first'}` : list;
};

/** People, groups and roles in one list. The kind is part of the value. */
export const approverOptions = (c: Choices): Option[] => [
  ...c.groups.map((g) => ({ value: `group:${g.id}`, label: g.name, note: `Group: ${g.members.map((m) => m.name).join(', ') || 'empty'}` })),
  ...(Object.keys(ROLE_WORDS) as (keyof typeof ROLE_WORDS)[]).map((r) => ({ value: `role:${r}`, label: `Any ${ROLES[r].name === 'AP lead' ? 'AP lead' : ROLES[r].name.toLowerCase()}`, note: 'Of the company that got the invoice' })),
  { value: 'departmentManager:', label: 'Manager of the department', note: 'Of the department on the invoice' },
  ...c.people.filter((p) => p.active).map((p) => ({ value: `person:${p.id}`, label: p.name, note: p.title ?? undefined })),
];
export const keyOf = (a: Approver): string => (a.kind === 'role' ? `role:${a.role}` : a.kind === 'departmentManager' ? 'departmentManager:' : `${a.kind}:${a.id}`);
export const fromKey = (key: string): Approver => {
  const [kind, rest] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
  return kind === 'role' ? { kind, role: rest as 'approver' } : kind === 'departmentManager' ? { kind } : { kind: kind as 'person', id: rest };
};
