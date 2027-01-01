import { describe, expect, it } from 'vitest';
import { check, type CheckInput, type CheckLine, explain, findByName, type Finding, nameKey, numberKey, pairLines, PROBLEM_KINDS, type ProblemKind } from '../src/index.js';

const line = (id: string, description: string, quantity: string, unitPrice: string, more: Partial<CheckLine> = {}): CheckLine => ({ id, description, itemNumber: null, quantity, unitPrice, amount: (Number(quantity) * Number(unitPrice)).toFixed(2), orderLineId: null, hasAccount: true, ...more });
const ordered = (id: string, description: string, quantity: string, unitPrice: string, more = {}) => ({ id, lineNo: 1, description, itemNumber: null, quantity, unitPrice, invoiced: '0', ...more });
/** The invoice of the preview: a good one, unless a test changes something. */
const good = (change: (i: CheckInput) => void = () => {}): CheckInput => {
  const input: CheckInput = {
    invoice: { number: 'CR-48213', date: '2027-01-02', orderNumber: '10482', currency: 'USD', subtotal: '16180.00', freight: null, tax: '932.40', taxRate: '6', total: '17112.40', supplierName: 'Cascade Rack & Shelving', unsure: [], bankLast4: '3318',
      lines: [line('a', 'Pallet rack beam, 96 in', '250', '46.50'), line('b', 'Wire deck, 42 x 46 in', '180', '21.75'), line('c', 'Freight', '1', '640')] },
    company: { name: 'Northfield', currency: 'USD', taxRate: '6', priceTolerance: '2', orderNeededAbove: '2500', needsAccounts: true },
    supplier: { id: 's', name: 'Cascade Rack & Shelving', blocked: null, ordersNotNeeded: false },
    similarSuppliers: [], newBank: null, twins: [],
    order: { id: 'o', number: '10482', supplierId: 's', supplierName: 'Cascade Rack & Shelving', currency: 'USD', state: 'open', lines: [ordered('o1', 'Pallet rack beam 96"', '250', '46.50'), ordered('o2', 'Wire deck 42x46', '180', '21.75')] },
  };
  change(input);
  return input;
};
const kinds = (f: Finding[]) => f.map((x) => x.kind);
const only = (change: (i: CheckInput) => void) => { const f = check(good(change)); expect(f, JSON.stringify(f)).toHaveLength(1); return f[0]!; };
const say = (f: Finding) => explain(f.kind, f.facts, { supplier: 'Cascade Rack & Shelving', currency: 'USD', owner: 'Dana' });

describe('a good invoice', () => {
  it('has no problems, also with freight that nobody ordered', () => expect(check(good())).toEqual([]));
  it('may be cheaper than the order, or a little dearer', () => {
    expect(check(good((i) => { i.order!.lines[0]!.unitPrice = '47'; }))).toEqual([]);
    expect(check(good((i) => { i.order!.lines[0]!.unitPrice = '45.60'; }))).toEqual([]);
  });
  it('may have tax on the goods only, or none', () => {
    expect(check(good((i) => { i.invoice.tax = '0'; i.invoice.total = '16180.00'; }))).toEqual([]);
  });
});

