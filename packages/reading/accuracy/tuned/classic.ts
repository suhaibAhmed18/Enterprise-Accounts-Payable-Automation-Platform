import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, priceText, truthOf } from '../kit/invoice.js';
import { layout } from '../kit/layout.js';
import { pools } from './pools.js';

const usd = (n: number) => money(n, { sign: '$' });

export const classic = [
  layout('bookkeeping-desktop', { pools, taxRate: 6, face: 'sans' }, (s, v) => {
    s.text(40, 52, v.supplier.name, { size: 14, bold: true });
    stack(s, 40, 66, [...address(v.supplier), v.supplier.phone, v.supplier.email]);
    s.text(572, 56, 'Invoice', { size: 22, bold: true, align: 'right' });
    s.box(440, 70, 66, 18, { stroke: '#000000' });
    s.box(506, 70, 66, 18, { stroke: '#000000' });
    s.box(440, 88, 66, 20, { stroke: '#000000' });
    s.box(506, 88, 66, 20, { stroke: '#000000' });
    s.text(473, 82, 'Date', { align: 'center' });
    s.text(539, 82, 'Invoice #', { align: 'center' });
    s.text(473, 102, dateText(v.date, 'm/d/yyyy'), { align: 'center' });
    s.text(539, 102, v.number, { align: 'center' });
    s.box(40, 140, 230, 84, { stroke: '#000000' });
    s.box(342, 140, 230, 84, { stroke: '#000000' });
    s.rule(40, 156, 270, 156);
    s.rule(342, 156, 572, 156);
    s.text(45, 152, 'Bill To');
    s.text(347, 152, 'Ship To');
    stack(s, 45, 170, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    stack(s, 347, 170, [v.shipTo.name, ...address(v.shipTo)], { size: 10 });
    const heads = ['P.O. Number', 'Terms', 'Due Date', 'Ship Via'];
    const values = [v.order, v.terms, dateText(v.due, 'm/d/yyyy'), 'UPS Ground'];
    heads.forEach((head, i) => {
      s.box(40 + i * 133, 240, 133, 16, { stroke: '#000000' });
      s.box(40 + i * 133, 256, 133, 18, { stroke: '#000000' });
      s.text(106 + i * 133, 251, head, { align: 'center' });
      s.text(106 + i * 133, 268, values[i]!, { align: 'center' });
    });
    table(s, 286, [
      { head: 'Quantity', x: 40, w: 60, align: 'right', headAlign: 'center', value: (i) => String(i.quantity) },
      { head: 'Item Code', x: 100, w: 70, headAlign: 'center', value: (i) => i.code },
      { head: 'Description', x: 170, w: 232, headAlign: 'center', value: (i) => i.description },
      { head: 'Price Each', x: 402, w: 80, align: 'right', headAlign: 'center', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 482, w: 90, align: 'right', headAlign: 'center', value: (i) => money(i.amount) },
    ], v.items, { grid: true, head: { bold: false } });
    s.text(40, 690, 'Thank you for your business.');
    totals(s, 690, 402, 566, [
      ['Subtotal', usd(v.subtotal)],
      [`Sales Tax (${v.taxRate.toFixed(1)}%)`, usd(v.tax)],
      ['Total', usd(v.total), true],
    ], { size: 11, grid: 1 });
    return ['supplierTaxId', 'freight', 'routingNumber', 'accountNumber'];
  }),

  layout('bookkeeping-online', { pools, goods: 'services', taxRate: 0, terms: 30, shatter: 'words' }, (s, v) => {
    s.text(40, 50, v.supplier.name, { size: 11, bold: true });
    stack(s, 40, 64, [...address(v.supplier), v.supplier.phone, v.supplier.email, v.supplier.web]);
    s.text(40, 150, 'INVOICE', { size: 18, color: '#2266aa' });
    s.text(40, 175, 'BILL TO', { bold: true });
    stack(s, 40, 188, [v.buyer.name, ...address(v.buyer)]);
    const right = (y: number, label: string, value: string) => {
      s.text(480, y, label, { bold: true, align: 'right' });
      s.text(490, y, value);
    };
    right(175, 'INVOICE #', v.number.replace('INV-', ''));
    right(188, 'DATE', dateText(v.date, 'mm/dd/yyyy'));
    right(201, 'DUE DATE', dateText(v.due, 'mm/dd/yyyy'));
    right(214, 'TERMS', v.terms);
    const y = table(s, 250, [
      { head: 'DATE', x: 40, w: 70, value: (_, i) => dateText(new Date(v.date.getTime() - (9 - i) * 86400000), 'mm/dd/yyyy') },
      { head: 'ACTIVITY', x: 110, w: 120, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 230, w: 170, value: (i) => i.description },
      { head: 'QTY', x: 400, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: 'RATE', x: 440, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'AMOUNT', x: 500, w: 72, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { fill: '#dde8f3', color: '#2266aa', bold: false }, gap: 9 });
    s.rule(40, y + 6, 572, y + 6, 0.5, '#aaaaaa');
    s.text(380, y + 26, 'BALANCE DUE');
    s.text(572, y + 27, usd(v.total), { size: 14, bold: true, align: 'right' });
    const truth = truthOf(v, ['supplierTaxId', 'orderNumber', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber']);
    truth.fields.number = v.number.replace('INV-', '');
    return truth;
  }),

  layout('label-above-value', { pools, goods: 'services', taxRate: 8.25, number: (r) => `000${r.digits(4)}` }, (s, v) => {
    s.text(46, 60, v.supplier.name, { size: 20, bold: true, color: '#333333' });
    stack(s, 566, 48, [v.supplier.phone, v.supplier.email, ...address(v.supplier)], { align: 'right', color: '#555555' });
    const cell = (x: number, y: number, label: string, lines: string[], size = 10) => {
      s.text(x, y, label, { size: 8, color: '#888888' });
      stack(s, x, y + 14, lines, { size });
    };
    cell(46, 140, 'Billed To', [v.buyer.name, ...address(v.buyer)]);
    cell(230, 140, 'Date of Issue', [dateText(v.date, 'mm/dd/yyyy')]);
    cell(230, 178, 'Due Date', [dateText(v.due, 'mm/dd/yyyy')]);
    cell(340, 140, 'Invoice Number', [v.number]);
    cell(340, 178, 'Reference', [v.order]);
    s.text(566, 140, 'Amount Due (USD)', { size: 8, color: '#888888', align: 'right' });
    s.text(566, 164, usd(v.total), { size: 22, align: 'right' });
    s.rule(46, 225, 566, 225, 3, '#3a7d5d');
    const y = table(s, 236, [
      { head: 'Description', x: 46, w: 280, value: (i) => i.description },
      { head: 'Rate', x: 326, w: 80, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Qty', x: 406, w: 60, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Line Total', x: 466, w: 100, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { rules: true, gap: 12, head: { color: '#3a7d5d', bold: false } });
    totals(s, y + 24, 400, 564, [
      ['Subtotal', money(v.subtotal)],
      [`Tax (${v.taxRate}%)`, money(v.tax)],
      ['Total', money(v.total)],
      ['Amount Paid', '0.00'],
      ['Amount Due (USD)', usd(v.total), true],
    ]);
    return ['supplierTaxId', 'freight', 'routingNumber', 'accountNumber', 'itemNumber', 'orderNumber'];
  }),

  layout('card-processor', { pools, goods: 'software', taxRate: 0, terms: 30, number: (r) => `${r.pick(['A1F9', '7C0D', 'E4B2'])}${r.digits(4)}-000${r.int(1, 9)}` }, (s, v) => {
    s.text(40, 60, 'Invoice', { size: 20, bold: true });
    s.text(572, 60, v.supplier.name, { size: 13, bold: true, align: 'right', color: '#777777' });
    const pair = (y: number, label: string, value: string, bold = false) => {
      s.text(40, y, label, { bold });
      s.text(130, y, value, { bold });
    };
    pair(85, 'Invoice number', v.number, true);
    pair(99, 'Date of issue', dateText(v.date, 'Month d, yyyy'));
    pair(113, 'Date due', dateText(v.due, 'Month d, yyyy'));
    s.text(40, 145, v.supplier.name, { bold: true });
    stack(s, 40, 158, [...address(v.supplier), 'United States', v.supplier.email]);
    s.text(300, 145, 'Bill to', { bold: true });
    stack(s, 300, 158, [v.buyer.name, ...address(v.buyer), 'United States', v.buyer.email]);
    s.text(40, 240, `${usd(v.total)} USD due ${dateText(v.due, 'Month d, yyyy')}`, { size: 15, bold: true });
    const y = table(s, 270, [
      { head: 'Description', x: 40, w: 290, value: (i) => i.description },
      { head: 'Qty', x: 330, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit price', x: 380, w: 90, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Amount', x: 470, w: 102, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { head: { bold: false, size: 8 }, gap: 10 });
    s.rule(300, y + 4, 572, y + 4, 0.4, '#bbbbbb');
    totals(s, y + 20, 300, 570, [
      ['Subtotal', usd(v.subtotal)],
      ['Total', usd(v.total)],
      ['Amount due', `${usd(v.total)} USD`, true],
    ]);
    s.text(40, 760, `${v.number} · ${usd(v.total)} USD due ${dateText(v.due, 'Month d, yyyy')}`, { size: 7.5, color: '#777777' });
    s.text(572, 760, 'Page 1 of 1', { size: 7.5, align: 'right', color: '#777777' });
    return ['supplierTaxId', 'supplierPhone', 'orderNumber', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('catalog-distributor', { pools, goods: 'industrial', taxRate: 7, freight: [12, 90], number: (r) => r.digits(10), order: (r) => r.digits(7) }, (s, v) => {
    s.text(40, 50, v.supplier.name.toUpperCase(), { size: 15, bold: true, color: '#aa1122' });
    s.text(40, 62, `${address(v.supplier).join(', ')}`, { size: 8 });
    s.text(40, 72, `Federal ID ${v.supplier.taxId}   Phone ${v.supplier.phone}`, { size: 8 });
    s.text(572, 48, 'ORIGINAL INVOICE', { size: 12, bold: true, align: 'right' });
    const rows: [string, string][] = [
      ['ACCOUNT NUMBER', v.customer],
      ['INVOICE NUMBER', v.number],
      ['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy')],
      ['DUE DATE', dateText(v.due, 'mm/dd/yyyy')],
      ['AMOUNT DUE', usd(v.total)],
    ];
    rows.forEach(([label, value], i) => {
      s.box(380, 60 + i * 15, 100, 15, { stroke: '#888888', fill: '#eeeeee' });
      s.box(480, 60 + i * 15, 92, 15, { stroke: '#888888' });
      s.text(384, 70 + i * 15, label, { size: 8 });
      s.text(568, 70 + i * 15, value, { size: 8, align: 'right' });
    });
    s.text(40, 160, 'BILL TO', { size: 7, bold: true });
    stack(s, 40, 172, [v.buyer.name.toUpperCase(), ...address(v.buyer).map((l) => l.toUpperCase())]);
    s.text(240, 160, 'SHIP TO', { size: 7, bold: true });
    stack(s, 240, 172, [v.shipTo.name.toUpperCase(), ...address(v.shipTo).map((l) => l.toUpperCase())]);
    s.text(40, 225, `PO NUMBER: ${v.order}`, { bold: true });
    s.text(240, 225, 'ORDERED BY: J. WHITAKER');
    s.text(400, 225, 'DELIVERY NO: 6544102287');
    const y = table(s, 238, [
      { head: 'LINE', x: 40, w: 30, value: (_, i) => String(i + 1) },
      { head: 'ITEM #', x: 70, w: 60, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 130, w: 230, value: (i) => i.description.toUpperCase() },
      { head: 'QTY', x: 360, w: 45, align: 'right', value: (i) => String(i.quantity) },
      { head: 'U/M', x: 405, w: 30, align: 'center', value: (i) => i.unit },
      { head: 'UNIT PRICE', x: 435, w: 65, align: 'right', value: (i) => priceText(i.price) },
      { head: 'TOTAL', x: 500, w: 72, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { size: 8, head: { rules: true } });
    totals(s, Math.max(y + 24, 560), 410, 570, [
      ['INVOICE SUB TOTAL', money(v.subtotal)],
      ['SHIPPING CHARGES', money(v.freight)],
      ['TAX', money(v.tax)],
      ['AMOUNT DUE', usd(v.total), true],
    ]);
    s.rule(40, 680, 572, 680, 0.5);
    s.text(40, 694, 'PLEASE DETACH THIS PORTION AND RETURN WITH YOUR PAYMENT', { size: 7 });
    s.text(40, 712, 'REMIT TO:', { bold: true, size: 8 });
    stack(s, 92, 712, [v.supplier.name.toUpperCase(), 'DEPT 4471', 'PO BOX 77304', 'DETROIT, MI 48277']);
    const truth = truthOf(v, ['supplierEmail', 'taxRate', 'routingNumber', 'accountNumber']);
    return truth;
  }),

  layout('ordered-shipped-backordered', { pools, goods: 'industrial', taxRate: 6.25, freight: [18, 140], order: (r) => `${r.digits(5)}-MW` }, (s, v) => {
    s.text(306, 46, v.supplier.name, { size: 16, bold: true, align: 'center', face: 'serif' });
    s.text(306, 59, `${address(v.supplier).join(' · ')}`, { align: 'center' });
    s.text(306, 71, `Tel ${v.supplier.phone}  Fax ${v.supplier.fax}`, { align: 'center' });
    s.text(306, 96, 'INVOICE', { size: 14, bold: true, align: 'center' });
    s.text(40, 120, 'SOLD TO:', { bold: true });
    stack(s, 95, 120, [v.buyer.name, ...address(v.buyer)]);
    s.text(320, 120, 'SHIP TO:', { bold: true });
    stack(s, 375, 120, [v.shipTo.name, ...address(v.shipTo)]);
    const heads: [string, string, number][] = [
      ['INVOICE NO.', v.number, 90], ['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy'), 90], ['CUSTOMER P.O.', v.order, 100],
      ['CUST NO.', v.customer, 70], ['SHIP DATE', dateText(new Date(v.date.getTime() - 86400000), 'mm/dd/yyyy'), 82], ['TERMS', v.terms, 100],
    ];
    let x = 40;
    for (const [head, value, w] of heads) {
      s.box(x, 170, w, 14, { fill: '#dddddd', stroke: '#000000' });
      s.box(x, 184, w, 16, { stroke: '#000000' });
      s.text(x + w / 2, 180, head, { size: 7.5, bold: true, align: 'center' });
      s.text(x + w / 2, 195, value, { align: 'center' });
      x += w;
    }
    const y = table(s, 212, [
      { head: ['QTY', 'ORD'], x: 40, w: 40, align: 'right', value: (i) => String(i.quantity + (i.quantity > 20 ? 5 : 0)) },
      { head: ['QTY', 'SHIP'], x: 80, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: ['QTY', 'B/O'], x: 120, w: 36, align: 'right', value: (i) => (i.quantity > 20 ? '5' : '0') },
      { head: 'PART NO.', x: 160, w: 66, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 226, w: 186, value: (i) => i.description },
      { head: ['UNIT', 'PRICE'], x: 412, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'UM', x: 472, w: 30, align: 'center', value: (i) => (i.unit === 'C' ? 'EA' : i.unit) },
      { head: 'EXTENSION', x: 502, w: 70, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { rules: true, size: 8 } });
    totals(s, Math.max(y + 30, 620), 430, 570, [
      ['MERCHANDISE', money(v.subtotal)],
      ['FREIGHT', money(v.freight)],
      [`SALES TAX ${v.taxRate}%`, money(v.tax)],
      ['INVOICE TOTAL', usd(v.total), true],
    ], { size: 9 });
    s.text(40, 720, 'All claims must be made within 10 days of receipt of goods. Returns need approval. A service charge of 1.5% per month applies to past due accounts.', { size: 6.5 });
    return ['supplierTaxId', 'supplierEmail', 'dueDate', 'routingNumber', 'accountNumber'];
  }),

  layout('service-ticket', { pools, goods: 'services', taxRate: 7.5, face: 'serif', wholeUnits: false }, (s, v, r) => {
    s.text(40, 54, v.supplier.name, { size: 18, bold: true });
    s.text(40, 68, `${address(v.supplier).join(', ')} | ${v.supplier.phone} | License #HV-${r.digits(5)}`, { size: 8.5 });
    s.rule(40, 76, 572, 76, 2);
    s.text(400, 98, 'Invoice:', { bold: true, size: 11 });
    s.text(470, 98, v.number, { size: 11 });
    s.text(400, 113, 'Invoice date:', { bold: true });
    s.text(470, 113, dateText(v.date, 'Mon d, yyyy'));
    s.text(400, 127, 'Payment due:', { bold: true });
    s.text(470, 127, dateText(v.due, 'Mon d, yyyy'));
    s.text(400, 141, 'Work order:', { bold: true });
    s.text(470, 141, `WO-${r.digits(5)}`);
    s.text(40, 98, 'Customer', { bold: true });
    stack(s, 40, 111, [v.buyer.name, ...address(v.buyer)]);
    s.text(220, 98, 'Service location', { bold: true });
    stack(s, 220, 111, [`${v.buyer.name} Annex`, ...address(v.shipTo)]);
    s.text(40, 168, 'Technician: R. Alvarez. Arrived 8:10 AM, left 2:45 PM. Replaced worn parts and tested the unit under load.', { italic: true });
    const y = table(s, 182, [
      { head: 'Service performed', x: 40, w: 300, value: (i) => i.description },
      { head: 'Hours / Qty', x: 340, w: 70, align: 'right', value: (i) => i.quantity.toFixed(2) },
      { head: 'Rate', x: 410, w: 70, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Charge', x: 480, w: 92, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { size: 10, rules: true, gap: 8 });
    totals(s, y + 26, 410, 570, [
      ['Labor and parts', usd(v.subtotal)],
      [`Sales tax @ ${v.taxRate}%`, usd(v.tax)],
      ['Total due', usd(v.total), true],
    ], { size: 11 });
    return ['supplierTaxId', 'supplierEmail', 'orderNumber', 'freight', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('law-firm', { pools, goods: 'services', taxRate: 0, face: 'serif', terms: 30, number: (r) => r.digits(6), wholeUnits: false }, (s, v, r) => {
    s.text(306, 60, v.supplier.name.toUpperCase(), { size: 16, align: 'center' });
    s.text(306, 74, 'ATTORNEYS AT LAW', { size: 8, align: 'center' });
    s.text(306, 86, `${address(v.supplier).join(', ')}  ${v.supplier.phone}`, { size: 8, align: 'center' });
    s.text(306, 97, `Tax I.D. No. ${v.supplier.taxId}`, { size: 8, align: 'center' });
    s.text(60, 140, dateText(v.date, 'Month d, yyyy'), { size: 11 });
    stack(s, 60, 170, [v.buyer.name, 'Attn: Accounts Payable', ...address(v.buyer)], { size: 11 });
    s.text(360, 170, `Invoice No. ${v.number}`, { size: 11 });
    s.text(360, 184, `Client-Matter: ${r.digits(5)}-0003`, { size: 11 });
    s.text(60, 240, 'RE: General corporate matters', { size: 11, bold: true });
    s.text(60, 260, 'For professional services rendered through the date of this invoice:', { size: 11 });
    const y = table(s, 276, [
      { head: 'Services', x: 60, w: 280, value: (i) => i.description },
      { head: 'Hours', x: 340, w: 60, align: 'right', value: (i) => i.quantity.toFixed(2) },
      { head: 'Rate', x: 400, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 460, w: 92, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { size: 10.5, gap: 8 });
    s.rule(460, y + 4, 552, y + 4);
    s.text(60, y + 22, 'TOTAL DUE THIS INVOICE', { size: 11, bold: true });
    s.text(550, y + 22, usd(v.total), { size: 11, bold: true, align: 'right' });
    s.text(60, y + 50, `Payment is due by ${dateText(v.due, 'Month d, yyyy')}. Please include the invoice number with your payment.`, { size: 10 });
    return ['supplierEmail', 'orderNumber', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('credit-memo-parens', { pools, goods: 'office', taxRate: 6.5, credit: true, items: [1, 3], number: (r) => `CM-${r.digits(5)}` }, (s, v, r) => {
    s.text(40, 54, v.supplier.name, { size: 15, bold: true });
    stack(s, 40, 68, [...address(v.supplier), `Phone: ${v.supplier.phone}`, `Email: ${v.supplier.email}`]);
    s.text(572, 54, 'CREDIT MEMO', { size: 18, bold: true, align: 'right' });
    const row = (y: number, label: string, value: string) => {
      s.text(470, y, label, { align: 'right' });
      s.text(572, y, value, { align: 'right' });
    };
    row(76, 'Credit memo no.:', v.number);
    row(89, 'Date:', dateText(v.date, 'mm/dd/yyyy'));
    row(102, 'Original invoice:', `INV-${r.digits(5)}`);
    row(115, 'Customer PO:', v.order);
    s.text(40, 150, 'Credit to:', { bold: true });
    stack(s, 40, 163, [v.buyer.name, ...address(v.buyer)]);
    const paren = (n: number) => money(n, { negative: 'parens', sign: '$' });
    const y = table(s, 215, [
      { head: 'Item', x: 40, w: 70, value: (i) => i.code },
      { head: 'Description', x: 110, w: 240, value: (i) => i.description },
      { head: 'Qty', x: 350, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit price', x: 400, w: 76, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Amount', x: 476, w: 96, align: 'right', value: (i) => paren(i.amount) },
    ], v.items, { head: { fill: '#333333', color: '#ffffff' } });
    totals(s, y + 24, 400, 570, [
      ['Subtotal', paren(v.subtotal)],
      [`Tax ${v.taxRate}%`, paren(v.tax)],
      ['Total credit', paren(v.total), true],
    ]);
    return ['supplierTaxId', 'dueDate', 'freight', 'routingNumber', 'accountNumber'];
  }),

  layout('credit-memo-positive', { pools, goods: 'industrial', taxRate: 6, credit: true, items: [1, 3], number: (r) => `C${r.digits(6)}` }, (s, v, r) => {
    const flip = (n: number) => money(-n);
    s.text(572, 50, 'CREDIT NOTE', { size: 16, bold: true, align: 'right' });
    s.text(40, 50, v.supplier.name, { size: 13, bold: true });
    stack(s, 40, 63, [...address(v.supplier), v.supplier.phone]);
    stack(s, 400, 72, [`Credit note number: ${v.number}`, `Credit date: ${dateText(v.date, 'Mon d, yyyy')}`, `Applies to invoice: ${r.digits(6)}`]);
    s.text(40, 130, 'Customer:', { bold: true });
    stack(s, 92, 130, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 185, [
      { head: 'Part', x: 40, w: 70, value: (i) => i.code },
      { head: 'Description', x: 110, w: 240, value: (i) => i.description },
      { head: 'Returned', x: 350, w: 60, align: 'right', value: (i) => String(-i.quantity) },
      { head: 'Price', x: 410, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Credit', x: 480, w: 92, align: 'right', value: (i) => flip(i.amount) },
    ], v.items, { head: { rules: true } });
    totals(s, y + 24, 420, 570, [
      ['Subtotal', flip(v.subtotal)],
      ['Sales tax', flip(v.tax)],
      ['Total credit', `$${flip(v.total)}`, true],
    ]);
    return ['supplierTaxId', 'supplierEmail', 'dueDate', 'orderNumber', 'freight', 'taxRate', 'routingNumber', 'accountNumber'];
  }),

  layout('freight-bill', { pools, goods: 'freight', taxRate: 0, items: [2, 4], terms: 15, number: (r) => `${r.digits(3)}-${r.digits(6)}`, order: (r) => `${r.digits(8)}` }, (s, v, r) => {
    s.text(40, 48, v.supplier.name, { size: 15, bold: true });
    stack(s, 40, 62, [...address(v.supplier), `P: ${v.supplier.phone}   F: ${v.supplier.fax}`, v.supplier.email]);
    s.text(572, 48, 'FREIGHT INVOICE', { size: 14, bold: true, align: 'right' });
    const cells: [string, string][] = [['Freight bill number', v.number], ['Bill date', dateText(v.date, 'mm/dd/yyyy')], ['PRO number', r.digits(9)], ['Pickup date', dateText(new Date(v.date.getTime() - 4 * 86400000), 'mm/dd/yyyy')]];
    cells.forEach(([label, value], i) => {
      s.box(330 + (i % 2) * 121, 62 + Math.floor(i / 2) * 32, 121, 32, { stroke: '#000000' });
      s.text(334 + (i % 2) * 121, 72 + Math.floor(i / 2) * 32, label, { size: 7 });
      s.text(334 + (i % 2) * 121, 87 + Math.floor(i / 2) * 32, value, { size: 10, bold: true });
    });
    const party = (x: number, label: string, name: string, lines: string[]) => {
      s.box(x, 140, 177, 70, { stroke: '#000000' });
      s.text(x + 4, 150, label, { size: 7, bold: true });
      stack(s, x + 4, 163, [name, ...lines]);
    };
    party(40, 'SHIPPER', `${r.pick(['Apex Castings', 'Delta Plastics', 'Union Forge'])} Inc`, address(v.shipTo));
    party(217, 'CONSIGNEE', v.buyer.name, address(v.shipTo));
    party(394, 'BILL TO', v.buyer.name, address(v.buyer));
    s.text(40, 226, `Customer PO: ${v.order}      Pieces: 4      Weight: 2,310 lb      Class: 70`);
    const y = table(s, 240, [
      { head: 'Charge description', x: 40, w: 340, value: (i) => i.description },
      { head: 'Units', x: 380, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Rate', x: 430, w: 62, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Charge', x: 492, w: 80, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { grid: true });
    s.text(430, y + 22, 'Please pay', { bold: true });
    s.text(570, y + 22, usd(v.total), { bold: true, align: 'right' });
    s.text(40, y + 22, `Terms ${v.terms}. Due ${dateText(v.due, 'mm/dd/yyyy')}.`);
    return ['supplierTaxId', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('dot-matrix', { pools, goods: 'building', taxRate: 7.25, freight: [35, 120], discount: 2, face: 'mono', number: (r) => r.digits(7), order: (r) => `${r.int(1, 9)}${r.digits(5)}`, items: [4, 9] }, (s, v) => {
    const t = (x: number, y: number, text: string, align: 'left' | 'right' = 'left') => s.text(x, y, text, { size: 9, align });
    t(36, 46, v.supplier.name.toUpperCase());
    t(36, 57, address(v.supplier)[0]!.toUpperCase());
    t(36, 68, address(v.supplier)[1]!.toUpperCase());
    t(36, 79, `PHONE ${v.supplier.phone}`);
    t(380, 46, 'I N V O I C E');
    t(380, 62, `INV NO:   ${v.number}`);
    t(380, 73, `INV DATE: ${dateText(v.date, 'mm/dd/yyyy')}`);
    t(380, 84, `CUST NO:  ${v.customer}`);
    t(380, 95, 'PAGE:     1');
    t(36, 120, 'SOLD TO');
    stack(s, 36, 131, [v.buyer.name.toUpperCase(), ...address(v.buyer).map((l) => l.toUpperCase())], { size: 9 });
    t(320, 120, 'SHIP TO');
    stack(s, 320, 131, [v.shipTo.name.toUpperCase(), ...address(v.shipTo).map((l) => l.toUpperCase())], { size: 9 });
    t(36, 184, `CUST PO: ${v.order}   TERMS: ${v.terms.toUpperCase()}   DUE: ${dateText(v.due, 'mm/dd/yyyy')}   SLSMN: 14`);
    const y = table(s, 196, [
      { head: 'ITEM', x: 36, w: 66, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 102, w: 214, value: (i) => i.description.toUpperCase() },
      { head: 'QTY', x: 316, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'UM', x: 370, w: 30, value: (i) => i.unit },
      { head: 'PRICE', x: 400, w: 74, align: 'right', value: (i) => i.price.toFixed(3) },
      { head: 'AMOUNT', x: 474, w: 92, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { size: 9, head: { bold: false, rules: true } });
    totals(s, Math.max(y + 20, 600), 370, 564, [
      ['SUB-TOTAL', money(v.subtotal)],
      ['DISCOUNT', money(-v.discount, { negative: 'trailing' })],
      ['FREIGHT', money(v.freight)],
      ['SALES TAX', money(v.tax)],
      ['TOTAL', money(v.total)],
    ], { size: 9 });
    return ['supplierTaxId', 'supplierEmail', 'taxRate', 'routingNumber', 'accountNumber'];
  }),
];
