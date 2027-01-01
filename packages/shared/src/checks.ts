// What is checked on every invoice. Pure rules without a database, so that each one can be tried out on its own.
import { type Amount, cents, dec, Decimal, percentAbove, same, sum } from './money.js';
import { likeness, nameKey } from './names.js';

export const PROBLEM_KINDS = {
  unsure: { name: 'Please check what was read', group: 'missing' },
  missing: { name: 'Something is missing', group: 'missing' },
  supplier_unknown: { name: 'Supplier not on file', group: 'missing' },
  order_missing: { name: 'No purchase order', group: 'missing' },
  order_unknown: { name: 'Order not found', group: 'missing' },
  coding: { name: 'No account chosen', group: 'missing' },
  sum: { name: 'Does not add up', group: 'amount' },
  price: { name: 'Price above order', group: 'amount' },
  quantity: { name: 'More than ordered', group: 'amount' },
  not_ordered: { name: 'Not on the order', group: 'amount' },
  tax: { name: 'Sales tax looks wrong', group: 'amount' },
  currency: { name: 'Other currency than the order', group: 'amount' },
  duplicate: { name: 'Possible duplicate', group: 'fraud' },
  bank: { name: 'Bank details changed', group: 'fraud' },
  supplier_blocked: { name: 'Supplier is blocked', group: 'fraud' },
  approver: { name: 'Nobody can approve', group: 'waiting' },
  export: { name: 'ERP export failed', group: 'waiting' },
} as const;
export type ProblemKind = keyof typeof PROBLEM_KINDS;
export type ProblemGroup = 'missing' | 'amount' | 'fraud' | 'waiting';
export const GROUPS: Record<ProblemGroup, { name: string; tone: 'sun' | 'coral' | 'sky' }> = {
  amount: { name: 'Amounts differ', tone: 'sun' },
  missing: { name: 'Something is missing', tone: 'sun' },
  fraud: { name: 'Check for fraud', tone: 'coral' },
  waiting: { name: 'Held up', tone: 'sky' },
};
/** Differences that somebody may accept with a reason. All others have to be put right. */
export const ACCEPTABLE: readonly ProblemKind[] = ['price', 'quantity', 'not_ordered', 'tax', 'currency', 'duplicate', 'order_missing'];
/** What purchasing can answer, besides the people in accounts payable. */
export const FOR_PURCHASING: readonly ProblemKind[] = ['price', 'quantity', 'not_ordered', 'order_missing', 'order_unknown', 'currency'];

export type InvoiceField = 'company' | 'supplier' | 'number' | 'date' | 'dueDate' | 'orderNumber' | 'currency' | 'subtotal' | 'freight' | 'tax' | 'total' | 'bank' | 'lines';
export const FIELD_NAMES: Record<InvoiceField, string> = {
  company: 'company', supplier: 'supplier', number: 'invoice number', date: 'invoice date', dueDate: 'due date', orderNumber: 'order number', currency: 'currency', subtotal: 'subtotal', freight: 'freight', tax: 'sales tax', total: 'total', bank: 'bank details', lines: 'lines',
};

export interface CheckLine {
  id: string;
  description: string;
  itemNumber: string | null;
  quantity: string;
  unitPrice: string;
  amount: string;
  orderLineId: string | null;
  hasAccount: boolean;
}
export interface CheckOrderLine {
  id: string;
  lineNo: number;
  description: string;
  itemNumber: string | null;
  quantity: string;
  unitPrice: string;
  /** On other invoices, of ours or in the ERP. */
  invoiced: string;
}
export interface Twin {
  id: string;
  number: string;
  date: string | null;
  total: string;
  state: string;
  sameFile: boolean;
  sameNumber: boolean;
}
export interface CheckInput {
  invoice: {
    number: string | null;
    date: string | null;
    orderNumber: string | null;
    currency: string;
    subtotal: string | null;
    freight: string | null;
    tax: string | null;
    taxRate: string | null;
    total: string | null;
    supplierName: string | null;
    /** Fields that the reader was not sure about and nobody has confirmed. */
    unsure: InvoiceField[];
    bankLast4: string | null;
    lines: CheckLine[];
  };
  company: { name: string; currency: string; taxRate: string | null; priceTolerance: string; orderNeededAbove: string | null; needsAccounts: boolean };
  supplier: { id: string; name: string; blocked: string | null; ordersNotNeeded: boolean } | null;
  similarSuppliers: { id: string; name: string }[];
  /** Null when the invoice names no account, or one that is on file. */
  newBank: { last4: string; onFile: string[] } | null;
  order: { id: string; number: string; supplierId: string; supplierName: string; currency: string; state: string; lines: CheckOrderLine[] } | null;
  twins: Twin[];
}
export interface Compare {
  left: string;
  right: string;
  rows: [label: string, left: string, right: string][];
}
export interface Finding {
  kind: ProblemKind;
  /** Names exactly this problem. When somebody accepts it, only the same one stays accepted. */
  key: string;
  /** The place on the page. Lines are "line:<id>". */
  field: InvoiceField | `line:${string}` | null;
  facts: Record<string, unknown>;
}

