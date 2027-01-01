import { address, stack, table, totals } from '../kit/blocks.js';
import { cents, dateText, money, plain, priceText, truthOf, type Invoice } from '../kit/invoice.js';
import { layout } from '../kit/layout.js';
import { pools } from './pools.js';

const usd = (n: number) => money(n, { sign: '$' });
const day = (v: Invoice, days: number) => new Date(v.date.getTime() + days * 86400000);
const sum = (list: { amount: number }[]) => list.reduce((total, i) => total + i.amount, 0);

/** Layouts with the awkward habits of older programs and small firms. */
export const harder = [
  layout('grouped-heads', { pools, goods: 'industrial', taxRate: 7.75, freight: [10, 70], face: 'mono', number: (r) => r.digits(6), order: (r) => `P${r.digits(5)}` }, (s, v, r) => {
    stack(s, 36, 44, [v.supplier.name.toUpperCase(), ...address(v.supplier).map((l) => l.toUpperCase()), v.supplier.phone], { size: 9 });
    // "INVOICE" stands over "NUMBER" and "DATE", "ORDER" over its own two.
    s.text(440, 44, 'INVOICE', { align: 'center' });
    s.text(400, 56, 'NUMBER');
    s.text(470, 56, 'DATE');
    s.text(400, 68, v.number);
    s.text(470, 68, dateText(v.date, 'm/d/yy'));
    s.text(36, 110, 'BILL TO');
    stack(s, 36, 122, [v.buyer.name.toUpperCase(), ...address(v.buyer).map((l) => l.toUpperCase())]);
    s.text(320, 110, 'SHIP TO');
    stack(s, 320, 122, [v.shipTo.name.toUpperCase(), ...address(v.shipTo).map((l) => l.toUpperCase())]);
    const heads: [number, string, string, string][] = [[36, 'ORDER', 'NUMBER', r.digits(6)], [110, 'ORDER', 'DATE', dateText(day(v, -9), 'm/d/yy')], [180, 'CUSTOMER', 'P.O. NO.', v.order], [270, 'SHIP', 'DATE', dateText(day(v, -1), 'm/d/yy')], [340, 'SHIP', 'VIA', 'OUR TRUCK'], [430, 'TERMS', '', v.terms.toUpperCase()]];
    for (const [x, a, b, value] of heads) {
      s.text(x, 172, a);
      s.text(x, 183, b);
      s.text(x, 198, value);
    }
    const y = table(s, 210, [
      { head: ['QTY', 'ORDERED'], x: 36, w: 54, align: 'right', value: (i) => String(i.quantity + 2) },
      { head: ['QTY', 'SHIPPED'], x: 92, w: 54, align: 'right', value: (i) => String(i.quantity) },
      { head: 'ITEM NUMBER / DESCRIPTION', x: 156, w: 200, value: (i) => i.code },
      { head: ['UNIT', 'PRICE'], x: 356, w: 70, align: 'right', value: (i) => i.price.toFixed(4) },
      { head: 'U/M', x: 432, w: 34, value: (i) => i.unit },
      { head: ['EXTENDED', 'PRICE'], x: 466, w: 100, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { bold: false, rules: true }, below: (i) => [i.description.toUpperCase().slice(0, 36)] });
    totals(s, Math.max(y + 24, 620), 360, 564, [['SALE AMOUNT', money(v.subtotal)], ['MISC. CHARGES', '0.00'], ['SALES TAX', money(v.tax)], ['FREIGHT', money(v.freight)], ['INVOICE TOTAL', money(v.total)]]);
    const truth = truthOf(v, ['supplierTaxId', 'supplierEmail', 'dueDate', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = v.items.map((i) => ({ description: `${i.code} ${i.description.slice(0, 36).trim()}`, quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),

  layout('labor-and-parts', { pools, goods: 'building', taxRate: 6, items: [3, 6], number: (r) => `SVC${r.digits(5)}` }, (s, v, r) => {
    const hours = r.int(2, 9) + 0.5;
    const labor = { code: 'LABOR', description: 'Labor, two technicians', unit: 'HR', quantity: hours, price: 118, amount: cents(hours * 118) };
    const parts = sum(v.items);
    const tax = Math.round((parts * v.taxRate) / 100);
    const w: Invoice = { ...v, items: [labor, ...v.items], subtotal: labor.amount + parts, tax, total: labor.amount + parts + tax };
    s.text(40, 52, v.supplier.name, { size: 17, bold: true });
    s.text(40, 66, `${address(v.supplier).join(', ')}   Office: ${v.supplier.phone}   Fax: ${v.supplier.fax}`, { size: 8 });
    stack(s, 420, 90, [`Invoice #: ${v.number}`, `Invoice Date: ${dateText(v.date, 'mm/dd/yyyy')}`, `Date of Service: ${dateText(day(v, -4), 'mm/dd/yyyy')}`, `Due: ${dateText(v.due, 'mm/dd/yyyy')}`]);
    s.text(40, 90, 'Customer:', { bold: true });
    stack(s, 92, 90, [v.buyer.name, ...address(v.buyer)]);
    const columns = [
      { head: 'Description', x: 40, w: 300, value: (i: typeof labor) => i.description },
      { head: 'Qty/Hrs', x: 340, w: 60, align: 'right' as const, value: (i: typeof labor) => i.quantity.toFixed(2) },
      { head: 'Unit Price', x: 400, w: 80, align: 'right' as const, value: (i: typeof labor) => usd(cents(i.price)) },
      { head: 'Total', x: 480, w: 92, align: 'right' as const, value: (i: typeof labor) => usd(i.amount) },
    ];
    let y = table(s, 150, columns, [labor], { head: { fill: '#444444', color: '#ffffff' } });
    s.text(478, y + 12, 'Labor total', { italic: true, align: 'right' });
    s.text(570, y + 12, usd(labor.amount), { italic: true, align: 'right' });
    y = table(s, y + 22, columns.map((c) => ({ ...c, head: '' })), v.items, { head: { size: 1 } });
    s.text(478, y + 12, 'Parts total', { italic: true, align: 'right' });
    s.text(570, y + 12, usd(parts), { italic: true, align: 'right' });
    totals(s, y + 40, 400, 570, [['Subtotal', usd(w.subtotal)], ['Sales tax on parts (6%)', usd(tax)], ['Amount due', usd(w.total), true]]);
    return truthOf(w, ['supplierTaxId', 'supplierEmail', 'orderNumber', 'freight', 'routingNumber', 'accountNumber', 'itemNumber']);
  }),

  layout('taxable-split', { pools, goods: 'office', taxRate: 8.1, freight: [9, 30], order: (r) => `${r.digits(6)}`, number: (r) => `${r.digits(4)}-${r.digits(4)}` }, (s, v) => {
    s.text(300, 48, v.supplier.name, { size: 15, bold: true });
    stack(s, 300, 61, [...address(v.supplier), `Phone ${v.supplier.phone}`, `Email ${v.supplier.email}`, `Federal Tax ID ${v.supplier.taxId}`]);
    stack(s, 40, 48, ['Invoice Number', 'Invoice Date', 'Order Date', 'Order Number', 'Customer PO', 'Terms', 'Net Due'], { bold: true });
    stack(s, 130, 48, [v.number, dateText(v.date, 'mm/dd/yyyy'), dateText(day(v, -7), 'mm/dd/yyyy'), v.customer, v.order, v.terms, dateText(v.due, 'mm/dd/yyyy')]);
    s.text(40, 155, 'Sold To', { bold: true });
    stack(s, 40, 168, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 215, [
      { head: 'Ln', x: 40, w: 20, value: (_, i) => String(i + 1) },
      { head: 'Product and Description', x: 60, w: 226, value: (i) => `${i.code} - ${i.description}` },
      { head: 'Tx', x: 286, w: 20, value: () => 'T' },
      { head: 'Ordered', x: 306, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Shipped', x: 356, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'List', x: 406, w: 50, align: 'right', value: (i) => (i.price * 1.25).toFixed(2) },
      { head: 'Net', x: 456, w: 50, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 506, w: 66, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { size: 8.5, rules: true });
    totals(s, y + 22, 430, 570, [['Taxable', money(v.subtotal)], ['Non-Taxable', '0.00'], ['Sub Total', money(v.subtotal)], ['Shpg/Hdlg', money(v.freight)], ['Tax Rate', '8.1000%'], ['Tax', money(v.tax)], ['Total', usd(v.total), true]]);
    const truth = truthOf(v, ['routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = v.items.map((i) => ({ description: `${i.code} - ${i.description}`, quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),

  layout('description-over-numbers', { pools, goods: 'medical', taxRate: 0, items: [3, 7], number: (r) => `${r.digits(7)}` }, (s, v) => {
    s.text(40, 54, v.supplier.name, { size: 18, face: 'serif', bold: true });
    s.text(40, 68, address(v.supplier).join(', '), { size: 8.5 });
    s.text(40, 79, `Customer Service: ${v.supplier.phone}`, { size: 8.5 });
    s.text(572, 54, 'I N V O I C E', { size: 13, align: 'right', bold: true });
    const pairs: [string, string][] = [['INVOICE', v.number], ['DATE', dateText(v.date, 'm/d/yy')], ['P.O.', v.order], ['DUE', dateText(v.due, 'm/d/yy')]];
    pairs.forEach(([label, value], i) => {
      s.text(430, 76 + i * 13, label, { size: 8 });
      s.text(572, 76 + i * 13, value, { align: 'right' });
    });
    s.text(40, 110, 'BILL', { size: 8 });
    s.text(40, 119, 'TO:', { size: 8 });
    stack(s, 64, 114, [v.buyer.name, ...address(v.buyer)]);
    s.rule(40, 168, 572, 168);
    for (const [x, head, align] of [[40, 'ITEM', 'left'], [330, 'QTY', 'right'], [390, 'UNIT', 'left'], [480, 'PRICE', 'right'], [572, 'AMOUNT', 'right']] as const) s.text(x, 180, head, { size: 8, bold: true, align });
    s.rule(40, 185, 572, 185);
    let y = 200;
    for (const item of v.items) {
      s.text(40, y, item.description);
      s.text(52, y + 11, item.code, { size: 8 });
      s.text(330, y + 11, String(item.quantity), { align: 'right' });
      s.text(390, y + 11, item.unit);
      s.text(480, y + 11, priceText(item.price), { align: 'right' });
      s.text(572, y + 11, money(item.amount), { align: 'right' });
      y += 30;
    }
    s.text(480, y + 14, 'TOTAL', { bold: true, align: 'right' });
    s.text(572, y + 14, usd(v.total), { bold: true, align: 'right' });
    const truth = truthOf(v, ['supplierTaxId', 'supplierEmail', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = v.items.map((i) => ({ description: i.description, quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),

  layout('telecom-no-heads', { pools, goods: 'software', taxRate: 0, items: [3, 5], terms: 20, number: (r) => r.digits(10) }, (s, v, r) => {
    const fees = [['Federal Universal Service Fund', 412], ['Regulatory Recovery Fee', 249]] as const;
    const extra = fees.reduce((total, [, amount]) => total + amount, 0);
    const w: Invoice = { ...v, total: v.subtotal + extra };
    s.text(40, 52, v.supplier.name, { size: 20, bold: true, color: '#0a5aa8' });
    const rows: [string, string][] = [['Bill date', dateText(v.date, 'Mon d, yyyy')], ['Account number', `${r.digits(3)}-${r.digits(6)}`], ['Invoice number', v.number], ['Amount due', usd(w.total)], ['Due date', dateText(v.due, 'Mon d, yyyy')]];
    rows.forEach(([label, value], i) => {
      s.text(400, 46 + i * 13, `${label}:`);
      s.text(572, 46 + i * 13, value, { align: 'right', bold: true });
    });
    stack(s, 60, 120, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    s.text(40, 190, `Service from ${dateText(v.date, 'mm/dd/yyyy')} to ${dateText(day(v, 30), 'mm/dd/yyyy')}`);
    s.text(40, 215, 'Monthly charges', { bold: true, size: 11 });
    let y = 232;
    for (const item of v.items) {
      s.text(40, y, item.description);
      s.text(572, y, usd(item.amount), { align: 'right' });
      y += 14;
    }
    s.text(40, y, 'Total monthly charges', { bold: true });
    s.text(572, y, usd(v.subtotal), { bold: true, align: 'right' });
    y += 24;
    s.text(40, y, 'Taxes, fees and surcharges', { bold: true, size: 11 });
    y += 16;
    for (const [name, amount] of fees) {
      s.text(40, y, name);
      s.text(572, y, usd(amount), { align: 'right' });
      y += 14;
    }
    s.text(40, y + 10, 'Total amount due', { bold: true, size: 11 });
    s.text(572, y + 10, usd(w.total), { bold: true, align: 'right', size: 11 });
    s.text(40, 720, `Questions about your bill? Visit ${v.supplier.web} or call ${v.supplier.phone}.`, { size: 8 });
    const truth = truthOf(w, ['supplierTaxId', 'supplierEmail', 'orderNumber', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber', 'quantity', 'unitPrice']);
    return truth;
  }),

  layout('accounting-dollars', { pools, goods: 'services', taxRate: 7, items: [3, 6], face: 'serif', number: (r) => `${r.digits(5)}` }, (s, v) => {
    s.text(40, 56, v.supplier.name, { size: 16, bold: true });
    stack(s, 40, 72, [...address(v.supplier), `Phone: ${v.supplier.phone}`, `EIN: ${v.supplier.taxId}`], { size: 10 });
    s.text(430, 56, 'INVOICE', { size: 18, bold: true });
    stack(s, 430, 76, [`NO. ${v.number}`, `DATE: ${dateText(v.date, 'Month d, yyyy')}`, `P.O. ${v.order}`], { size: 10 });
    s.text(40, 145, 'TO', { bold: true });
    stack(s, 70, 145, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    const y = table(s, 205, [
      { head: 'QUANTITY', x: 40, w: 66, align: 'center', value: (i) => String(i.quantity) },
      { head: 'DESCRIPTION', x: 106, w: 266, headAlign: 'center', value: (i) => i.description },
      { head: 'UNIT PRICE', x: 372, w: 90, align: 'right', headAlign: 'center', value: (i) => priceText(i.price) },
      { head: 'TOTAL', x: 462, w: 110, align: 'right', headAlign: 'center', value: (i) => money(i.amount) },
    ], v.items, { size: 10, grid: true });
    // The dollar sign stands at the left of its box, far from the number.
    let at = y + 16;
    for (const [label, amount] of [['SUBTOTAL', v.subtotal], ['SALES TAX', v.tax], ['SHIPPING & HANDLING', 0], ['TOTAL DUE', v.total]] as const) {
      s.text(456, at, label, { align: 'right', size: 9 });
      s.text(466, at, '$', { size: 10 });
      s.text(570, at, amount ? money(amount) : '-', { size: 10, align: 'right' });
      at += 16;
    }
    s.text(306, 700, 'THANK YOU FOR YOUR BUSINESS!', { align: 'center', bold: true });
    return ['supplierEmail', 'dueDate', 'freight', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('discount-column', { pools, goods: 'industrial', taxRate: 6.25, freight: [20, 60], number: (r) => `${r.digits(3)}${r.pick(['A', 'B', 'K'])}${r.digits(4)}` }, (s, v, r) => {
    const items = v.items.map((i) => {
      const off = r.pick([0, 10, 15, 20]);
      return { ...i, off, amount: cents(i.quantity * i.price * (1 - off / 100)) };
    });
    const subtotal = sum(items);
    const tax = Math.round((subtotal * v.taxRate) / 100);
    const w: Invoice = { ...v, items, subtotal, tax, total: subtotal + tax + v.freight };
    s.text(572, 50, w.supplier.name, { size: 14, bold: true, align: 'right' });
    stack(s, 572, 63, [...address(w.supplier), w.supplier.phone, w.supplier.web], { align: 'right' });
    s.text(40, 50, 'Invoice', { size: 20 });
    const grid: [string, string][] = [['Invoice', w.number], ['Dated', dateText(w.date, 'dd Mon yy')], ['Your order', w.order], ['Due by', dateText(w.due, 'dd Mon yy')]];
    grid.forEach(([label, value], i) => {
      s.text(40, 74 + i * 13, label, { color: '#666666' });
      s.text(110, 74 + i * 13, value);
    });
    s.text(40, 145, 'Bill to / Ship to', { bold: true });
    stack(s, 40, 158, [w.buyer.name, ...address(w.buyer)]);
    const y = table(s, 205, [
      { head: 'Stock no.', x: 40, w: 66, value: (i) => i.code },
      { head: 'Description', x: 106, w: 200, value: (i) => i.description },
      { head: 'Qty', x: 306, w: 44, align: 'right', value: (i) => `${i.quantity}` },
      { head: 'U/M', x: 356, w: 30, value: (i) => (i.unit === 'C' ? 'EA' : i.unit) },
      { head: 'List price', x: 386, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Disc %', x: 446, w: 44, align: 'right', value: (_, i) => (items[i]!.off ? String(items[i]!.off) : '') },
      { head: 'Extension', x: 490, w: 82, align: 'right', value: (i) => money(i.amount) },
    ], items, { zebra: '#f3f3ee', head: { rules: true } });
    totals(s, y + 22, 420, 570, [['Total merchandise', money(subtotal)], ['Outbound freight', money(w.freight)], ['MA sales tax', money(tax)], ['Total invoice', usd(w.total), true]]);
    return truthOf(w, ['supplierTaxId', 'supplierEmail', 'taxRate', 'routingNumber', 'accountNumber']);
  }),

  layout('rental-rates', { pools, goods: 'building', taxRate: 7.4, items: [2, 5], number: (r) => `${r.digits(6)}-000${r.int(1, 4)}` }, (s, v) => {
    const waiver = Math.round(v.subtotal * 0.12);
    const w: Invoice = { ...v, tax: Math.round((v.subtotal * v.taxRate) / 100), total: 0 };
    w.total = w.subtotal + waiver + w.tax;
    s.text(40, 50, v.supplier.name.toUpperCase(), { size: 16, bold: true });
    s.text(40, 63, `${address(v.supplier).join('  ')}  ${v.supplier.phone}`);
    s.text(572, 50, 'RENTAL INVOICE', { size: 13, bold: true, align: 'right' });
    const left: [string, string][] = [['Invoice #', w.number], ['Invoice date', dateText(w.date, 'mm/dd/yyyy')], ['Contract #', w.customer], ['Date out', `${dateText(day(w, -14), 'mm/dd/yyyy')} 7:30 AM`], ['Date in', `${dateText(day(w, -1), 'mm/dd/yyyy')} 4:15 PM`], ['PO #', w.order]];
    left.forEach(([label, value], i) => {
      s.box(380, 72 + i * 14, 80, 14, { stroke: '#000000' });
      s.box(460, 72 + i * 14, 112, 14, { stroke: '#000000' });
      s.text(384, 82 + i * 14, label, { size: 8 });
      s.text(464, 82 + i * 14, value, { size: 8 });
    });
    s.text(40, 90, 'Customer', { bold: true });
    stack(s, 40, 103, [w.buyer.name, ...address(w.buyer)]);
    const y = table(s, 175, [
      { head: 'Qty', x: 40, w: 34, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Equipment', x: 84, w: 216, value: (i) => i.description },
      { head: 'Min', x: 300, w: 50, align: 'right', value: (i) => (i.price * 0.1).toFixed(2) },
      { head: 'Day', x: 350, w: 50, align: 'right', value: (i) => (i.price * 0.25).toFixed(2) },
      { head: 'Week', x: 400, w: 50, align: 'right', value: (i) => (i.price * 0.6).toFixed(2) },
      { head: 'Rate', x: 450, w: 50, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 500, w: 72, align: 'right', value: (i) => money(i.amount) },
    ], w.items, { rules: true });
    totals(s, y + 20, 420, 570, [['Rental total', money(w.subtotal)], ['Damage waiver', money(waiver)], ['Tax', money(w.tax)], ['Invoice total', usd(w.total), true], ['Amount paid', '0.00'], ['Balance due', usd(w.total), true]]);
    return truthOf(w, ['supplierTaxId', 'supplierEmail', 'dueDate', 'freight', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber']);
  }),

  layout('freight-in-list', { pools, goods: 'industrial', taxRate: 0, items: [3, 6], number: (r) => `${r.digits(6)}`, order: (r) => `${r.pick(['Verbal', 'Jim'])} ${r.digits(4)}` }, (s, v, r) => {
    const freight = r.int(1500, 9000);
    const w: Invoice = { ...v, total: v.subtotal + freight, freight };
    stack(s, 40, 46, [v.supplier.name, ...address(v.supplier), `Ph. ${v.supplier.phone}`], { size: 11, leading: 14 });
    s.text(420, 46, 'Invoice No.', { bold: true });
    s.text(420, 60, w.number, { size: 12 });
    s.text(500, 46, 'Invoice Date', { bold: true });
    s.text(500, 60, dateText(w.date, 'm/d/yyyy'), { size: 12 });
    s.text(420, 78, 'Customer No.', { bold: true });
    s.text(420, 92, w.customer);
    s.text(500, 78, 'Salesperson', { bold: true });
    s.text(500, 92, 'KRL');
    s.text(40, 120, 'Sold to:');
    stack(s, 84, 120, [w.buyer.name, ...address(w.buyer)], { size: 10 });
    const rows = [...w.items, { code: 'FRT', description: 'Freight, prepaid and added', unit: '', quantity: 1, price: freight / 100, amount: freight }];
    const y = table(s, 175, [
      { head: 'Quantity', x: 40, w: 54, align: 'right', value: (i) => (i.code === 'FRT' ? '' : `${i.quantity} ${i.unit}`) },
      { head: 'Description', x: 104, w: 288, value: (i) => (i.code === 'FRT' ? i.description : `${i.code}  ${i.description}`) },
      { head: 'Unit Price', x: 392, w: 80, align: 'right', value: (i) => (i.code === 'FRT' ? '' : priceText(i.price)) },
      { head: 'Amount', x: 472, w: 100, align: 'right', value: (i) => money(i.amount) },
    ], rows, { grid: true });
    s.text(470, y + 20, 'Pay this amount', { bold: true, align: 'right' });
    s.text(570, y + 20, usd(w.total), { bold: true, align: 'right' });
    const truth = truthOf(w, ['supplierTaxId', 'supplierEmail', 'dueDate', 'orderNumber', 'subtotal', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = w.items.map((i) => ({ description: `${i.code} ${i.description}`, quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),

  layout('credit-trailing', { pools, goods: 'food', taxRate: 5, credit: true, items: [1, 4], face: 'mono', number: (r) => r.digits(7) }, (s, v) => {
    const t = (n: number) => money(n, { negative: 'trailing' });
    stack(s, 36, 46, [v.supplier.name.toUpperCase(), ...address(v.supplier).map((l) => l.toUpperCase())]);
    stack(s, 360, 46, ['*** CREDIT MEMO ***', `DOCUMENT NO: ${v.number}`, `DOC DATE:    ${dateText(v.date, 'mm/dd/yyyy')}`, `REF INVOICE: ${Number(v.number) - 412}`, `CUSTOMER PO: ${v.order}`]);
    s.text(36, 110, 'BILL TO:');
    stack(s, 92, 110, [v.buyer.name.toUpperCase(), ...address(v.buyer).map((l) => l.toUpperCase())]);
    const y = table(s, 165, [
      { head: 'PRODUCT', x: 36, w: 60, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 96, w: 226, value: (i) => i.description.toUpperCase() },
      { head: 'QTY', x: 322, w: 60, align: 'right', value: (i) => `${-i.quantity}-` },
      { head: 'PRICE', x: 382, w: 76, align: 'right', value: (i) => priceText(i.price) },
      { head: 'EXTENDED', x: 458, w: 108, align: 'right', value: (i) => t(i.amount) },
    ], v.items, { head: { rules: true, bold: false } });
    totals(s, y + 24, 340, 564, [['MDSE TOTAL', t(v.subtotal)], ['TAX', t(v.tax)], ['CREDIT TOTAL', t(v.total)]]);
    return ['supplierTaxId', 'supplierEmail', 'supplierPhone', 'dueDate', 'freight', 'taxRate', 'routingNumber', 'accountNumber'];
  }),

  layout('quantity-only', { pools, goods: 'medical', taxRate: 6, items: [2, 5], number: (r) => `L-${r.digits(5)}` }, (s, v) => {
    s.text(306, 50, v.supplier.name, { size: 17, bold: true, align: 'center', color: '#225522' });
    s.text(306, 64, `${address(v.supplier).join(' | ')} | ${v.supplier.phone} | ${v.supplier.email}`, { size: 8.5, align: 'center' });
    s.text(40, 100, 'Invoice date', { size: 8 });
    s.text(40, 112, dateText(v.date, 'Month d, yyyy'), { bold: true });
    s.text(180, 100, 'Invoice no.', { size: 8 });
    s.text(180, 112, v.number, { bold: true });
    s.text(300, 100, 'Purchase order', { size: 8 });
    s.text(300, 112, v.order, { bold: true });
    s.text(430, 100, 'Due', { size: 8 });
    s.text(430, 112, dateText(v.due, 'Month d, yyyy'), { bold: true });
    s.text(40, 140, 'Client', { size: 8 });
    stack(s, 40, 152, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 200, [
      { head: 'Test / service', x: 40, w: 330, value: (i) => i.description },
      { head: 'Count', x: 370, w: 70, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Charges', x: 440, w: 132, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { rules: true, gap: 10 });
    totals(s, y + 22, 380, 570, [['Total charges', usd(v.subtotal)], ['Tax (6%)', usd(v.tax)], ['Total', usd(v.total), true]]);
    return ['supplierTaxId', 'freight', 'routingNumber', 'accountNumber', 'itemNumber', 'unitPrice'];
  }),

  layout('two-tax-lines-freight-taxed', { pools, goods: 'office', taxRate: 7, taxOnFreight: true, freight: [20, 80], size: [612, 1008], number: (r) => `W${r.digits(7)}` }, (s, v) => {
    s.text(40, 54, v.supplier.name, { size: 15, bold: true });
    stack(s, 40, 68, [...address(v.supplier), v.supplier.phone]);
    s.text(40, 130, 'REMIT TO', { size: 8, bold: true });
    stack(s, 40, 142, [v.supplier.name, 'PO Box 4410', `${v.supplier.city}, ${v.supplier.state} ${v.supplier.zip}`]);
    s.text(240, 130, 'BILL TO', { size: 8, bold: true });
    stack(s, 240, 142, [v.buyer.name, ...address(v.buyer)]);
    const rows: [string, string][] = [['INVOICE', v.number], ['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy')], ['DUE DATE', dateText(v.due, 'mm/dd/yyyy')], ['PURCHASE ORDER NO.', v.order]];
    rows.forEach(([label, value], i) => {
      s.text(400, 60 + i * 14, label, { size: 8, bold: true });
      s.text(572, 60 + i * 14, value, { align: 'right' });
    });
    const y = table(s, 200, [
      { head: 'Qty', x: 40, w: 36, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit', x: 82, w: 34, value: (i) => i.unit },
      { head: 'Item', x: 116, w: 62, value: (i) => i.code },
      { head: 'Description', x: 178, w: 222, value: (i) => i.description },
      { head: 'Tax', x: 400, w: 24, align: 'center', value: () => 'Y' },
      { head: 'Price', x: 424, w: 62, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Ext Price', x: 486, w: 86, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { fill: '#dddddd' } });
    const state = Math.round(((v.subtotal + v.freight) * 5.5) / 100);
    totals(s, y + 24, 400, 570, [['Merchandise subtotal', money(v.subtotal)], ['Shipping', money(v.freight)], ['State tax 5.5%', money(state)], ['City tax 1.5%', money(v.tax - state)], ['INVOICE TOTAL', usd(v.total), true]]);
    return ['supplierTaxId', 'supplierEmail', 'routingNumber', 'accountNumber'];
  }),
];