describe('prices and quantities', () => {
  it('finds a price above the order and says by how much', () => {
    const f = only((i) => { i.order!.lines[0]!.unitPrice = '42.00'; });
    expect(f).toMatchObject({ kind: 'price', field: 'line:a', facts: { more: '1125.00', percent: '10.7' } });
    expect(say(f).head).toBe('Cascade Rack & Shelving charged $1,125.00 more than the order.');
    expect(say(f).why).toContain('That is 10.7% over, and your limit is 2%');
    expect(say(f).next).toBe('Dana confirms the new price, or Cascade sends a corrected invoice.');
  });
  it('counts what other invoices already had', () => {
    const f = only((i) => { i.order!.lines[0]!.invoiced = '100'; });
    expect(f).toMatchObject({ kind: 'quantity', facts: { over: '100', before: '100' } });
  });
  it('adds up two lines for the same order line', () => {
    const f = check(good((i) => { i.invoice.lines = [line('a', 'Pallet rack beam', '200', '46.50', { orderLineId: 'o1' }), line('b', 'Pallet rack beam', '100', '46.50', { orderLineId: 'o1' })]; i.invoice.subtotal = '13950.00'; i.invoice.tax = '0'; i.invoice.total = '13950.00'; }));
    expect(f).toMatchObject([{ kind: 'quantity', field: 'line:b', facts: { over: '50' } }]);
  });
  it('finds a line that nobody ordered', () => {
    const f = only((i) => { i.invoice.lines[2] = line('c', 'Installation service', '1', '640'); });
    expect(f).toMatchObject({ kind: 'not_ordered', field: 'line:c' });
  });
  it('does not let a supplier get around the order with the word "delivery"', () => {
    // The line is still the one that was ordered, so its price counts.
    expect(only((i) => { i.invoice.lines = [line('a', 'Pallet rack beam, 96 in, incl. delivery', '250', '62.16')]; i.invoice.subtotal = '15540.00'; i.invoice.total = '16472.40'; })).toMatchObject({ kind: 'price', field: 'line:a' });
    expect(only((i) => { i.invoice.lines = [line('c', 'Delivery as agreed', '1', '15540')]; i.invoice.subtotal = '15540.00'; i.invoice.total = '16472.40'; })).toMatchObject({ kind: 'not_ordered', field: 'line:c', facts: { amount: '15540.00' } });
    expect(only((i) => { i.invoice.lines = [line('b', 'Wire deck, 42 x 46 in', '10', '21.75')]; i.invoice.subtotal = '217.50'; i.invoice.tax = '0'; i.invoice.freight = '217.51'; i.invoice.total = '435.01'; })).toMatchObject({ kind: 'not_ordered', field: 'freight', facts: { amount: '217.51' } });
  });
  it('counts the same line twice as two problems', () => {
    const f = check(good((i) => { i.invoice.lines = [i.invoice.lines[0]!, line('x', 'Installation', '1', '1000'), line('y', 'Installation', '1', '1000'), line('z', 'Installation', '1', '1000')]; i.invoice.subtotal = '14625.00'; i.invoice.tax = '0'; i.invoice.total = '14625.00'; }));
    expect(kinds(f)).toEqual(['not_ordered', 'not_ordered', 'not_ordered']);
    expect(new Set(f.map((x) => x.key)).size).toBe(3);
  });
  it('pairs by item number before words, and each order line once', () => {
    const pairs = pairLines([line('a', 'Blue widget', '1', '5', { itemNumber: 'W-2' }), line('b', 'Blue widget', '1', '5', { itemNumber: 'W-1' })], [ordered('x', 'Blue widget', '1', '5', { itemNumber: 'W1' }), ordered('y', 'Blue widget', '1', '5', { itemNumber: 'W2' })]);
    expect([pairs.get('a')!.id, pairs.get('b')!.id]).toEqual(['y', 'x']);
    expect(pairLines([line('a', 'Bolt', '1', '1'), line('b', 'Bolt', '1', '1')], [ordered('x', 'Bolt', '2', '1')]).size).toBe(1);
  });
  it('asks again when an accepted price rises further', () => {
    const key = (price: string) => check(good((i) => { i.order!.lines[0]!.unitPrice = '40'; i.invoice.lines[0] = line('a', 'Pallet rack beam, 96 in', '250', price); })).find((f) => f.kind === 'price')!.key;
    expect(key('46.50')).toBe(key('46.5'));
    expect(key('46.50')).not.toBe(key('47.50'));
  });
});