const FREIGHT = /\b(freight|shipping|delivery|handling|postage|fuel surcharge|s ?& ?h)\b/i;
/** Carriers bill what they want, and such lines are rarely on an order. So they may be there without one, up to the price of the goods. */
export const isFreight = (description: string): boolean => FREIGHT.test(description);

const itemKey = (number: string) => number.toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Finds the order line for each invoice line. Each order line is used once, the best pair first. */
export function pairLines(lines: readonly CheckLine[], ordered: readonly CheckOrderLine[]): Map<string, CheckOrderLine> {
  const out = new Map<string, CheckOrderLine>();
  const taken = new Set<string>();
  const scores: { line: CheckLine; order: CheckOrderLine; score: number }[] = [];
  for (const line of lines) {
    const chosen = ordered.find((o) => o.id === line.orderLineId);
    if (chosen) { out.set(line.id, chosen); taken.add(chosen.id); continue; }
    for (const order of ordered) {
      const item = line.itemNumber && order.itemNumber ? (itemKey(line.itemNumber) === itemKey(order.itemNumber) ? 1 : -0.3) : 0;
      const words = likeness(nameKey(line.description), nameKey(order.description));
      const price = same(line.unitPrice, order.unitPrice) ? 0.25 : 0;
      const amount = same(line.quantity, order.quantity) ? 0.15 : 0;
      const score = item + words + price + amount;
      if (score >= 0.6) scores.push({ line, order, score });
    }
  }
  for (const { line, order } of scores.sort((a, b) => b.score - a.score)) {
    if (out.has(line.id) || taken.has(order.id)) continue;
    out.set(line.id, order);
    taken.add(order.id);
  }
  return out;
}

/** A cent for each line, because every line may have been rounded on its own. */
const nearly = (a: Amount, b: Amount, slack: Amount = '0.01') => dec(a).minus(b).abs().lte(slack);

