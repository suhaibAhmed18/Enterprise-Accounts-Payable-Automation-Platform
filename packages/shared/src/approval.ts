// Who has to approve an invoice. Rules are data: written by people, kept in versions, and the first one that fits counts.
import { z } from 'zod';
import { amount, id, text } from './fields.js';
import { dec } from './money.js';
import type { Role } from './people.js';

const LISTS = ['company', 'branch', 'department', 'costCenter', 'account', 'supplier'] as const;
export type ListField = (typeof LISTS)[number];
const Condition = z.discriminatedUnion('field', [
  z.object({ field: z.literal('amount'), is: z.enum(['above', 'upTo']), value: amount }),
  z.object({ field: z.enum(LISTS), is: z.enum(['oneOf', 'noneOf']), values: z.array(id).min(1, 'Choose at least one.').max(200) }),
  z.object({ field: z.literal('order'), is: z.enum(['there', 'missing']) }),
  z.object({ field: z.literal('accepted'), is: z.enum(['yes', 'no']) }),
]);
const APPROVER_ROLES = ['approver', 'controller', 'lead'] as const satisfies Role[];
const Approver = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('person'), id }),
  z.object({ kind: z.literal('group'), id }),
  z.object({ kind: z.literal('role'), role: z.enum(APPROVER_ROLES) }),
  /** The manager of the department that the invoice belongs to. */
  z.object({ kind: z.literal('departmentManager') }),
]);
const Step = z.object({
  name: text('a name for this step', 80),
  approvers: z.array(Approver).min(1, 'Choose who approves here.').max(30),
  /** `all`: everybody at the same time. `one`: whoever is first. */
  need: z.enum(['all', 'one']),
});
const Rule = z.object({
  id: z.string().min(1).max(40),
  name: text('a name for this rule', 100),
  when: z.array(Condition).max(12),
  /** One after the other. */
  steps: z.array(Step).min(1, 'Add at least one step.').max(10),
});
export const Rules = z.array(Rule).min(1, 'Add at least one rule.').max(100);
export type Condition = z.output<typeof Condition>;
export type Approver = z.output<typeof Approver>;
export type Step = z.output<typeof Step>;
export type Rule = z.output<typeof Rule>;

export interface ApprovalFacts {
  /** In the currency of the company. Null for an invoice in another one: nobody can compare that with a limit, so it counts as above every limit. */
  amount: string | null;
  company: string;
  branch: string | null;
  department: string | null;
  supplier: string;
  costCenters: string[];
  accounts: string[];
  hasOrder: boolean;
  /** Somebody accepted a difference on the way here. */
  accepted: boolean;
}

export function fits(c: Condition, f: ApprovalFacts): boolean {
  switch (c.field) {
    // Credits count with their size: minus 10,000 is not a small amount.
    case 'amount': return (f.amount === null || dec(f.amount).abs().gt(c.value)) === (c.is === 'above');
    case 'order': return f.hasOrder === (c.is === 'there');
    case 'accepted': return f.accepted === (c.is === 'yes');
    default: {
      const have = { company: [f.company], branch: [f.branch], department: [f.department], supplier: [f.supplier], costCenter: f.costCenters, account: f.accounts }[c.field];
      const hit = have.some((h) => h !== null && c.values.includes(h));
      return c.is === 'oneOf' ? hit : !hit;
    }
  }
}
export const pickRule = (rules: readonly Rule[], facts: ApprovalFacts): Rule | null => rules.find((r) => r.when.every((c) => fits(c, facts))) ?? null;