describe('a yes to a difference', () => {
  const key = (kind: ProblemKind, change: (i: CheckInput) => void) => check(good(change)).find((f) => f.kind === kind)!.key;
  const sized = (i: CheckInput, subtotal: string, tax = '0') => { i.invoice.lines = [line('a', 'Pallet rack beam, 96 in', '1', subtotal)]; i.invoice.subtotal = subtotal; i.invoice.tax = tax; i.invoice.total = (Number(subtotal) + Number(tax)).toFixed(2); };
  it('does not count for a larger invoice', () => {
    for (const change of [(i: CheckInput) => { i.order = null; i.invoice.orderNumber = null; }, (i: CheckInput) => { i.order!.currency = 'CAD'; }]) {
      const kind = check(good(change))[0]!.kind;
      expect(key(kind, (i) => { change(i); sized(i, '3000.00'); }), kind).not.toBe(key(kind, (i) => { change(i); sized(i, '98000.00'); }));
    }
    expect(key('tax', (i) => sized(i, '1000.00', '90.00'))).not.toBe(key('tax', (i) => sized(i, '100.00', '90.00')));
  });
  it('to the same amount is no yes to the same number', () => {
    const twin = (sameNumber: boolean) => (i: CheckInput) => { i.twins = [{ id: 't', number: '1', date: null, total: '1', state: 'posted', sameFile: false, sameNumber }]; };
    expect(key('duplicate', twin(false))).not.toBe(key('duplicate', twin(true)));
  });
});

describe('the math', () => {
  it('finds a wrong line, subtotal or total', () => {
    expect(only((i) => { i.invoice.lines[0]!.amount = '11652.00'; })).toMatchObject({ kind: 'sum', facts: { what: 'line', right: '11625.00' } });
    expect(only((i) => { i.invoice.subtotal = '16100.00'; i.invoice.total = '17032.40'; })).toMatchObject({ kind: 'sum', facts: { what: 'subtotal' } });
    expect(only((i) => { i.invoice.total = '17212.40'; })).toMatchObject({ kind: 'sum', facts: { what: 'total', right: '17112.40' } });
  });
  it('knows sales tax that is too high, by the printed rate or by the amount', () => {
    const f = only((i) => { i.invoice.tax = '1334.85'; i.invoice.taxRate = '8.25'; i.invoice.total = '17514.85'; });
    expect(f).toMatchObject({ kind: 'tax', facts: { rate: '8.25', rightRate: '6', right: '970.80' } });
    expect(only((i) => { i.invoice.tax = '1334.85'; i.invoice.taxRate = null; i.invoice.total = '17514.85'; })).toMatchObject({ facts: { rate: '8.25' } });
  });
});

describe('orders', () => {
  it('asks for one only above the limit, and not from suppliers who never have one', () => {
    const none = (i: CheckInput) => { i.order = null; i.invoice.orderNumber = null; };
    expect(only(none).kind).toBe('order_missing');
    expect(check(good((i) => { none(i); i.company.orderNeededAbove = '17112.40'; }))).toEqual([]);
    expect(check(good((i) => { none(i); i.supplier!.ordersNotNeeded = true; }))).toEqual([]);
    // Nobody knows whether 100 in another currency is more than the limit.
    const foreign = only((i) => { none(i); i.invoice.currency = 'KWD'; i.company.orderNeededAbove = '20000'; });
    expect(say(foreign).why).toContain('above $20,000.00, and on every one that is not in USD');
  });
  it('notices one that does not exist, belongs to somebody else, or was canceled', () => {
    expect(only((i) => { i.order = null; })).toMatchObject({ kind: 'order_unknown', facts: { number: '10482' } });
    expect(say(only((i) => { i.order!.supplierId = 'x'; i.order!.supplierName = 'Acme'; })).head).toContain('belongs to another supplier');
    expect(say(only((i) => { i.order!.state = 'canceled'; })).head).toContain('was canceled');
    expect(only((i) => { i.order!.currency = 'CAD'; }).kind).toBe('currency');
  });
});

