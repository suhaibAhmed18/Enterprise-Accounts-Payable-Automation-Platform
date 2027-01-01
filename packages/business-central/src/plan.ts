import { createHash } from 'node:crypto';
import { BcError } from './errors.js';
import { asAmount, Decimal, isDecimal, sum } from './money.js';
import type { Invoice } from './schemas.js';
import type { OutgoingInvoice, OutgoingLine } from './types.js';

export interface PlannedLine {
  /** Business Central refuses a second line with the same number, which makes adding a line safe to repeat. */
  sequence: number;
  /** For messages: "Line 2" or "The sales tax". */
  label: string;
  accountId: string;
  description: string;
  quantity: Decimal;
  unitCost: Decimal;
  taxCode?: string;
  costCenter?: { dimensionId: string; valueId: string };
}

/** Exactly what has to be in Business Central before an invoice may be posted. */
export interface Plan {
  companyId: string;
  vendorId: string;
  number: string;
  /** Same vendor and same number, whatever the content. */
  key: string;
  marker: string;
  postingDate: string;
  invoiceDate: string;
  dueDate?: string;
  currencyCode?: string;
  total: Decimal;
  tax: Decimal;
  lines: PlannedLine[];
  document?: { name: string; content: Uint8Array };
}

const MARKER = /^Sent by Apex AP, reference ([0-9a-f]{16})-[0-9a-f]{16}$/;
export const MARKER_SEQUENCE = 10_000;
const LONGEST_NUMBER = 35;
const LONGEST_DESCRIPTION = 100;
/** Decimals that Business Central keeps for quantities and unit costs. */
const FINE = 5;

const reject = (message: string) => new BcError('rejected', message);
const hash = (...parts: (string | Uint8Array)[]): string => {
  const sha = createHash('sha256');
  for (const part of parts) sha.update(part).update('\0');
  return sha.digest('hex').slice(0, 16);
};

/** Business Central stores this field without outer spaces and in capitals. */
export const asNumber = (number: string): string => number.trim().toUpperCase();

/** Same vendor and same number, whatever the content. */
export const keyOf = (companyId: string, vendorId: string, number: string): string => hash(companyId, vendorId, asNumber(number));

export function requireId(value: string, what: string): string {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)) {
    throw reject(`The ${what} has no valid Business Central ID. Refresh the lists from Business Central and choose it again.`);
  }
  return value.toLowerCase();
}

function readAmount(text: string, what: string): Decimal {
  if (!isDecimal(text)) throw reject(`${what} is not a number: "${text}".`);
  return new Decimal(text);
}

function readDate(text: string, what: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) throw reject(`${what} is not a date: "${text}".`);
  return text;
}

/**
 * Business Central calculates the amount of a line from quantity and price. Where that does not give the approved
 * amount, for example after a discount, the line goes in as one piece at the approved amount.
 */
function sized(line: OutgoingLine, label: string): { quantity: Decimal; unitCost: Decimal; amount: Decimal } {
  const amount = readAmount(line.amount, `The amount of ${label.toLowerCase()}`);
  const quantity = readAmount(line.quantity, `The quantity of ${label.toLowerCase()}`).toDecimalPlaces(FINE);
  const unitCost = readAmount(line.unitPrice, `The price of ${label.toLowerCase()}`).toDecimalPlaces(FINE);
  const fits = !quantity.isZero() && quantity.times(unitCost).toDecimalPlaces(2).equals(amount);
  return fits ? { quantity, unitCost, amount } : { quantity: new Decimal(1), unitCost: amount, amount };
}

/** The cost center of the tax line, when all lines that carry the tax agree on one. */
function sharedCostCenter(lines: OutgoingLine[]): OutgoingLine['costCenter'] {
  const taxed = lines.filter((line) => line.taxed);
  const [first, ...rest] = (taxed.length ? taxed : lines).map((line) => line.costCenter);
  const same = rest.every((other) => other?.valueId === first?.valueId && other?.dimensionId === first?.dimensionId);
  return same ? first : undefined;
}

