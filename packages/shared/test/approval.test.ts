import { describe, expect, it } from 'vitest';
import { type ApprovalFacts, assign, type Candidate, pickRule, type Rule, Rules, troubleIn } from '../src/index.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const rule = (id: string, when: Rule['when'], who = uuid(1)): Rule => ({ id, name: `Rule ${id}`, when, steps: [{ name: 'Approval', need: 'one', approvers: [{ kind: 'person', id: who }] }] });
const facts = (more: Partial<ApprovalFacts> = {}): ApprovalFacts => ({ amount: '900.00', company: uuid(10), branch: null, department: uuid(20), supplier: uuid(30), costCenters: [uuid(40)], accounts: [], hasOrder: true, accepted: false, ...more });
const above = (value: string) => ({ field: 'amount', is: 'above', value }) as const;
const upTo = (value: string) => ({ field: 'amount', is: 'upTo', value }) as const;

describe('choosing a rule', () => {
  const rules = [rule('big', [above('5000.00')]), rule('accepted', [{ field: 'accepted', is: 'yes' }]), rule('dept', [{ field: 'department', is: 'oneOf', values: [uuid(20)] }, { field: 'costCenter', is: 'noneOf', values: [uuid(41)] }]), rule('rest', [])];
  it('takes the first that fits', () => {
    expect(pickRule(rules, facts({ amount: '5000.00' }))!.id).toBe('dept');
    expect(pickRule(rules, facts({ amount: '5000.01' }))!.id).toBe('big');
    expect(pickRule(rules, facts({ amount: '-9000.00' }))!.id).toBe('big');
    expect(pickRule(rules, facts({ accepted: true }))!.id).toBe('accepted');
    // An amount in another currency counts as above every limit.
    expect(pickRule(rules, facts({ amount: null }))!.id).toBe('big');
    expect(pickRule([rule('small', [upTo('5000.00')]), rule('rest', [])], facts({ amount: null }))!.id).toBe('rest');
    expect(pickRule(rules, facts({ costCenters: [uuid(40), uuid(41)] }))!.id).toBe('rest');
    expect(pickRule(rules, facts({ department: null }))!.id).toBe('rest');
  });
});

describe('finding trouble before rules go live', () => {
  it('wants a last rule for everything', () => {
    expect(troubleIn([rule('a', [upTo('10')])])).toMatchObject([{ serious: true }]);
    expect(troubleIn([rule('a', [upTo('10')]), rule('b', [])])).toEqual([]);
  });
  it('sees rules that can never be used', () => {
    expect(troubleIn([rule('a', [upTo('1000')]), rule('b', [upTo('500')]), rule('c', [])])).toMatchObject([{ ruleId: 'b', serious: false }]);
    expect(troubleIn([rule('a', []), rule('b', [])])).toMatchObject([{ ruleId: 'b' }]);
    expect(troubleIn([rule('a', [above('100'), upTo('50')]), rule('b', [])])).toMatchObject([{ ruleId: 'a', serious: true }]);
    const dept: Rule['when'][number] = { field: 'department', is: 'oneOf', values: [uuid(20)] };
    expect(troubleIn([rule('a', [dept]), rule('b', [dept, above('10')]), rule('c', [])])).toMatchObject([{ ruleId: 'b' }]);
    expect(troubleIn([rule('a', [dept, above('10')]), rule('b', [dept]), rule('c', [])])).toEqual([]);
  });
  it('accepts only complete rules', () => {
    expect(Rules.safeParse([{ ...rule('a', []), steps: [] }]).success).toBe(false);
    expect(Rules.safeParse([rule('a', [above('1,000')])]).success).toBe(false);
    expect(Rules.safeParse([rule('a', [])]).success).toBe(true);
  });
});

describe('who can decide now', () => {
  const people = (...list: (Partial<Candidate> & { id: string })[]) => new Map(list.map((p) => [p.id, { name: p.id, active: true, belongs: true, limit: null, away: null, hands: false, ...p }]));
  it('leaves out people who left, touched the invoice, or have a lower limit', () => {
    const p = people({ id: 'a', active: false }, { id: 'b', hands: true }, { id: 'c', limit: '999.99' }, { id: 'd', belongs: false }, { id: 'e' });
    expect(assign(['a', 'b', 'c', 'd', 'e', 'x'], p, '1000.00', 'one')).toEqual({ tasks: [{ userId: 'e', insteadOf: null }], out: [{ userId: 'a', why: 'left' }, { userId: 'b', why: 'hands' }, { userId: 'c', why: 'limit' }, { userId: 'd', why: 'not_here' }, { userId: 'x', why: 'left' }] });
  });
  it('asks only people without a limit about another currency', () => {
    expect(assign(['a', 'b'], people({ id: 'a', limit: '5000' }, { id: 'b' }), null, 'one')).toEqual({ tasks: [{ userId: 'b', insteadOf: null }], out: [{ userId: 'a', why: 'limit' }] });
  });
  it('sends it to the stand-in, who needs the same rights', () => {
    const away = { until: '2027-01-18', standIn: 'b' };
    expect(assign(['a'], people({ id: 'a', away }, { id: 'b' }), '10', 'one').tasks).toEqual([{ userId: 'b', insteadOf: 'a' }]);
    for (const b of [{ hands: true }, { limit: '5' }, { away }, { active: false }]) expect(assign(['a'], people({ id: 'a', away }, { id: 'b', ...b }), '10', 'one').tasks, JSON.stringify(b)).toEqual([]);
  });
  it('asks nobody twice', () => {
    expect(assign(['a', 'b'], people({ id: 'a', away: { until: '2027-01-18', standIn: 'b' } }, { id: 'b' }), '10', 'one').tasks).toHaveLength(1);
    expect(assign(['b', 'b'], people({ id: 'b' }), '10', 'all').tasks).toHaveLength(1);
  });
  it('waits for everybody when everybody has to agree', () => {
    const p = people({ id: 'a', away: { until: '2027-01-18', standIn: null } }, { id: 'b' }, { id: 'c', hands: true });
    expect(assign(['a', 'b'], p, '10', 'all').tasks).toEqual([]);
    expect(assign(['a', 'b'], p, '10', 'one').tasks).toHaveLength(1);
    // Somebody who entered the invoice cannot agree, but that must not stop the others.
    expect(assign(['b', 'c'], p, '10', 'all').tasks).toEqual([{ userId: 'b', insteadOf: null }]);
  });
});