describe('fraud', () => {
  it('holds a new account and never advises to call the number on the invoice', () => {
    const f = only((i) => { i.newBank = { last4: '9036', onFile: ['4471'] }; });
    expect(f).toMatchObject({ kind: 'bank', field: 'bank' });
    expect(say(f).why).toContain('Never use the number on this invoice');
  });
  it('prefers the clearest twin', () => {
    const twin = (id: string, more: object) => ({ id, number: 'CR-48213', date: '2027-01-02', total: '17112.40', state: 'posted', sameFile: false, sameNumber: false, ...more });
    expect(only((i) => { i.twins = [twin('1', {}), twin('2', { sameNumber: true })]; }).key).toBe('2');
  });
  it('stops blocked suppliers', () => expect(only((i) => { i.supplier!.blocked = 'Dispute'; }).kind).toBe('supplier_blocked'));
});

describe('what was read badly', () => {
  it('comes first, and hides alarms that would be based on it', () => {
    expect(kinds(check(good((i) => { i.invoice.unsure = ['total', 'number']; i.invoice.total = '1.00'; })))).toEqual(['unsure']);
    expect(kinds(check(good((i) => { i.invoice.number = null; i.invoice.unsure = ['number']; i.twins = [{ id: 'x', number: '', date: null, total: '1', state: 'posted', sameFile: true, sameNumber: false }]; })))).toEqual(['missing']);
  });
  it('suggests similar suppliers', () => {
    const f = only((i) => { i.supplier = null; i.similarSuppliers = [{ id: 'q', name: 'Cascade Racks LLC' }]; i.order = null; i.invoice.orderNumber = null; i.company.orderNeededAbove = null; });
    expect(say(f).why).toContain('Cascade Racks LLC');
  });
  it('asks for accounts only when an ERP needs them', () => {
    expect(only((i) => { i.invoice.lines[1]!.hasAccount = false; }).kind).toBe('coding');
    expect(check(good((i) => { i.invoice.lines[1]!.hasAccount = false; i.company.needsAccounts = false; }))).toEqual([]);
  });
});

describe('names and numbers', () => {
  it('see through spelling', () => {
    expect(nameKey('Cascade Rack & Shelving, Inc.')).toBe(nameKey('CASCADE RACK AND SHELVING'));
    for (const n of ['INV-0048213', 'inv 48213', '#48213', 'Invoice 0048213']) expect(numberKey(n), n).toBe('48213');
    expect(numberKey('CR-1')).not.toBe(numberKey('DB-1'));
    expect(numberKey('A-10')).not.toBe(numberKey('A-1'));
    const all = [{ name: 'Redline Tools LLC' }, { name: 'Summit Office' }];
    expect(findByName('Redline Tool Rental', all, 0.5)).toEqual({ exact: null, similar: [all[0]] });
    expect(findByName('REDLINE TOOLS', all).exact).toBe(all[0]);
    expect(findByName('Same', [{ name: 'Same Inc' }, { name: 'Same LLC' }]).exact).toBeNull();
  });
});

it('has words for every kind of problem', () => {
  const facts: Partial<Record<ProblemKind, object>> = { approver: { head: 'a', why: 'b', next: 'c' }, export: { message: 'closed' } };
  for (const kind of Object.keys(PROBLEM_KINDS) as ProblemKind[]) {
    const all = { fields: ['number', 'total'], similar: [], name: 'X', onFile: [], last4: '1234', twin: { number: '1', date: null, total: '1', state: 'posted' }, what: 'total', right: '1', total: '2', tax: '2', rate: '8', rightRate: '6', above: '5', number: '1', currency: 'USD', ordered: '1', more: '1', orderedPrice: '1', unitPrice: '2', percent: '100', limit: '2', quantity: '1', orderedAmount: '1', amount: '2', over: '1', before: '0', description: 'd', count: 1, all: 1, ...facts[kind] };
    for (const owner of ['You', 'Dana']) {
      const w = explain(kind, all, { supplier: 'Cascade Rack', currency: 'USD', owner });
      for (const text of [w.head, w.why, w.next]) { expect(text, kind).toBeTruthy(); expect(text, kind).not.toMatch(/undefined|null|NaN|\u2014/); }
    }
  }
});
