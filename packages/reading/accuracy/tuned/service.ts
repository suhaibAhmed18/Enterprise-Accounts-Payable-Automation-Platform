import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, plain, priceText, truthOf, type Invoice } from '../kit/invoice.js';
import { layout } from '../kit/layout.js';
import { pools } from './pools.js';

const usd = (n: number) => money(n, { sign: '$' });
const day = (v: Invoice, days: number) => new Date(v.date.getTime() + days * 86400000);

export const service = [
  layout('hosting-no-quantity', { pools, goods: 'software', taxRate: 0, items: [2, 5], terms: 14, number: (r) => r.digits(7) }, (s, v) => {
    s.text(50, 60, v.supplier.name, { size: 18, bold: true });
    s.text(50, 90, `Invoice #${v.number}`, { size: 15 });
    stack(s, 50, 108, [`Invoice Date: ${dateText(v.date, 'mm/dd/yyyy')}`, `Due Date: ${dateText(v.due, 'mm/dd/yyyy')}`]);
    s.text(50, 150, 'Invoiced To', { bold: true });
    stack(s, 50, 163, [v.buyer.name, ...address(v.buyer), 'United States']);
    s.text(350, 150, 'Pay To', { bold: true });
    stack(s, 350, 163, [v.supplier.name, ...address(v.supplier), v.supplier.email]);
    const y = table(s, 230, [
      { head: 'Description', x: 50, w: 400, align: 'left', headAlign: 'center', value: (i) => `${i.description} (${dateText(v.date, 'mm/dd/yyyy')} - ${dateText(day(v, 29), 'mm/dd/yyyy')})` },
      { head: 'Amount', x: 450, w: 112, align: 'center', value: (i) => `${usd(i.amount)} USD` },
    ], v.items, { grid: true, head: { fill: '#eeeeee' } });
    s.box(50, y, 400, 16, { fill: '#f4f4f4', stroke: '#555555' });
    s.box(450, y, 112, 16, { stroke: '#555555' });
    s.text(446, y + 11, 'Sub Total', { bold: true, align: 'right' });
    s.text(506, y + 11, `${usd(v.subtotal)} USD`, { align: 'center' });
    s.box(50, y + 16, 400, 16, { fill: '#f4f4f4', stroke: '#555555' });
    s.box(450, y + 16, 112, 16, { stroke: '#555555' });
    s.text(446, y + 27, 'Total', { bold: true, align: 'right' });
    s.text(506, y + 27, `${usd(v.total)} USD`, { align: 'center' });
    const truth = truthOf(v, ['supplierTaxId', 'supplierPhone', 'orderNumber', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber', 'quantity', 'unitPrice']);
    return truth;
  }),

  layout('utility-bill', { pools, goods: 'services', taxRate: 4.5, items: [3, 4], terms: 21, number: (r) => `${r.digits(3)} ${r.digits(4)}`.replace(' ', '-') }, (s, v, r) => {
    const before = r.int(20000, 90000);
    s.text(40, 50, v.supplier.name, { size: 16, bold: true, color: '#006644' });
    s.text(40, 64, `Questions? Call ${v.supplier.phone} or visit ${v.supplier.web}`, { size: 8 });
    const rows: [string, string][] = [['Account number', `${r.digits(4)}-${r.digits(5)}`], ['Statement date', dateText(v.date, 'Mon d, yyyy')], ['Bill number', v.number], ['Due date', dateText(v.due, 'Mon d, yyyy')], ['Total amount due', usd(v.total)]];
    s.box(360, 36, 212, 88, { fill: '#e7f2ed' });
    rows.forEach(([label, value], i) => {
      s.text(368, 52 + i * 15, label);
      s.text(564, 52 + i * 15, value, { bold: true, align: 'right' });
    });
    stack(s, 40, 100, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    s.text(40, 165, 'Account summary', { bold: true, size: 11 });
    totals(s, 182, 40, 300, [['Previous balance', usd(before)], [`Payment received ${dateText(day(v, -12), 'Mon d, yyyy')}`, usd(-before)], ['Current charges', usd(v.total)], ['Total amount due', usd(v.total), true]]);
    s.text(40, 270, 'Detail of current charges', { bold: true, size: 11 });
    const y = table(s, 280, [
      { head: 'Description', x: 40, w: 300, value: (i) => i.description },
      { head: 'Usage', x: 340, w: 60, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Rate', x: 400, w: 70, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Amount', x: 470, w: 102, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { rules: true });
    totals(s, y + 20, 360, 570, [['Subtotal', usd(v.subtotal)], ['State and local taxes', usd(v.tax)], ['Total current charges', usd(v.total), true]]);
    return ['supplierTaxId', 'supplierEmail', 'orderNumber', 'freight', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('contractor-letter', { pools, goods: 'services', taxRate: 0, face: 'serif', items: [1, 3], number: (r) => String(r.int(100, 999)) }, (s, v) => {
    stack(s, 70, 70, [v.supplier.name, ...address(v.supplier), v.supplier.phone, v.supplier.email], { size: 11, leading: 15 });
    s.text(70, 170, `Invoice ${v.number}`, { size: 16, bold: true });
    s.text(70, 190, `Date: ${dateText(v.date, 'Month d, yyyy')}`, { size: 11 });
    s.text(70, 220, 'To:', { size: 11 });
    stack(s, 95, 220, [v.buyer.name, ...address(v.buyer)], { size: 11, leading: 15 });
    let y = 300;
    for (const item of v.items) {
      s.text(70, y, item.description, { size: 11 });
      s.text(540, y, usd(item.amount), { size: 11, align: 'right' });
      y += 22;
    }
    s.rule(430, y - 8, 540, y - 8);
    s.text(430, y + 10, 'Total', { size: 12, bold: true });
    s.text(540, y + 10, usd(v.total), { size: 12, bold: true, align: 'right' });
    s.text(70, y + 60, 'Please make checks payable to:', { size: 11 });
    s.text(70, y + 75, v.supplier.name, { size: 11 });
    return ['supplierTaxId', 'dueDate', 'orderNumber', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber', 'quantity', 'unitPrice'];
  }),

  layout('staffing-hours', { pools, goods: 'services', taxRate: 0, wholeUnits: false, terms: 30, number: (r) => `${r.digits(5)}A` }, (s, v, r) => {
    const people = ['Maria Santos', 'Devon Clarke', 'Priya Nair', 'Tom Becker', 'Aisha Grant', 'Luis Ortega', 'Karen Wu'];
    s.text(40, 50, v.supplier.name, { size: 15, bold: true });
    stack(s, 40, 64, [...address(v.supplier), `Fed ID: ${v.supplier.taxId}`, `Phone: ${v.supplier.phone}`]);
    s.text(572, 50, 'INVOICE', { size: 15, bold: true, align: 'right' });
    const label = (y: number, name: string, value: string) => {
      s.text(480, y, name, { align: 'right', bold: true });
      s.text(488, y, value);
    };
    label(70, 'Invoice No:', v.number);
    label(83, 'Invoice Date:', dateText(v.date, 'mm/dd/yyyy'));
    label(96, 'Week Ending:', dateText(day(v, -3), 'mm/dd/yyyy'));
    label(109, 'PO No:', v.order);
    s.text(40, 130, 'Client:', { bold: true });
    stack(s, 40, 143, [v.buyer.name, 'Attn: Human Resources', ...address(v.buyer)]);
    const y = table(s, 200, [
      { head: 'Employee', x: 40, w: 90, value: (_, i) => people[i % 7]! },
      { head: 'Week Ending', x: 130, w: 70, value: () => dateText(day(v, -3), 'mm/dd/yyyy') },
      { head: 'Description', x: 200, w: 180, value: (i) => i.description },
      { head: 'Hours', x: 380, w: 50, align: 'right', value: (i) => i.quantity.toFixed(2) },
      { head: 'Bill Rate', x: 430, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 490, w: 82, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { rules: true });
    const hours = v.items.reduce((sum, i) => sum + i.quantity, 0);
    s.text(40, y + 18, 'Total Hours', { bold: true });
    s.text(428, y + 18, hours.toFixed(2), { bold: true, align: 'right' });
    s.text(400, y + 38, 'Invoice Total:', { bold: true });
    s.text(570, y + 38, usd(v.total), { bold: true, align: 'right' });
    s.text(40, 690, 'ACH payments', { bold: true });
    s.text(40, 703, `${v.bank.name}   ABA # ${v.bank.routing}   Acct # ${v.bank.account}`);
    void r;
    return ['supplierEmail', 'dueDate', 'subtotal', 'freight', 'tax', 'taxRate', 'itemNumber'];
  }),

  layout('wire-and-remit', { pools, goods: 'software', taxRate: 8, items: [2, 4], order: (r) => `REQ-${r.digits(4)}-${r.digits(2)}`, number: (r) => `QDS-${r.int(2024, 2026)}-${r.digits(4)}` }, (s, v) => {
    s.text(40, 56, v.supplier.name, { size: 20, bold: true, color: '#5b2a86' });
    s.text(40, 72, 'Invoice', { size: 12, color: '#5b2a86' });
    const col = (x: number, title: string, lines: string[]) => {
      s.text(x, 104, title, { size: 8, bold: true, color: '#5b2a86' });
      stack(s, x, 117, lines);
    };
    col(40, 'FROM', [v.supplier.name, ...address(v.supplier), v.supplier.phone, v.supplier.email]);
    col(220, 'BILL TO', [v.buyer.name, ...address(v.buyer)]);
    col(400, 'DETAILS', [`Invoice no: ${v.number}`, `Issued: ${dateText(v.date, 'Mon d, yyyy')}`, `Due: ${dateText(v.due, 'Mon d, yyyy')}`, `PO: ${v.order}`]);
    const y = table(s, 200, [
      { head: 'Item', x: 40, w: 270, value: (i) => i.description },
      { head: 'Qty', x: 310, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Rate', x: 360, w: 90, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Total', x: 450, w: 122, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { rules: true, gap: 12, head: { color: '#5b2a86' } });
    totals(s, y + 22, 400, 570, [['Subtotal', usd(v.subtotal)], ['Tax (8%)', usd(v.tax)], ['Total due', usd(v.total), true]], { size: 10 });
    s.text(40, 640, 'Remittance information', { bold: true });
    const wire: [string, string][] = [['Beneficiary', v.supplier.name], ['Bank name', v.bank.name], ['ABA routing number', v.bank.routing], ['Account number', v.bank.account], ['Reference', v.number]];
    wire.forEach(([label, value], i) => {
      s.text(40, 655 + i * 13, label);
      s.text(160, 655 + i * 13, value);
    });
    return ['supplierTaxId', 'freight', 'itemNumber'];
  }),

  layout('deposit-balance', { pools, goods: 'services', taxRate: 6, items: [2, 5] }, (s, v) => {
    const deposit = Math.round(v.total * 0.3);
    s.text(40, 52, v.supplier.name, { size: 16, bold: true });
    stack(s, 40, 66, [...address(v.supplier), v.supplier.phone, v.supplier.email]);
    s.text(400, 52, 'INVOICE', { size: 16, bold: true });
    const row = (y: number, label: string, value: string) => {
      s.text(400, y, label);
      s.text(480, y, value, { bold: true });
    };
    row(72, 'Number:', v.number);
    row(85, 'Date:', dateText(v.date, 'm/d/yyyy'));
    row(98, 'Payment due:', dateText(v.due, 'm/d/yyyy'));
    s.text(40, 135, 'Prepared for:', { bold: true });
    stack(s, 40, 148, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 200, [
      { head: 'Work performed', x: 40, w: 280, value: (i) => i.description },
      { head: 'Units', x: 320, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Price', x: 370, w: 90, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Amount', x: 460, w: 112, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { grid: true });
    totals(s, y + 24, 400, 570, [['Subtotal', usd(v.subtotal)], ['Sales tax (6%)', usd(v.tax)], ['Total', usd(v.total), true], ['Less deposit', usd(-deposit)], ['Balance due', usd(v.total - deposit), true]]);
    return ['supplierTaxId', 'orderNumber', 'freight', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('long-descriptions', { pools, goods: 'services', taxRate: 5, items: [2, 4], shatter: 'letters' }, (s, v) => {
    const extra = [
      'including removal of old parts, cleaning of the work area, and a test run with the plant manager present on site',
      'performed after hours at the request of the customer, with two technicians and one apprentice, as agreed by phone',
      'for the north and south buildings',
    ];
    const text = (i: { description: string }, n: number) => `${i.description} ${extra[n % 3]}`;
    s.text(572, 50, v.supplier.name, { size: 15, bold: true, align: 'right' });
    stack(s, 572, 64, [...address(v.supplier), v.supplier.phone, v.supplier.email], { align: 'right' });
    s.text(40, 50, 'INVOICE', { size: 15, bold: true });
    stack(s, 40, 70, [`Invoice # ${v.number}`, `Date ${dateText(v.date, 'mm/dd/yyyy')}`, `PO # ${v.order}`]);
    s.text(40, 125, 'Bill to', { bold: true });
    stack(s, 40, 138, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 190, [
      { head: 'Qty', x: 40, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Description', x: 90, w: 320, value: text },
      { head: 'Unit price', x: 410, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Total', x: 480, w: 92, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { rules: true }, gap: 9 });
    totals(s, y + 20, 400, 570, [['Sub-total', usd(v.subtotal)], ['Sales tax 5%', usd(v.tax)], ['Total', usd(v.total), true]]);
    const truth = truthOf(v, ['supplierTaxId', 'dueDate', 'freight', 'routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = v.items.map((i, n) => ({ description: text(i, n), quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),

  layout('receipt-roll', { pools, size: [290, 620], goods: 'office', taxRate: 8.25, face: 'mono', items: [2, 5], number: (r) => r.digits(6) }, (s, v) => {
    s.text(145, 36, v.supplier.name, { size: 10, bold: true, align: 'center' });
    s.text(145, 48, address(v.supplier)[0]!, { size: 8, align: 'center' });
    s.text(145, 58, address(v.supplier)[1]!, { size: 8, align: 'center' });
    s.text(145, 68, v.supplier.phone, { size: 8, align: 'center' });
    s.text(20, 90, `Invoice #: ${v.number}`, { size: 8 });
    s.text(20, 101, `Date: ${dateText(v.date, 'mm/dd/yyyy')} 10:42 AM`, { size: 8 });
    s.text(20, 112, `Customer: ${v.buyer.name}`, { size: 8 });
    let y = 134;
    for (const item of v.items) {
      s.text(20, y, item.description.slice(0, 34), { size: 8 });
      s.text(28, y + 10, `${item.quantity} @ ${priceText(item.price)}`, { size: 8 });
      s.text(270, y + 10, money(item.amount), { size: 8, align: 'right' });
      y += 24;
    }
    totals(s, y + 10, 120, 270, [['SUBTOTAL', money(v.subtotal)], ['TAX 8.25%', money(v.tax)], ['TOTAL', usd(v.total), true]], { size: 8 });
    const truth = truthOf(v, ['supplierTaxId', 'supplierEmail', 'dueDate', 'orderNumber', 'freight', 'routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = v.items.map((i) => ({ description: i.description.slice(0, 34), quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),

  layout('two-page-terms', { pools, goods: 'services', taxRate: 7, items: [3, 6], face: 'serif' }, (s, v) => {
    s.text(306, 54, v.supplier.name, { size: 18, align: 'center' });
    s.text(306, 70, `${address(v.supplier).join(', ')} · ${v.supplier.phone} · ${v.supplier.email}`, { size: 8.5, align: 'center' });
    s.rule(60, 80, 552, 80);
    s.text(60, 100, `INVOICE NO. ${v.number}`, { size: 11, bold: true });
    s.text(552, 100, `INVOICE DATE ${dateText(v.date, 'Month d, yyyy').toUpperCase()}`, { size: 11, align: 'right' });
    s.text(60, 125, 'CUSTOMER', { size: 8 });
    stack(s, 60, 138, [v.buyer.name, ...address(v.buyer)], { size: 10.5 });
    s.text(330, 125, 'PURCHASE ORDER', { size: 8 });
    s.text(330, 138, v.order, { size: 10.5 });
    s.text(450, 125, 'PAYMENT DUE', { size: 8 });
    s.text(450, 138, dateText(v.due, 'mm/dd/yyyy'), { size: 10.5 });
    const y = table(s, 190, [
      { head: 'SERVICE', x: 60, w: 260, value: (i) => i.description },
      { head: 'HOURS', x: 320, w: 60, align: 'right', value: (i) => String(i.quantity) },
      { head: 'RATE', x: 380, w: 70, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'AMOUNT', x: 450, w: 102, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { size: 10.5, head: { rules: true, size: 8 }, gap: 8 });
    totals(s, y + 24, 380, 550, [['Subtotal', usd(v.subtotal)], ['Tax (7%)', usd(v.tax)], ['TOTAL', usd(v.total), true]], { size: 11 });
    s.nextPage();
    s.text(60, 60, 'Terms and conditions', { size: 13, bold: true });
    let from = 84;
    for (const text of ['1. Payment. The total amount is due on the payment date shown on the invoice. Overdue amounts carry interest of 1.5% per month.', '2. Cancellation. Work cancelled less than 48 hours before the agreed date is charged at $150.00 per visit.', '3. Liability. Our liability is limited to the amount of this invoice and never exceeds $10,000.00 for all claims together.', '4. Disputes. Questions about an invoice must reach us in writing within 15 days of the invoice date.']) {
      from = s.wrap(60, from, text, 490, { size: 10 }) + 8;
    }
    return ['supplierTaxId', 'freight', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('no-head-list', { pools, goods: 'services', taxRate: 6.35, items: [2, 5], number: (r) => `${r.digits(4)}` }, (s, v) => {
    s.text(60, 64, v.supplier.name.toUpperCase(), { size: 14, bold: true });
    stack(s, 60, 78, [...address(v.supplier), `Ph: ${v.supplier.phone}`]);
    stack(s, 420, 64, [`BILL # ${v.number}`, `BILL DATE ${dateText(v.date, 'm/d/yyyy')}`, `DUE BY ${dateText(v.due, 'm/d/yyyy')}`], { size: 10, leading: 15 });
    s.text(60, 135, 'BILL TO', { size: 8 });
    stack(s, 60, 148, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    let y = 210;
    for (const item of v.items) {
      s.text(60, y, item.description, { size: 10 });
      s.text(360, y, String(item.quantity), { size: 10, align: 'right' });
      s.text(450, y, priceText(item.price), { size: 10, align: 'right' });
      s.text(550, y, money(item.amount), { size: 10, align: 'right' });
      y += 18;
    }
    totals(s, y + 14, 370, 550, [['Subtotal', money(v.subtotal)], ['CT sales tax 6.35%', money(v.tax)], ['Please pay this amount', usd(v.total), true]], { size: 10 });
    return ['supplierTaxId', 'supplierEmail', 'orderNumber', 'freight', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('whole-dollars', { pools, goods: 'services', taxRate: 0, items: [2, 4], number: (r) => `${r.int(2024, 2026)}-0${r.digits(2)}` }, (s, v) => {
    const items = v.items.map((i) => ({ ...i, quantity: 1, amount: Math.round(i.amount / 10000) * 10000 + 10000 })).map((i) => ({ ...i, price: i.amount / 100 }));
    const total = items.reduce((sum, i) => sum + i.amount, 0);
    const w: Invoice = { ...v, items, subtotal: total, total };
    const whole = (n: number) => `$${(n / 100).toLocaleString('en-US')}`;
    s.text(60, 70, w.supplier.name, { size: 24, color: '#d2452d' });
    s.text(60, 86, `${w.supplier.email}  /  ${w.supplier.phone}`, { color: '#777777' });
    const col = (x: number, label: string, lines: string[]) => {
      s.text(x, 130, label, { size: 8, color: '#d2452d' });
      stack(s, x, 144, lines, { size: 10 });
    };
    col(60, 'Client', [w.buyer.name, ...address(w.buyer)]);
    col(300, 'Invoice number', [w.number]);
    col(390, 'Issued on', [dateText(w.date, 'Mon d, yyyy')]);
    col(480, 'Payment due by', [dateText(w.due, 'Mon d, yyyy')]);
    const y = table(s, 220, [
      { head: 'Service', x: 60, w: 380, value: (i) => i.description },
      { head: 'Price', x: 440, w: 112, align: 'right', value: (i) => whole(i.amount) },
    ], items, { size: 10.5, rules: true, gap: 14, head: { color: '#d2452d', bold: false, size: 8 } });
    s.text(440, y + 34, 'Total', { size: 12 });
    s.text(550, y + 34, whole(total), { size: 16, bold: true, align: 'right' });
    return truthOf(w, ['supplierTaxId', 'orderNumber', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber', 'quantity', 'unitPrice']);
  }),
];
