// Says in plain words what is wrong, shows both sides, and what comes next.
import { type Compare, FIELD_NAMES, type InvoiceField, type ProblemKind } from './checks.js';
import { dec, showMoney, showPercent, showQuantity } from './money.js';

export interface Words {
  /** The problem in one sentence. */
  head: string;
  why: string;
  next: string;
  compare: Compare | null;
}
export interface About {
  supplier: string;
  currency: string;
  /** "Dana", or "You" for the reader, or a role when nobody has it yet. */
  owner: string;
  /** What to call the ERP at the start of a sentence. */
  erp?: string;
}
type F = Record<string, any>;
const list = (words: string[]) => (words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
const sayDay = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' }) : 'No date');
const short = (name: string) => name.split(/\s+/)[0] ?? name;

export function explain(kind: ProblemKind, facts: F, { supplier, currency, owner, erp = 'Your ERP' }: About): Words {
  const usd = (a: string) => showMoney(a, currency);
  const each = (a: string) => showMoney(a, currency, { price: true });
  const you = owner === 'You';
  const does = (verb: string, verbs: string) => `${owner} ${you ? verb : verbs}`;
  const first = short(supplier);
  const w = (head: string, why: string, next: string, compare: Compare | null = null): Words => ({ head, why, next, compare });

  switch (kind) {
    case 'missing': {
      const fields = list((facts.fields as InvoiceField[]).map((f) => FIELD_NAMES[f]));
      return w(`The ${fields} could not be found on this invoice.`, 'Nothing can be checked before these are filled in.', `${does('look', 'looks')} at the page and ${you ? 'fill' : 'fills'} in what is missing.`);
    }
    case 'unsure': {
      const fields = list((facts.fields as InvoiceField[]).map((f) => FIELD_NAMES[f]));
      return w(`Please compare the ${fields} with the page.`, 'The page was hard to read here, so a person has to confirm it. Everything else is checked afterwards.', `${does('compare', 'compares')} the marked fields with the page and ${you ? 'confirm' : 'confirms'} them.`);
    }
    case 'supplier_unknown': {
      const similar = facts.similar as { name: string }[];
      return w(`${facts.name} is not one of your suppliers yet.`, similar.length ? `The closest match is ${similar[0]!.name}. They may be two companies.` : 'Nobody with a similar name is on file.', `${does('add', 'adds')} the supplier, or ${you ? 'match' : 'matches'} it to one on file.`, similar.length ? { left: 'Closest match', right: 'This invoice', rows: [['Name', similar[0]!.name, String(facts.name)]] } : null);
    }
    case 'supplier_blocked':
      return w(`${facts.name} is blocked.`, `Reason: ${facts.reason || 'none was given'}. Invoices of blocked suppliers go no further.`, `${does('reject', 'rejects')} the invoice, or somebody unblocks the supplier.`);
    case 'bank':
      return facts.onFile.length
        ? w(`${facts.name} wants to be paid into a different account.`, `The invoice names an account ending ${facts.last4}, but the supplier record has ${list(facts.onFile)}. It stays on hold until somebody calls ${first} on the number already on file. Never use the number on this invoice.`, `${does('call', 'calls')} ${first}, then a second person confirms the change.`, { left: 'Supplier record', right: 'This invoice', rows: [['Account ends', list(facts.onFile), facts.last4]] })
        : w(`The bank details of ${facts.name} were never confirmed.`, `The invoice names an account ending ${facts.last4}, and the supplier record has none yet.`, `${does('call', 'calls')} ${first} on a number you know to be right, then a second person confirms the account.`, { left: 'Supplier record', right: 'This invoice', rows: [['Account ends', 'None', facts.last4]] });
    case 'duplicate': {
      const t = facts.twin as { number: string; date: string | null; total: string; state: string; sameFile: boolean; sameNumber: boolean };
      const how = t.sameFile ? 'Exactly this file was already added.' : t.sameNumber ? 'An invoice with the same number is already here.' : 'An invoice with the same total and nearly the same date is already here.';
      return w(`${facts.name} may have sent this invoice twice.`, `${how}${t.state === 'posted' ? ` It was already posted.` : ''}`, `${does('compare', 'compares')} both pages and ${you ? 'reject' : 'rejects'} the second one.`, { left: 'Already here', right: 'This invoice', rows: [['Number', t.number, String(facts.number ?? t.number)], ['Date', sayDay(t.date), sayDay((facts.date as string) ?? null)], ['Total', usd(t.total), usd(String(facts.total ?? t.total))]] });
    }
    case 'sum':
      if (facts.what === 'line') return w(`A line of this invoice does not add up.`, `${showQuantity(facts.quantity)} at ${each(facts.unitPrice)} makes ${usd(facts.right)}, but the line says ${usd(facts.amount)}.`, `${does('compare', 'compares')} the line with the page, or ${first} sends a corrected invoice.`, { left: 'Calculated', right: 'This invoice', rows: [[facts.description, usd(facts.right), usd(facts.amount)]] });
      if (facts.what === 'subtotal') return w('The lines do not add up to the subtotal.', `The lines make ${usd(facts.lines)}, but the invoice says ${usd(facts.subtotal)}.`, `${does('look', 'looks')} for a line that is missing or wrong, or ${first} sends a corrected invoice.`, { left: 'Sum of the lines', right: 'This invoice', rows: [['Subtotal', usd(facts.lines), usd(facts.subtotal)]] });
      return w('The total of this invoice does not add up.', `Subtotal, freight and tax make ${usd(facts.right)}, but the invoice asks for ${usd(facts.total)}.`, `${does('compare', 'compares')} the amounts with the page, or ${first} sends a corrected invoice.`, { left: 'Calculated', right: 'This invoice', rows: [['Total', usd(facts.right), usd(facts.total)]] });
    case 'tax': {
      const more = dec(facts.tax).minus(facts.right).toFixed(2);
      // Which rate is right by law is for a tax adviser. We only know the one that somebody entered here.
      return w(`${supplier} charged ${usd(more)} more sales tax than your rate.`, `Your rate for the place where the goods arrive is ${showPercent2(facts.rightRate)}. ${first} used ${showPercent2(facts.rate)}.`, `${does('ask', 'asks')} ${first} for a corrected invoice, or why the other rate is right.`, { left: 'Your rate', right: 'This invoice', rows: [['Sales tax rate', showPercent2(facts.rightRate), showPercent2(facts.rate)], ['Sales tax', usd(facts.right), usd(facts.tax)]] });
    }
    case 'order_missing': {
      // The limit is in the currency of the company, whatever the invoice is in.
      const above = showMoney(facts.above, facts.currency);
      return w(`${facts.name} did not name a purchase order.`, `Your rule asks for an order number on every invoice above ${above}${facts.other ? `, and on every one that is not in ${facts.currency}` : ''}. Nobody has confirmed that this was ordered.`, `${does('find', 'finds')} the order, or ${you ? 'confirm' : 'confirms'} that none is needed.`, { left: 'Your rule', right: 'This invoice', rows: [['Order number', `Needed above ${above}`, 'None given']] });
    }
    case 'order_unknown':
      if (facts.belongsTo) return w(`Order ${facts.number} belongs to another supplier.`, `It was placed with ${facts.belongsTo}, not with ${supplier}.`, `${does('find', 'finds')} the right order, or ${you ? 'ask' : 'asks'} ${first}.`, { left: `Order ${facts.number}`, right: 'This invoice', rows: [['Supplier', facts.belongsTo, supplier]] });
      if (facts.canceled) return w(`Order ${facts.number} was canceled.`, 'Nothing should have been delivered for it.', `${does('ask', 'asks')} ${first} what was delivered.`);
      return w(`There is no order ${facts.number}.`, 'The number on the invoice does not exist in this company. It may be a typing mistake, or the order is very new.', `${does('find', 'finds')} the right order, or ${you ? 'ask' : 'asks'} ${first}.`);
    case 'currency':
      return w(`This invoice is in ${facts.currency}, the order in ${facts.ordered}.`, `Order ${facts.number} was placed in ${facts.ordered}, so the prices cannot be compared.`, `${does('ask', 'asks')} ${first} for an invoice in ${facts.ordered}.`, { left: `Order ${facts.number}`, right: 'This invoice', rows: [['Currency', facts.ordered, facts.currency]] });
    case 'price':
      return w(`${supplier} charged ${usd(facts.more)} more than the order.`, `The order says ${each(facts.orderedPrice)} each, the invoice says ${each(facts.unitPrice)}. That is ${showPercent(facts.percent)} over, and your limit is ${showPercent(facts.limit)}.`, `${does('confirm', 'confirms')} the new price, or ${first} sends a corrected invoice.`, { left: `Order ${facts.number}`, right: 'This invoice', rows: [[facts.description, each(facts.orderedPrice), each(facts.unitPrice)], [`For ${showQuantity(facts.quantity)}`, usd(facts.orderedAmount), usd(facts.amount)]] });
    case 'quantity':
      return w(`${supplier} billed ${showQuantity(facts.over)} more than you ordered.`, `Order ${facts.number} is for ${showQuantity(facts.ordered)}. ${dec(facts.before).gt(0) ? `${showQuantity(facts.before)} were already on other invoices, and t` : 'T'}his invoice has ${showQuantity(facts.quantity)}.`, `${does('confirm', 'confirms')} that they arrived, or ${first} sends a corrected invoice.`, { left: `Order ${facts.number}`, right: 'This invoice', rows: [[facts.description, showQuantity(facts.ordered), showQuantity(facts.quantity)], ...(dec(facts.before).gt(0) ? [['Invoiced before', '', showQuantity(facts.before)] as [string, string, string]] : [])] });
    case 'not_ordered':
      return w(`${supplier} billed something that is not on the order.`, `"${facts.description}" for ${usd(facts.amount)} does not match any line of order ${facts.number}.`, `${does('match', 'matches')} it to an order line, or ${you ? 'confirm' : 'confirms'} that it was wanted.`, { left: `Order ${facts.number}`, right: 'This invoice', rows: [[facts.description, 'Not there', usd(facts.amount)]] });
    case 'coding':
      return w(facts.count === facts.all ? 'This invoice has no account yet.' : `${facts.count} of ${facts.all} lines have no account yet.`, `${erp} needs to know where each line is booked.`, `${does('choose', 'chooses')} the accounts. They are remembered for this supplier.`);
    case 'approver':
      return w(String(facts.head), String(facts.why), String(facts.next), (facts.compare as Compare) ?? null);
    case 'export':
      return w(`${erp} refused the invoice from ${supplier}.`, String(facts.message), String(facts.next ?? `${does('solve', 'solves')} it there, then ${you ? 'send' : 'sends'} the invoice again. ${erp === 'Business Central' ? 'It is looked for there first, so sending it again does not post it twice.' : 'Make sure first that it was not posted there after all.'}`), inWords(facts.compare as Compare | undefined));
  }
}
/** Dates in facts are written for computers. */
const inWords = (c: Compare | undefined): Compare | null => (c ? { ...c, rows: c.rows.map(([k, a, b]) => [k, sayDate(a), sayDate(b)] as [string, string, string]) } : null);
const sayDate = (t: string) => (/^\d{4}-\d{2}-\d{2}$/.test(t) ? sayDay(t) : t);
const showPercent2 = (v: string) => `${dec(v).toDecimalPlaces(2)}%`;
