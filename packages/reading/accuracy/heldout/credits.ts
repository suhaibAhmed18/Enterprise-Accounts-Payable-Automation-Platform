import { dateText, money, priceText } from '../kit/invoice.js';
import { address, stack, table, totals } from '../kit/blocks.js';
import { layout } from '../kit/layout.js';
import { cityLine, later, pairs, parens, reprice, retally, strip, truth } from './parts.js';
import { pools } from './pools.js';

/** Credit memos: money and quantities are below zero. */
export const credits = [
  // Plumbing wholesaler, amounts in parentheses
  layout('h24', { pools, goods: 'plumbing', items: [1, 4], credit: true, taxRate: 7.25, freight: [12, 48], number: (r) => `CM${r.int(60000, 69999)}`, order: (r) => `${r.int(3100, 3999)}-${r.pick(['A', 'B', 'MAIN'])}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    reprice(inv, (i) => i.price, () => -random.int(1, 6));
    retally(inv);
    const paid = (amount: number) => money(amount, { negative: 'parens' });
    sheet.text(36, 58, 'CREDIT MEMO', { size: 20, bold: true });
    stack(sheet, 576, 50, [s.name], { size: 14, bold: true, align: 'right' });
    stack(sheet, 576, 63, [...address(s), `T ${s.phone}   F ${s.fax}`, s.email], { size: 8.5, align: 'right' });
    sheet.rule(36, 104, 576, 104, 1.2);
    sheet.text(36, 122, 'CREDIT TO', { size: 8, bold: true });
    stack(sheet, 36, 135, [b.name, ...address(b)], { size: 9.5 });
    pairs(sheet, 122, 350, 470, [['Credit Memo No.', inv.number], ['Credit Date', day(inv.date)], ['Applies to Invoice', String(random.int(710000, 769999))], ['Original Invoice Date', day(later(inv.date, -random.int(9, 40)))], ['Customer P.O.', inv.order], ['Return Authorization', `RA${random.int(1000, 9999)}`]], { leading: 12.5, valueStyle: { bold: true } });
    const why = inv.items.map(() => random.pick(['Wrong size ordered', 'Damaged in transit', 'Overstock return', 'Defective']));
    const y = table(sheet, 208, [
      { head: 'Item No.', x: 36, w: 80, value: (i) => i.code },
      { head: 'Description', x: 116, w: 190, value: (i) => i.description },
      { head: 'Reason', x: 306, w: 94, value: (_, n) => why[n]! },
      { head: 'Qty', x: 400, w: 32, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit Price', x: 432, w: 62, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Credit Amount', x: 494, w: 82, align: 'right', value: (i) => paid(i.amount) },
    ], inv.items, { rules: true, gap: 8, head: { fill: '#e4e4e4' } });
    totals(sheet, y + 20, 390, 574, [['Merchandise', paid(inv.subtotal)], ['Freight', paid(inv.freight)], [`Sales Tax ${inv.taxRate}%`, paid(inv.tax)], ['Total Credit', money(inv.total, { negative: 'parens', sign: '$' }), true]]);
    sheet.wrap(36, y + 20, 'This credit has been posted to your account. Deduct it from your next payment; please do not pay.', 260, { size: 8.5 });
    return ['dueDate', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  // Auto parts house, counter print with trailing minus signs
  layout('h25', { pools, goods: 'autoparts', items: [1, 5], credit: true, face: 'mono', taxRate: 6.5, number: (r) => `${r.int(20, 89)}-${r.int(100000, 499999)}`, order: (r) => `RO${r.int(11000, 18999)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'mm-dd-yyyy');
    reprice(inv, (i) => i.price, () => -random.int(1, 4));
    retally(inv);
    const back = (amount: number) => money(amount, { negative: 'trailing' });
    sheet.text(306, 50, s.name.toUpperCase(), { size: 14, bold: true, align: 'center' });
    sheet.text(306, 63, `${s.street.toUpperCase()}, ${cityLine(s).toUpperCase()}`, { size: 9, align: 'center' });
    sheet.text(306, 75, parens(s.phone), { size: 9, align: 'center' });
    sheet.text(306, 100, '* * *  CREDIT MEMO  * * *', { size: 12, bold: true, align: 'center' });
    pairs(sheet, 126, 40, 128, [['CUSTOMER NO', String(random.int(1000, 9899))], ['SOLD TO', b.name.toUpperCase()], ['', b.street.toUpperCase()], ['', cityLine(b).toUpperCase()]], { leading: 12 });
    pairs(sheet, 126, 400, 484, [['CREDIT NO', inv.number], ['DATE', day(inv.date)], ['CUST PO', inv.order], ['REF INV', `${random.int(20, 89)}-${random.int(100000, 499999)}`], ['COUNTER', random.pick(['DEE', 'RAY', 'MO'])]], { leading: 12 });
    const y = table(sheet, 196, [
      { head: 'QTY', x: 40, w: 36, align: 'right', value: (i) => `${Math.abs(i.quantity)}-` },
      { head: 'PART NUMBER', x: 88, w: 90, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 178, w: 206, value: (i) => i.description },
      { head: 'NET EACH', x: 384, w: 86, align: 'right', value: (i) => priceText(i.price) },
      { head: 'EXTENSION', x: 470, w: 102, align: 'right', value: (i) => back(i.amount) },
    ], inv.items, { gap: 5, head: { rules: true, bold: false } });
    sheet.rule(40, y + 6, 572, y + 6);
    totals(sheet, y + 22, 384, 570, [['SUBTOTAL', back(inv.subtotal)], ['TAX 6.50%', back(inv.tax)], ['CREDIT TOTAL', back(inv.total), true]], { size: 9.5 });
    stack(sheet, 40, y + 22, ['CREDIT GOES TO YOUR CHARGE ACCOUNT', 'CORES ARE INSPECTED BEFORE CREDIT IS FINAL'], { size: 8 });
    sheet.text(40, y + 92, 'SIGNATURE X ______________________________', { size: 9 });
    return truth(inv, ['dueDate', 'freight', 'supplierEmail', 'supplierTaxId', 'routingNumber', 'accountNumber'], { supplierName: s.name.toUpperCase(), billTo: b.name.toUpperCase() });
  }),

  // Coffee roaster on a small business accounting program, leading minus signs, no order number
  layout('h26', { pools, goods: 'coffee', items: [1, 3], credit: true, shatter: 'letters', number: (r) => `${r.int(3100, 7999)}C` }, (sheet, inv) => {
    const { supplier: s, buyer: b } = inv;
    reprice(inv, (i) => Math.round(i.price * 4) / 4, (_, n) => -[2, 5, 1][n]!);
    retally(inv);
    const day = (d: Date) => dateText(d, 'm/d/yyyy');
    stack(sheet, 40, 54, [s.name], { size: 13, bold: true });
    stack(sheet, 40, 68, [...address(s), s.phone, s.email], { size: 9.5 });
    sheet.text(572, 58, 'Credit Memo', { size: 20, bold: true, align: 'right' });
    strip(sheet, 412, 76, [{ w: 80, label: 'Date', value: day(inv.date) }, { w: 80, label: 'Credit No.', value: inv.number }], { labelSize: 9, labelHeight: 16, height: 34 });
    sheet.box(40, 142, 240, 16, { stroke: '#555555' });
    sheet.box(40, 158, 240, 60, { stroke: '#555555' });
    sheet.text(46, 153.5, 'Customer');
    stack(sheet, 46, 172, [b.name, ...address(b)], { size: 9.5 });
    const y = table(sheet, 240, [
      { head: 'Item', x: 40, w: 70, value: (i) => i.code },
      { head: 'Description', x: 110, w: 250, value: (i) => i.description },
      { head: 'Qty', x: 360, w: 44, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Rate', x: 404, w: 74, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 478, w: 94, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { size: 9.5, grid: true, gap: 7, head: { bold: false } });
    totals(sheet, y + 26, 404, 568, [['Total', money(inv.total, { sign: '$' }), true], ['Invoices', '$0.00'], ['Balance Credit', money(inv.total, { sign: '$' }), true]], { size: 11, grid: 1, leading: 20 });
    sheet.text(40, y + 26, 'Bags returned unopened. Sorry for the mix-up!', { size: 9.5 });
    return ['orderNumber', 'dueDate', 'subtotal', 'freight', 'tax', 'taxRate', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),
];
