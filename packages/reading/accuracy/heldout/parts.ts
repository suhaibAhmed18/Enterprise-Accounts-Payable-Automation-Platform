import type { Omitted } from '../kit/layout.js';
import { truthOf, type Invoice, type Item, type Party, type Truth } from '../kit/invoice.js';
import type { Random } from '../kit/random.js';
import type { Sheet } from '../kit/sheet.js';

export const noBank: Omitted[] = ['routingNumber', 'accountNumber'];

export const paren = (phone: string) => `(${phone.slice(0, 3)}) ${phone.slice(4)}`;
export const dots = (phone: string) => phone.replaceAll('-', '.');
export const place = (party: Party) => `${party.city}, ${party.state} ${party.zip}`;
export const daysAfter = (date: Date, days: number) => new Date(date.getTime() + days * 86400000);

export const padLeft = (text: string, width: number) => text.slice(0, width).padEnd(width);
export const padRight = (text: string, width: number) => text.padStart(width);

/** A whole number with commas; fractions as they are. */
export const count = (n: number, places?: number) => n.toLocaleString('en-US', places === undefined ? { maximumFractionDigits: 4 } : { minimumFractionDigits: places, maximumFractionDigits: places });

/** Half a cent goes up on invoices and down on credit memos. */
const whole = (amount: number) => Math.sign(amount) * Math.round(Number(Math.abs(amount).toFixed(6)));
export const cents = (dollars: number) => whole(dollars * 100);
export const part = (amount: number, percent: number) => whole((amount * percent) / 100);

/** New quantities or prices for the items, then the amounts again. `totalUp` has to follow. */
export function relist(invoice: Invoice, change: (item: Item, index: number) => Partial<Item>): void {
  invoice.items = invoice.items.map((item, index) => {
    const next = { ...item, ...change(item, index) };
    return { ...next, amount: cents(next.price * next.quantity) };
  });
  totalUp(invoice);
}

/** Every line once, at its price. */
export const lumpSums = (invoice: Invoice) => relist(invoice, () => ({ quantity: 1 }));

export interface Extras {
  /** Percent of the goods. */
  discount?: number;
  /** Fees on rows of their own, in cents. */
  fees?: number;
  taxFreight?: boolean;
  taxFees?: boolean;
  /** Tax in several rows, each rounded by itself. */
  rates?: number[];
}

/** Adds the invoice up from its lines and gives back the tax of each rate. */
export function totalUp(invoice: Invoice, { discount = 0, fees = 0, taxFreight = false, taxFees = false, rates }: Extras = {}): number[] {
  invoice.subtotal = invoice.items.reduce((sum, item) => sum + item.amount, 0);
  invoice.discount = part(invoice.subtotal, discount);
  const taxed = invoice.subtotal - invoice.discount + (taxFreight ? invoice.freight : 0) + (taxFees ? fees : 0);
  const taxes = (rates ?? [invoice.taxRate]).map((rate) => part(taxed, rate));
  if (rates) invoice.taxRate = Number(rates.reduce((sum, rate) => sum + rate, 0).toFixed(4));
  invoice.tax = taxes.reduce((sum, tax) => sum + tax, 0);
  invoice.total = invoice.subtotal - invoice.discount + invoice.freight + fees + invoice.tax;
  return taxes;
}

/** Prints everything in capitals, as older programs do. The names we know ourselves by stay as they are. */
export function shout(invoice: Invoice): string[] {
  const names = [invoice.buyer.name];
  for (const party of [invoice.supplier, invoice.buyer, invoice.shipTo])
    for (const key of ['name', 'street', 'city'] as const) party[key] = party[key].toUpperCase();
  for (const item of invoice.items) {
    item.description = item.description.toUpperCase();
    item.unit = item.unit.toUpperCase();
  }
  return names;
}

export const truth = (invoice: Invoice, omit: Omitted[], ourNames?: string[]): Truth => ({ ...truthOf(invoice, omit), ...(ourNames ? { ourNames } : {}) });

export interface CellStyle {
  head?: number;
  body?: number;
  size?: number;
  headSize?: number;
  fill?: string;
  ink?: string;
  line?: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
}

/** A row of boxes with a small heading above each value. Gives back its lower edge. */
export function cells(s: Sheet, x: number, y: number, row: [width: number, head: string, value: string][], style: CellStyle = {}): number {
  const { head = 14, body = 17, size = 9, headSize = 7.5, fill, ink = '#000000', line = '#444444', align = 'center', bold = false } = style;
  for (const [width, title, value] of row) {
    if (fill) s.box(x, y, width, head, { fill });
    s.box(x, y, width, head, { stroke: line });
    s.box(x, y + head, width, body, { stroke: line });
    const at = align === 'center' ? x + width / 2 : align === 'right' ? x + width - 4 : x + 4;
    s.text(at, y + head / 2 + headSize * 0.36, title, { size: headSize, align, color: ink, bold: true });
    s.text(at, y + head + body / 2 + size * 0.36, value, { size, align, bold });
    x += width;
  }
  return y + head + body;
}

/** Names on the left and values beside them. Gives back the baseline after the last one. */
export function pairs(
  s: Sheet,
  x: number,
  valueX: number,
  y: number,
  rows: ([label: string, value: string] | false)[],
  style: { size?: number; leading?: number; labelAlign?: 'left' | 'right'; valueAlign?: 'left' | 'right'; bold?: boolean; color?: string; strongValue?: boolean } = {},
): number {
  const { size = 9, leading = size * 1.45, labelAlign = 'left', valueAlign = 'left', bold = false, color = '#000000', strongValue = false } = style;
  for (const row of rows) {
    if (!row) continue;
    s.text(x, y, row[0], { size, align: labelAlign, bold, color });
    s.text(valueX, y, row[1], { size, align: valueAlign, bold: strongValue });
    y += leading;
  }
  return y;
}

export const poBox = (random: Random) => `P.O. Box ${random.int(1000, 98999)}`;
export const letters = (random: Random, n: number) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPRSTUVWXYZ'[random.int(0, 22)]!).join('');