const fileName = (name: string): string => {
  const clean = name.replace(/[\\/:*?"<>|\p{Cc}]/gu, '-').trim() || 'invoice.pdf';
  const dot = clean.lastIndexOf('.');
  const ending = dot > 0 && clean.length - dot <= 10 ? clean.slice(dot) : '';
  return clean.slice(0, clean.length - ending.length).slice(0, 250 - ending.length) + ending;
};

/** Checks an approved invoice and works out everything that gets sent. Nothing leaves the server before this. */
export function makePlan(company: string, invoice: OutgoingInvoice): Plan {
  const companyId = requireId(company, 'company');
  const vendorId = requireId(invoice.vendorId, 'vendor');
  const number = asNumber(invoice.vendorInvoiceNumber);
  if (!number) throw reject('The invoice has no number of the supplier. Enter it, because Business Central needs it to recognize the invoice.');
  if (number.length > LONGEST_NUMBER) {
    throw reject(`The invoice number is longer than the ${LONGEST_NUMBER} characters that Business Central can store. Shorten it.`);
  }
  if (invoice.lines.length === 0) throw reject('The invoice has no lines.');

  const total = readAmount(invoice.total, 'The total');
  const tax = readAmount(invoice.tax, 'The tax');
  const { accountId: taxAccount, exemptGroup, taxableGroup } = invoice.salesTax ?? {};

  const sizes = invoice.lines.map((line, index) => sized(line, `Line ${index + 1}`));
  const calculated = sum(sizes.map(({ amount }) => amount)).plus(tax);
  if (!calculated.equals(total)) {
    throw new BcError('total_differs', `The lines and the tax add up to ${asAmount(calculated)}, but the approved total is ${asAmount(total)}. Correct the invoice, then post it again.`, {
      details: { approved: asAmount(total), calculated: asAmount(calculated) },
    });
  }

  const lines = invoice.lines.map((line, index): PlannedLine => {
    const taxCode = !taxAccount && line.taxed && !tax.isZero() ? taxableGroup : exemptGroup;
    return {
      sequence: MARKER_SEQUENCE * (index + 2),
      label: `Line ${index + 1}`,
      accountId: requireId(line.accountId, `account of line ${index + 1}`),
      description: line.description.trim().slice(0, LONGEST_DESCRIPTION),
      quantity: sizes[index]!.quantity,
      unitCost: sizes[index]!.unitCost,
      ...(taxCode ? { taxCode } : {}),
      ...(line.costCenter ? { costCenter: costCenter(line.costCenter, `cost center of line ${index + 1}`) } : {}),
    };
  });
  if (taxAccount && !tax.isZero()) {
    const shared = sharedCostCenter(invoice.lines);
    lines.push({
      sequence: MARKER_SEQUENCE * (lines.length + 2),
      label: 'The sales tax',
      accountId: requireId(taxAccount, 'sales tax account'),
      description: 'Sales tax',
      quantity: new Decimal(1),
      unitCost: tax,
      ...(exemptGroup ? { taxCode: exemptGroup } : {}),
      ...(shared ? { costCenter: costCenter(shared, 'cost center') } : {}),
    });
  }

  const header = {
    postingDate: readDate(invoice.postingDate, 'The posting date'),
    invoiceDate: readDate(invoice.invoiceDate, 'The invoice date'),
    ...(invoice.dueDate ? { dueDate: readDate(invoice.dueDate, 'The due date') } : {}),
    ...(invoice.currencyCode ? { currencyCode: invoice.currencyCode.trim().toUpperCase() } : {}),
  };
  const document = invoice.document && { name: fileName(invoice.document.name), content: invoice.document.content };
  const key = keyOf(companyId, vendorId, number);
  const content = hash(
    JSON.stringify({ header, total, tax, lines }),
    document?.name ?? '',
    document?.content ?? '',
  );
  return {
    companyId,
    vendorId,
    number,
    key,
    marker: `Sent by Apex AP, reference ${key}-${content}`,
    ...header,
    total,
    tax,
    lines,
    ...(document ? { document } : {}),
  };
}

const costCenter = (value: { dimensionId: string; valueId: string }, what: string) => ({
  dimensionId: requireId(value.dimensionId, what),
  valueId: requireId(value.valueId, what),
});

const markerOf = (invoice: Invoice): RegExpExecArray | undefined => {
  for (const line of invoice.lines) {
    const match = line.lineType === 'Comment' && MARKER.exec(line.description);
    if (match) return match;
  }
  return undefined;
};

/** Made by Apex AP for this vendor and number. A copy that somebody made for another invoice does not count. */
export const isOurs = (invoice: Invoice, key: string): boolean => markerOf(invoice)?.[1] === key;

/**
 * `ours`: made by us for exactly this content, as far as it goes. `outdated`: made by us before the invoice was
 * approved with other content. `changed`: made by us, but a person has worked on its lines. `foreign`: not by us.
 */
export function whose(invoice: Invoice, plan: Plan): 'ours' | 'outdated' | 'changed' | 'foreign' {
  if (!isOurs(invoice, plan.key)) return 'foreign';
  if (markerOf(invoice)?.[0] !== plan.marker) return 'outdated';
  const untouched = invoice.lines.every((line) => {
    if (line.lineType === 'Comment') return line.description === plan.marker;
    const planned = plan.lines.find(({ sequence }) => sequence === line.sequence);
    return planned?.accountId === line.accountId && planned.quantity.equals(line.quantity) && planned.unitCost.equals(line.unitCost);
  });
  return untouched ? 'ours' : 'changed';
}

export const isComplete = (invoice: Invoice, plan: Plan): boolean =>
  plan.lines.every(({ sequence }) => invoice.lines.some((line) => line.sequence === sequence));

/**
 * When a draft is deleted after Business Central has already given it a number for posting, an empty posted invoice
 * stays behind so that the numbers have no gap. Nothing was booked with it.
 */
export const isLeftoverNumber = (invoice: Invoice): boolean =>
  !invoice.isDraft && invoice.total.isZero() && invoice.lines.every((line) => line.lineType === 'Comment' || line.lineType === '');
