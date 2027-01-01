import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, plain, priceText, truthOf, type Invoice } from '../kit/invoice.js';
import { layout } from '../kit/layout.js';
import type { Sheet } from '../kit/sheet.js';
import { pools } from './pools.js';

const usd = (n: number) => money(n, { sign: '$' });
const day = (v: Invoice, days: number) => new Date(v.date.getTime() + days * 86400000);

/** Labels in a row of boxes with their values below. */
function boxes(s: Sheet, y: number, cells: [label: string, value: string, width: number][], { x = 40, align = 'center', size = 9 }: { x?: number; align?: 'left' | 'center' | 'right'; size?: number } = {}): void {
  for (const [label, value, width] of cells) {
    s.box(x, y, width, 13, { fill: '#e9e9e9', stroke: '#333333' });
    s.box(x, y + 13, width, 17, { stroke: '#333333' });
    s.text(x + width / 2, y + 9.5, label, { size: 6.5, align: 'center' });
    s.text(align === 'center' ? x + width / 2 : align === 'right' ? x + width - 4 : x + 4, y + 25, value, { align, size });
    x += width;
  }
}

/** Printed forms of larger firms: everything in boxes, totals side by side. */
export const forms = [
  layout('totals-in-a-row', { pools, goods: 'industrial', taxRate: 6.625, freight: [15, 90], number: (r) => `${r.digits(8)}`, order: (r) => r.digits(8) }, (s, v) => {
    s.text(40, 48, v.supplier.name, { size: 14, bold: true });
    stack(s, 40, 61, [...address(v.supplier), `${v.supplier.phone} phone`, `${v.supplier.fax} fax`]);
    s.text(572, 48, 'INVOICE', { size: 15, bold: true, align: 'right' });
    boxes(s, 62, [['INVOICE NO.', v.number, 76], ['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy'), 76], ['PAGE', '1 OF 1', 50]], { x: 370 });
    s.text(40, 122, 'SOLD TO', { size: 7 });
    stack(s, 46, 134, [v.buyer.name, ...address(v.buyer)]);
    s.text(320, 122, 'SHIPPED TO', { size: 7 });
    stack(s, 326, 134, [v.shipTo.name, ...address(v.shipTo)]);
    boxes(s, 170, [['CUSTOMER', v.customer, 80], ['P.O. NUMBER', v.order, 100], ['ORDERED', dateText(day(v, -5), 'mm/dd/yyyy'), 84], ['SHIPPED', dateText(day(v, -1), 'mm/dd/yyyy'), 84], ['TERMS', v.terms, 90], ['DUE', dateText(v.due, 'mm/dd/yyyy'), 94]]);
    table(s, 208, [
      { head: 'PART NUMBER', x: 40, w: 84, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 124, w: 226, value: (i) => i.description },
      { head: 'ORD', x: 350, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: 'SHP', x: 390, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: 'PRICE', x: 430, w: 64, align: 'right', value: (i) => priceText(i.price) },
      { head: 'NET AMOUNT', x: 494, w: 78, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { fill: '#e9e9e9', size: 7.5 } });
    boxes(s, 690, [['SUBTOTAL', money(v.subtotal), 106], ['FREIGHT', money(v.freight), 90], ['TAX %', v.taxRate.toFixed(3), 60], ['SALES TAX', money(v.tax), 90], ['DEPOSIT', '0.00', 80], ['TOTAL DUE', usd(v.total), 106]]);
    return ['supplierTaxId', 'supplierEmail', 'taxRate', 'routingNumber', 'accountNumber'];
  }),

  layout('amount-due-on-top', { pools, goods: 'services', taxRate: 6, items: [2, 5], terms: 30, number: (r) => `${r.digits(6)}` }, (s, v) => {
    s.text(40, 50, v.supplier.name, { size: 16, bold: true });
    s.text(40, 64, `${address(v.supplier).join(', ')} | ${v.supplier.phone}`, { size: 8.5 });
    boxes(s, 90, [['Invoice Number', v.number, 110], ['Invoice Date', dateText(v.date, 'm/d/yyyy'), 110], ['Account', v.customer, 90], ['Due Date', dateText(v.due, 'm/d/yyyy'), 110], ['Amount Due', usd(v.total), 112]], { align: 'left' });
    s.text(40, 145, 'Bill To:', { bold: true });
    stack(s, 84, 145, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 195, [
      { head: 'Service Date', x: 40, w: 74, value: (_, i) => dateText(day(v, -9 + i), 'm/d/yyyy') },
      { head: 'Service', x: 114, w: 226, value: (i) => i.description },
      { head: 'Hrs', x: 340, w: 50, align: 'right', value: (i) => i.quantity.toFixed(1) },
      { head: 'Rate/Hr', x: 390, w: 80, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Line Amount', x: 470, w: 102, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { rules: true });
    totals(s, y + 22, 400, 570, [['Invoice Subtotal', usd(v.subtotal)], ['Sales Tax', usd(v.tax)], ['Invoice Total', usd(v.total)], ['Payments/Credits', usd(0)], ['Amount Due', usd(v.total), true]]);
    return ['supplierTaxId', 'supplierEmail', 'orderNumber', 'freight', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('many-dates', { pools, goods: 'office', taxRate: 7.5, freight: [8, 40], number: (r) => `N${r.digits(6)}`, order: (r) => `${r.digits(4)}-${r.digits(3)}` }, (s, v) => {
    s.text(40, 52, v.supplier.name, { size: 18, bold: true, color: '#7a1f2b' });
    stack(s, 400, 46, [`Date ordered: ${dateText(day(v, -8), 'mm/dd/yyyy')}`, `Date shipped: ${dateText(day(v, -3), 'mm/dd/yyyy')}`, `Date invoiced: ${dateText(v.date, 'mm/dd/yyyy')}`, `Date printed: ${dateText(day(v, 1), 'mm/dd/yyyy')}`]);
    stack(s, 40, 70, [...address(v.supplier), `Sales: ${v.supplier.phone}`, v.supplier.email]);
    s.text(400, 110, `Invoice ${v.number}`, { bold: true, size: 12 });
    s.text(400, 124, `Ref. your order ${v.order}`);
    s.text(40, 130, 'Invoice address', { bold: true });
    stack(s, 40, 143, [v.buyer.name, ...address(v.buyer)]);
    s.text(220, 130, 'Delivery address', { bold: true });
    stack(s, 220, 143, [v.shipTo.name, ...address(v.shipTo)]);
    const y = table(s, 190, [
      { head: 'Product', x: 40, w: 66, value: (i) => i.code },
      { head: 'Description', x: 106, w: 234, value: (i) => i.description },
      { head: 'Quantity', x: 340, w: 60, align: 'right', value: (i) => `${i.quantity} ${i.unit}` },
      { head: 'Price/Unit', x: 400, w: 76, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Value', x: 476, w: 96, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { rules: true });
    totals(s, y + 22, 400, 570, [['Goods total', money(v.subtotal)], ['Carriage/Freight', money(v.freight)], ['Sales tax at 7.50%', money(v.tax)], ['Invoice total USD', money(v.total), true]]);
    s.text(40, y + 22, `Payment due ${dateText(v.due, 'mm/dd/yyyy')}`);
    return ['supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  layout('uniform-route', { pools, goods: 'medical', taxRate: 5.3, items: [5, 9], face: 'mono', number: (r) => `${r.digits(3)}-${r.digits(5)}-${r.digits(2)}` }, (s, v) => {
    stack(s, 30, 40, [v.supplier.name.toUpperCase(), ...address(v.supplier).map((l) => l.toUpperCase()), `PHONE: ${v.supplier.phone}`], { size: 9 });
    stack(s, 360, 40, [`INVOICE:   ${v.number}`, `DATE:      ${dateText(v.date, 'mm/dd/yyyy')}`, `ROUTE/DAY: 114 / TUE`, `CUSTOMER:  ${v.customer}`, `TERMS:     ${v.terms.toUpperCase()}`], { size: 9 });
    s.text(30, 105, 'BILL TO');
    stack(s, 30, 117, [v.buyer.name.toUpperCase(), ...address(v.buyer).map((l) => l.toUpperCase())]);
    s.text(320, 105, 'DELIVER TO');
    stack(s, 320, 117, [v.shipTo.name.toUpperCase(), ...address(v.shipTo).map((l) => l.toUpperCase())]);
    const y = table(s, 165, [
      { head: 'INV', x: 30, w: 50, align: 'right', value: (i) => String(i.quantity * 3) },
      { head: 'DEL', x: 80, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'ITEM DESCRIPTION', x: 142, w: 232, value: (i) => i.description.toUpperCase() },
      { head: 'RATE', x: 374, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'CHARGE', x: 444, w: 90, align: 'right', value: (i) => money(i.amount) },
      { head: 'TX', x: 540, w: 24, value: () => 'Y' },
    ], v.items, { head: { bold: false, rules: true }, gap: 2 });
    totals(s, y + 20, 330, 532, [['SUB-TOTAL', money(v.subtotal)], ['TAX 5.300%', money(v.tax)], ['INVOICE TOTAL', usd(v.total)]]);
    return ['supplierTaxId', 'supplierEmail', 'dueDate', 'orderNumber', 'freight', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('print-shop', { pools, goods: 'office', taxRate: 8.25, items: [1, 3], number: (r) => `${r.digits(5)}`, order: (r) => `MK-${r.digits(4)}` }, (s, v) => {
    s.text(306, 48, v.supplier.name, { size: 20, bold: true, align: 'center', face: 'serif' });
    s.text(306, 62, `${address(v.supplier).join(' * ')} * ${v.supplier.phone} * ${v.supplier.email}`, { size: 8, align: 'center' });
    s.rule(40, 70, 572, 70, 1.5);
    s.text(40, 90, 'Invoice #', { bold: true });
    s.text(90, 90, v.number);
    s.text(180, 90, 'Job #', { bold: true });
    s.text(215, 90, '48817');
    s.text(290, 90, 'Date', { bold: true });
    s.text(320, 90, dateText(v.date, 'm/d/yyyy'));
    s.text(430, 90, 'P.O. #', { bold: true });
    s.text(470, 90, v.order);
    s.text(40, 115, v.buyer.name, { size: 10, bold: true });
    stack(s, 40, 128, [...address(v.buyer), 'Attn: Marketing']);
    s.rule(40, 165, 572, 165);
    s.text(40, 177, 'Quantity', { bold: true });
    s.text(110, 177, 'Description of work', { bold: true });
    s.text(572, 177, 'Price', { bold: true, align: 'right' });
    s.rule(40, 182, 572, 182);
    let y = 198;
    for (const item of v.items) {
      s.text(84, y, String(item.quantity), { align: 'right' });
      s.text(572, y, usd(item.amount), { align: 'right' });
      y = s.wrap(110, y, `${item.description}, printed in two colors on both sides, folded and packed in boxes of 250, delivered to your loading dock`, 330) + 8;
    }
    s.rule(430, y, 572, y);
    totals(s, y + 16, 430, 570, [['Sub Total:', usd(v.subtotal)], ['Tax:', usd(v.tax)], ['Total:', usd(v.total), true]]);
    s.text(40, y + 16, 'Terms: Net 10. 1.5% service charge on past due invoices.', { size: 7.5 });
    const truth = truthOf(v, ['supplierTaxId', 'dueDate', 'freight', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber', 'unitPrice']);
    truth.lines = v.items.map((i) => ({ description: `${i.description}, printed in two colors on both sides, folded and packed in boxes of 250, delivered to your loading dock`, quantity: String(i.quantity), unitPrice: null, amount: plain(i.amount) }));
    return truth;
  }),

  layout('reseller-compact', { pools, goods: 'software', taxRate: 8.875, freight: [5, 25], items: [3, 6], shatter: 'words', number: (r) => `BQ${r.digits(6)}`, order: (r) => `PO${r.digits(7)}` }, (s, v) => {
    s.text(40, 44, v.supplier.name, { size: 12, bold: true });
    s.text(40, 55, `${address(v.supplier).join(', ')}`, { size: 7.5 });
    boxes(s, 36, [['INVOICE NUMBER', v.number, 90], ['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy'), 80], ['CUSTOMER NUMBER', v.customer, 90]], { x: 312 });
    boxes(s, 66, [['SUBTOTAL', usd(v.subtotal), 90], ['SHIPPING', usd(v.freight), 80], ['SALES TAX', usd(v.tax), 90]], { x: 312 });
    boxes(s, 96, [['DUE DATE', dateText(v.due, 'mm/dd/yyyy'), 130], ['AMOUNT DUE', usd(v.total), 130]], { x: 312 });
    s.text(40, 80, 'Bill To:', { size: 7.5, bold: true });
    stack(s, 40, 91, [v.buyer.name, 'Accts Payable', ...address(v.buyer)], { size: 8.5 });
    boxes(s, 140, [['ORDER NUMBER', '1KX9P2', 90], ['ORDER DATE', dateText(day(v, -4), 'mm/dd/yyyy'), 90], ['PURCHASE ORDER', v.order, 120], ['TERMS', v.terms, 100], ['SHIP VIA', 'Electronic', 132]]);
    const y = table(s, 180, [
      { head: 'ITEM', x: 40, w: 60, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 100, w: 236, value: (i) => i.description },
      { head: 'QTY ORD', x: 336, w: 44, align: 'right', value: (i) => String(i.quantity) },
      { head: 'QTY SHIP', x: 380, w: 44, align: 'right', value: (i) => String(i.quantity) },
      { head: 'UNIT PRICE', x: 424, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'TOTAL', x: 494, w: 78, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { size: 8, head: { fill: '#222222', color: '#ffffff', size: 7 } });
    s.text(40, y + 20, `Go green! Sign up for electronic invoices: ${v.supplier.email}. Phone ${v.supplier.phone}. FEIN ${v.supplier.taxId}`, { size: 7.5 });
    s.text(40, 690, 'ACH INFORMATION:', { bold: true, size: 8 });
    stack(s, 130, 690, [v.bank.name, `Routing No.: ${v.bank.routing}`, `Account Name: ${v.supplier.name}`, `Account No.: ${v.bank.account}`], { size: 8 });
    return ['taxRate'];
  }),
];
