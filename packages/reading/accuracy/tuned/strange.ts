import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, plain, priceText, truthOf } from '../kit/invoice.js';
import { layout } from '../kit/layout.js';
import { pools } from './pools.js';

const usd = (n: number) => money(n, { sign: '$' });
/** One supplier each, because people correct the invoices of one supplier after the other. */
const only = (name: string) => ({ ...pools, suppliers: pools.suppliers.filter((s) => s.name === name) });

/** Layouts with wordings nobody can guess. They show what one corrected invoice is worth. */
export const strange = [
  layout('own-words', { pools: only('Delgado Landscaping'), taxRate: 0, items: [2, 4], number: (r) => `${r.digits(3)}/${r.digits(2)}`, order: (r) => `G${r.digits(4)}` }, (s, v) => {
    // The name is only in the picture at the top.
    s.box(40, 30, 160, 50, { fill: '#9fbf9f' });
    stack(s, 420, 40, [`Folio ${v.number}`, `Worked out on ${dateText(v.date, 'mm/dd/yyyy')}`, `Season ends ${dateText(new Date(v.date.getTime() + 90 * 86400000), 'mm/dd/yyyy')}`, `Garden mark ${v.order}`]);
    s.text(40, 110, 'For the gardens of');
    stack(s, 40, 124, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    const y = table(s, 180, [
      { head: 'Description', x: 40, w: 330, value: (i) => i.description },
      { head: 'Amount', x: 470, w: 102, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { rules: true });
    s.text(400, y + 24, 'We are owed');
    s.text(570, y + 24, usd(v.total), { align: 'right' });
    const truth = truthOf(v, ['supplierTaxId', 'supplierEmail', 'supplierPhone', 'dueDate', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber', 'quantity', 'unitPrice']);
    return truth;
  }),

  layout('misleading-words', { pools: only('Gulf Coast Seafood Company'), taxRate: 0, freight: [12, 40], items: [3, 5], number: (r) => `T-${r.digits(6)}`, order: (r) => r.digits(6) }, (s, v, r) => {
    s.text(40, 50, v.supplier.name, { size: 15, bold: true });
    stack(s, 40, 64, [...address(v.supplier), `Phone ${v.supplier.phone}`]);
    // Here "Invoice no." is the number of the trip, and the real number stands under "Ticket".
    const cells: [string, string][] = [['Invoice no.', r.digits(3)], ['Ticket', v.number], ['Date', dateText(new Date(v.date.getTime() - 5 * 86400000), 'm/d/yyyy')], ['Billing day', dateText(v.date, 'm/d/yyyy')], ['Boat ref', v.order]];
    cells.forEach(([label, value], i) => {
      s.text(40 + i * 105, 120, label, { size: 8 });
      s.text(40 + i * 105, 133, value, { bold: true });
    });
    s.text(40, 160, 'Bill to', { bold: true });
    stack(s, 40, 173, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 225, [
      { head: 'Item', x: 40, w: 60, value: (i) => i.code },
      { head: 'Description', x: 100, w: 250, value: (i) => i.description },
      { head: 'Qty', x: 350, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Price', x: 400, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 470, w: 102, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { rules: true });
    totals(s, y + 22, 400, 570, [['Catch', money(v.subtotal)], ['Ice and truck', money(v.freight)], ['All together', usd(v.total), true]]);
    return ['supplierTaxId', 'supplierEmail', 'dueDate', 'tax', 'taxRate', 'routingNumber', 'accountNumber'];
  }),

  layout('bare-numbers', { pools: only('Kessler HVAC Services, Inc.'), taxRate: 6, items: [1, 3], face: 'serif', number: (r) => r.digits(6), order: (r) => `KH-${r.digits(4)}` }, (s, v) => {
    s.text(40, 54, v.supplier.name, { size: 17, bold: true });
    s.text(40, 68, `${address(v.supplier).join(', ')}, ${v.supplier.phone}`, { size: 9 });
    // No labels at all: number, date and order stand on their own at the right.
    stack(s, 572, 54, [v.number, dateText(v.date, 'Month d, yyyy'), v.order], { size: 12, align: 'right', leading: 16 });
    stack(s, 40, 130, [v.buyer.name, ...address(v.buyer)], { size: 11 });
    const y = table(s, 200, [
      { head: 'Work', x: 40, w: 330, value: (i) => i.description },
      { head: 'Hours', x: 370, w: 60, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Rate', x: 430, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Total', x: 490, w: 82, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { size: 10 });
    totals(s, y + 24, 430, 570, [['Work', money(v.subtotal)], ['State', money(v.tax)], ['Please pay', usd(v.total), true]], { size: 10 });
    const truth = truthOf(v, ['supplierTaxId', 'supplierEmail', 'dueDate', 'freight', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = v.items.map((i) => ({ description: i.description, quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),
];
