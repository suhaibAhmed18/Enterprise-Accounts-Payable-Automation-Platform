import { cents, truthOf, type Invoice, type Item, type Truth } from '../kit/invoice.js';
import type { Omitted } from '../kit/layout.js';
import type { Sheet, TextStyle } from '../kit/sheet.js';

export const parens = (phone: string) => `(${phone.slice(0, 3)}) ${phone.slice(4)}`;
export const dots = (phone: string) => phone.replaceAll('-', '.');
export const later = (date: Date, days: number) => new Date(date.getTime() + days * 86400000);
export const cityLine = (party: { city: string; state: string; zip: string }) => `${party.city}, ${party.state} ${party.zip}`;
export const whole = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');
export const sumOf = (items: Item[]) => items.reduce((sum, item) => sum + item.amount, 0);

export const row = (description: string, unit: string, quantity: number, price: number, code = ''): Item => ({
  code, description, unit, quantity, price, amount: cents(quantity * price),
});

export function reprice(invoice: Invoice, price: (item: Item, i: number) => number, quantity: (item: Item, i: number) => number): void {
  invoice.items.forEach((item, i) => {
    item.price = price(item, i);
    item.quantity = quantity(item, i);
    item.amount = cents(item.price * item.quantity);
  });
}

/** Adds the invoice up again after its rows changed, or when it has fees on top. */
export function retally(invoice: Invoice, { fees = 0, taxable }: { fees?: number; taxable?: number } = {}): void {
  invoice.subtotal = sumOf(invoice.items);
  invoice.tax = Math.round(((taxable ?? invoice.subtotal - invoice.discount) * invoice.taxRate) / 100);
  invoice.total = invoice.subtotal - invoice.discount + invoice.freight + fees + invoice.tax;
}

export function truth(invoice: Invoice, omit: Omitted[], fields: Truth['fields'] = {}): Truth {
  const all = truthOf(invoice, omit);
  return { ...all, fields: { ...all.fields, ...fields } };
}

export interface Cell {
  w: number;
  label: string;
  value: string;
}

/** Boxes side by side with the label in the upper part and the value below it. */
export function strip(
  sheet: Sheet,
  x: number,
  y: number,
  cells: Cell[],
  { size = 9, labelSize = 7, labelHeight = 12, height = 30, fill, labelColor = '#000000', stroke = '#555555', align = 'center', bold = false, labelBold = false, divide = true }: {
    size?: number; labelSize?: number; labelHeight?: number; height?: number; fill?: string; labelColor?: string; stroke?: string;
    align?: 'left' | 'center' | 'right'; bold?: boolean; labelBold?: boolean; divide?: boolean;
  } = {},
): number {
  for (const cell of cells) {
    if (fill) sheet.box(x, y, cell.w, labelHeight, { fill });
    sheet.box(x, y, cell.w, height, { stroke });
    if (divide) sheet.rule(x, y + labelHeight, x + cell.w, y + labelHeight, 0.7, stroke);
    const at = align === 'center' ? x + cell.w / 2 : align === 'right' ? x + cell.w - 4 : x + 4;
    sheet.text(at, y + labelHeight - 3.5, cell.label, { size: labelSize, align, color: labelColor, bold: labelBold });
    sheet.text(at, y + labelHeight + (height - labelHeight) / 2 + size * 0.35, cell.value, { size, align, bold });
    x += cell.w;
  }
  return y + height;
}

/** A label and its value on each row. */
export function pairs(
  sheet: Sheet,
  y: number,
  labelX: number,
  valueX: number,
  rows: ([label: string, value: string] | false)[],
  { size = 9, leading = size * 1.45, labelAlign = 'left', valueAlign = 'left', labelStyle = {}, valueStyle = {} }: {
    size?: number; leading?: number; labelAlign?: 'left' | 'right'; valueAlign?: 'left' | 'right'; labelStyle?: TextStyle; valueStyle?: TextStyle;
  } = {},
): number {
  for (const pair of rows) {
    if (!pair) continue;
    sheet.text(labelX, y, pair[0], { size, align: labelAlign, ...labelStyle });
    sheet.text(valueX, y, pair[1], { size, align: valueAlign, ...valueStyle });
    y += leading;
  }
  return y;
}