export function check(input: CheckInput): Finding[] {
  const { invoice: v, company, supplier, order } = input;
  const found: Finding[] = [];
  const add = (kind: ProblemKind, key: string, field: Finding['field'], facts: Finding['facts'] = {}) => {
    // The same line twice is two problems, or a yes to one of them would wave all of them through.
    const again = found.filter((f) => f.kind === kind && (f.key === key || f.key.startsWith(`${key} #`))).length;
    found.push({ kind, key: again ? `${key} #${again + 1}` : key, field, facts });
  };

  // ---------------------------------------------- is everything there, and read rightly
  const empty: InvoiceField[] = [];
  if (!v.number) empty.push('number');
  if (!v.date) empty.push('date');
  if (v.total === null) empty.push('total');
  if (!v.lines.length) empty.push('lines');
  if (!supplier && !v.supplierName) empty.push('supplier');
  const unsure = v.unsure.filter((f) => !empty.includes(f));
  if (empty.length) add('missing', empty.join(' '), empty[0]!, { fields: empty });
  else if (unsure.length) add('unsure', unsure.join(' '), unsure[0]!, { fields: unsure });
  // Comparing numbers that may be wrong would only raise false alarms.
  if (empty.length || unsure.length) return found;

  // ---------------------------------------------- the supplier
  if (!supplier) add('supplier_unknown', nameKey(v.supplierName!), 'supplier', { name: v.supplierName, similar: input.similarSuppliers });
  else if (supplier.blocked !== null) add('supplier_blocked', supplier.id, 'supplier', { name: supplier.name, reason: supplier.blocked });
  if (supplier && input.newBank) add('bank', input.newBank.last4, 'bank', { name: supplier.name, last4: input.newBank.last4, onFile: input.newBank.onFile });

  const twin = input.twins.find((t) => t.sameFile) ?? input.twins.find((t) => t.sameNumber) ?? input.twins[0];
  // A yes to two invoices over the same amount is no yes to two with the same number.
  if (twin) add('duplicate', twin.sameFile || twin.sameNumber ? twin.id : `${twin.id} total`, 'number', { twin, name: supplier?.name ?? v.supplierName, number: v.number, date: v.date, total: v.total });

  // ---------------------------------------------- does it add up
  const lineSum = sum(v.lines.map((l) => l.amount));
  const subtotal = v.subtotal === null ? lineSum : dec(v.subtotal);
  const extra = sum([v.freight, v.tax]);
  const wrongLine = v.lines.find((l) => !nearly(dec(l.quantity).times(l.unitPrice), l.amount, '0.011'));
  if (wrongLine) add('sum', `line ${wrongLine.id} ${wrongLine.amount}`, `line:${wrongLine.id}`, { what: 'line', description: wrongLine.description, quantity: wrongLine.quantity, unitPrice: wrongLine.unitPrice, amount: wrongLine.amount, right: cents(dec(wrongLine.quantity).times(wrongLine.unitPrice)) });
  else if (!nearly(lineSum, subtotal)) add('sum', `subtotal ${subtotal} ${lineSum}`, 'subtotal', { what: 'subtotal', subtotal: cents(subtotal), lines: cents(lineSum) });
  else if (!nearly(subtotal.plus(extra), v.total!)) add('sum', `total ${v.total} ${subtotal} ${extra}`, 'total', { what: 'total', total: v.total, right: cents(subtotal.plus(extra)) });

  // ---------------------------------------------- sales tax: too much costs money, too little is the supplier's problem
  if (company.taxRate !== null && v.tax !== null && dec(v.tax).gt(0)) {
    const most = subtotal.plus(v.freight ?? 0).times(company.taxRate).div(100).plus(dec('0.01').times(Math.max(1, v.lines.length)));
    if (dec(v.tax).gt(most)) {
      const right = cents(subtotal.times(company.taxRate).div(100));
      const charged = v.taxRate !== null && dec(v.taxRate).gt(company.taxRate) ? dec(v.taxRate) : dec(v.tax).div(subtotal.isZero() ? 1 : subtotal).times(100).toDecimalPlaces(2);
      add('tax', `${cents(v.tax)} ${right} ${dec(company.taxRate)}`, 'tax', { tax: cents(v.tax), right, rate: charged.toString(), rightRate: dec(company.taxRate).toString() });
    }
  }

  // ---------------------------------------------- the order
  const above = company.orderNeededAbove;
  if (!order && v.orderNumber) add('order_unknown', v.orderNumber, 'orderNumber', { number: v.orderNumber });
  else if (!order && !supplier?.ordersNotNeeded && above !== null && (v.currency !== company.currency || dec(v.total!).gt(above))) add('order_missing', `order ${cents(v.total!)} ${v.currency}`, 'orderNumber', { above, currency: company.currency, other: v.currency !== company.currency, name: supplier?.name ?? v.supplierName });
  if (order && supplier && order.supplierId !== supplier.id) add('order_unknown', `${order.number} other`, 'orderNumber', { number: order.number, belongsTo: order.supplierName });
  else if (order && order.state === 'canceled') add('order_unknown', `${order.number} canceled`, 'orderNumber', { number: order.number, canceled: true });
  else if (order && order.currency !== v.currency) add('currency', `${v.currency} ${cents(v.total!)} ${order.currency} ${order.number}`, 'currency', { currency: v.currency, ordered: order.currency, number: order.number });
  else if (order && dec(v.total!).gt(0)) {
    const paired = pairLines(v.lines, order.lines);
    const now = new Map<string, Decimal>();
    // A supplier who calls everything "delivery" must not get around the order that way.
    const shipping = v.lines.filter((l) => !paired.has(l.id) && isFreight(l.description));
    const carried = sum([v.freight, ...shipping.map((l) => l.amount)]);
    const fair = carried.lte(Decimal.max(0, sum(v.lines.filter((l) => paired.has(l.id)).map((l) => l.amount))));
    if (!fair && !shipping.length) add('not_ordered', `freight ${cents(v.freight!)}`, 'freight', { description: 'Freight', amount: cents(v.freight!), number: order.number });
    for (const line of v.lines) {
      const o = paired.get(line.id);
      if (!o) {
        if (!fair || !isFreight(line.description)) add('not_ordered', `${nameKey(line.description)} ${cents(line.amount)}`, `line:${line.id}`, { description: line.description, amount: cents(line.amount), number: order.number });
        continue;
      }
      const limit = dec(o.unitPrice).times(dec(company.priceTolerance).div(100).plus(1));
      if (dec(line.unitPrice).gt(limit))
        add('price', `${o.id} ${dec(line.unitPrice)} ${dec(o.unitPrice)} ${dec(line.quantity)}`, `line:${line.id}`, {
          number: order.number, description: line.description, quantity: dec(line.quantity).toString(), unitPrice: dec(line.unitPrice).toString(), orderedPrice: dec(o.unitPrice).toString(),
          amount: cents(line.amount), orderedAmount: cents(dec(line.quantity).times(o.unitPrice)), more: cents(dec(line.unitPrice).minus(o.unitPrice).times(line.quantity)),
          percent: percentAbove(line.unitPrice, o.unitPrice).toDecimalPlaces(1).toString(), limit: dec(company.priceTolerance).toString(),
        });
      now.set(o.id, (now.get(o.id) ?? dec(0)).plus(line.quantity));
      const all = dec(o.invoiced).plus(now.get(o.id)!);
      if (all.gt(o.quantity))
        add('quantity', `${o.id} ${all} ${dec(o.quantity)}`, `line:${line.id}`, { number: order.number, description: line.description, quantity: dec(line.quantity).toString(), ordered: dec(o.quantity).toString(), before: dec(o.invoiced).toString(), over: all.minus(o.quantity).toString() });
    }
  }

  // ---------------------------------------------- where it is booked
  const noAccount = v.lines.filter((l) => !l.hasAccount);
  if (company.needsAccounts && noAccount.length) add('coding', noAccount.map((l) => l.id).join(' '), `line:${noAccount[0]!.id}`, { count: noAccount.length, all: v.lines.length });
  return found;
}