export interface RuleTrouble {
  ruleId: string;
  message: string;
  /** Rules with an error cannot go live. */
  serious: boolean;
}
/** Everything that is certain to go wrong, found before the rules are used. */
export function troubleIn(rules: readonly Rule[]): RuleTrouble[] {
  const out: RuleTrouble[] = [];
  const last = rules.at(-1);
  if (last && last.when.length) out.push({ ruleId: last.id, serious: true, message: 'The last rule has to fit every invoice, so that none is left without an approver. Remove its conditions, or add a rule for everything else below it.' });
  const seen = new Set<string>();
  rules.forEach((rule, i) => {
    if (seen.has(rule.id)) out.push({ ruleId: rule.id, serious: true, message: 'This rule is listed twice.' });
    seen.add(rule.id);
    if (rules.findIndex((r) => r.name.toLowerCase() === rule.name.toLowerCase()) < i) out.push({ ruleId: rule.id, serious: true, message: 'Another rule has the same name. Decisions are remembered by the name of their rule.' });
    const range = (r: Rule) => ({ above: r.when.filter((c) => c.field === 'amount' && c.is === 'above').reduce((m, c) => (dec((c as { value: string }).value).gt(m) ? dec((c as { value: string }).value) : m), dec(-1)), upTo: r.when.filter((c) => c.field === 'amount' && c.is === 'upTo').reduce<ReturnType<typeof dec> | null>((m, c) => { const v = dec((c as { value: string }).value); return m === null || v.lt(m) ? v : m; }, null) });
    const { above, upTo } = range(rule);
    if (upTo !== null && above.gte(upTo)) out.push({ ruleId: rule.id, serious: true, message: 'No amount fits both limits of this rule.' });
    const others = (r: Rule) => JSON.stringify(r.when.filter((c) => c.field !== 'amount').map((c) => JSON.stringify(c)).sort());
    // A rule above with fewer or equal demands takes every invoice, so this one is never reached.
    const hidden = rules.slice(0, i).find((r) => {
      const a = range(r);
      const wider = a.above.lte(above) && (a.upTo === null || (upTo !== null && a.upTo.gte(upTo)));
      return wider && (r.when.every((c) => c.field === 'amount') || others(r) === others(rule));
    });
    if (hidden) out.push({ ruleId: rule.id, serious: false, message: `This rule is never used, because "${hidden.name}" above it fits the same invoices.` });
  });
  return out;
}

export interface Candidate {
  id: string;
  name: string;
  active: boolean;
  /** May see invoices of this company. */
  belongs: boolean;
  limit: string | null;
  away: { until: string; standIn: string | null } | null;
  /** Entered or changed this invoice. */
  hands: boolean;
}
export interface Assigned {
  tasks: { userId: string; insteadOf: string | null }[];
  /** Why people who were meant cannot decide. */
  out: { userId: string; why: 'left' | 'not_here' | 'limit' | 'hands' | 'away' }[];
}
/** Turns the people who were meant into the people who can decide now. */
export function assign(meant: readonly string[], people: ReadonlyMap<string, Candidate>, amount: ApprovalFacts['amount'], need: 'all' | 'one'): Assigned {
  const tasks = new Map<string, string | null>();
  const out: Assigned['out'] = [];
  const reason = (p: Candidate | undefined): Assigned['out'][number]['why'] | null => {
    if (!p || !p.active) return 'left';
    if (!p.belongs) return 'not_here';
    if (p.hands) return 'hands';
    if (p.limit !== null && (amount === null || dec(amount).abs().gt(p.limit))) return 'limit';
    return null;
  };
  for (const userId of new Set(meant)) {
    const p = people.get(userId);
    const why = reason(p);
    if (why) { out.push({ userId, why }); continue; }
    if (!p!.away) { tasks.set(userId, null); continue; }
    const other = p!.away.standIn ? people.get(p!.away.standIn) : undefined;
    // A stand-in gets no further than the person they stand in for, and never through somebody who is away too.
    if (other && reason(other) === null && !other.away) { if (!tasks.has(other.id)) tasks.set(other.id, userId); } else out.push({ userId, why: 'away' });
  }
  // When everybody has to agree, somebody who is only away is still needed. The others can be left out.
  if (need === 'all' && out.some((o) => o.why === 'away' || o.why === 'limit')) return { tasks: [], out };
  return { tasks: [...tasks].map(([userId, insteadOf]) => ({ userId, insteadOf })), out };
}
