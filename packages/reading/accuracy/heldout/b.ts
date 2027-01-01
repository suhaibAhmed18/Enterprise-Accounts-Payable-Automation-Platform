import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, plain, priceText } from '../kit/invoice.js';
import { layout, type Layout } from '../kit/layout.js';
import type { Sheet } from '../kit/sheet.js';
import { cells, count, daysAfter, dots, letters, noBank, pairs, paren, place, relist, shout, totalUp, truth } from './parts.js';
import { pools } from './pools.js';

export const second: Layout[] = [
  layout('h09', { pools, goods: 'staffing', items: [3, 9], terms: 15, number: (r) => `${r.int(100, 999)}${r.digits(4)}`, order: (r) => `${r.int(4500, 4509)}${r.digits(6)}`, shatter: 'words' }, (s, v, r) => {
    relist(v, () => ({ quantity: r.chance(0.5) ? 40 : r.int(60, 184) / 4 }));
    const navy = '#1d3557';
    s.text(40, 52, v.supplier.name, { size: 17, bold: true, color: navy });
    s.text(40, 66, `${v.supplier.street} | ${place(v.supplier)} | ${dots(v.supplier.phone)}`, { size: 8.5 });
    const grid: [string, string][] = [['INVOICE NUMBER', v.number], ['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy')], ['PAYMENT DUE', dateText(v.due, 'mm/dd/yyyy')], ['CLIENT PO', v.order], ['CLIENT ID', v.customer]];
    s.rule(40, 82, 572, 82, 1, navy);
    grid.forEach(([label, value], i) => {
      s.text(40 + i * 108, 97, label, { size: 7, color: '#777777' });
      s.text(40 + i * 108, 111, value, { size: 10.5, bold: true });
    });
    s.rule(40, 121, 572, 121, 1, navy);
    s.text(40, 142, 'Client', { size: 7.5, color: '#777777' });
    stack(s, 40, 155, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    s.text(364, 142, 'Worksite', { size: 7.5, color: '#777777' });
    stack(s, 364, 155, [v.shipTo.street, place(v.shipTo)], { size: 10 });
    const week = daysAfter(v.date, -((v.date.getUTCDay() + 7) % 7 || 7));
    const y = table(s, 200, [
      { head: 'Week Ending', x: 40, w: 80, value: () => dateText(week, 'mm/dd/yyyy') },
      { head: 'Position / Employee', x: 120, w: 232, value: (item) => item.description },
      { head: 'Hours', x: 352, w: 60, align: 'right', value: (item) => count(item.quantity, 2) },
      { head: 'Bill Rate', x: 412, w: 70, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 482, w: 90, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9, gap: 7, head: { fill: navy, color: '#ffffff' }, zebra: '#f1f4f8' });
    s.text(122, y + 18, `Total hours ${count(v.items.reduce((sum, item) => sum + item.quantity, 0), 2)}`, { size: 9 });
    s.text(480, y + 18, 'Invoice Total', { size: 11, bold: true, align: 'right' });
    s.text(570, y + 18, money(v.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    s.box(40, 640, 532, 70, { stroke: navy });
    s.text(50, 656, 'Pay by ACH', { size: 9, bold: true, color: navy });
    pairs(s, 50, 130, 670, [['Bank', v.bank.name], ['Routing', v.bank.routing], ['Account', v.bank.account]], { size: 9, leading: 13 });
    stack(s, 320, 656, ['Send remittance advice to', v.supplier.email, `Federal Tax ID ${v.supplier.taxId}`], { size: 9 });
    return truth(v, ['subtotal', 'tax', 'taxRate', 'freight', 'itemNumber']);
  }),

  layout('h10', { pools, goods: 'medical', items: [18, 27], freight: [14, 85], number: (r) => `9${r.digits(7)}`, order: (r) => `${letters(r, 2)}${r.digits(6)}` }, (s, v, r) => {
    const teal = '#00707a';
    let page = 0;
    const ours = `SO-${r.digits(7)}`;
    const top = (sheet: Sheet) => {
      page++;
      sheet.text(576, 48, v.supplier.name, { size: 15, bold: true, color: teal, align: 'right' });
      sheet.text(576, 61, `${v.supplier.street}, ${place(v.supplier)}`, { size: 8, align: 'right' });
      sheet.text(576, 72, `Tel: ${v.supplier.phone}   Fax: ${v.supplier.fax}   ${v.supplier.email}`, { size: 8, align: 'right' });
      sheet.text(36, 50, 'Invoice', { size: 20, color: teal });
      sheet.text(36, 70, `No. ${v.number}     Page ${page}`, { size: 10 });
      sheet.rule(36, 82, 576, 82, 1, teal);
      return 96;
    };
    top(s);
    s.text(36, 100, 'BILL TO', { size: 7.5, bold: true, color: teal });
    stack(s, 36, 112, [v.buyer.name, ...address(v.buyer), `Phone ${v.buyer.phone}`], { size: 9 });
    s.text(220, 100, 'SHIP TO', { size: 7.5, bold: true, color: teal });
    stack(s, 220, 112, [v.shipTo.name, 'Receiving Dock', ...address(v.shipTo)], { size: 9 });
    pairs(s, 410, 500, 100, [['Invoice Date:', dateText(v.date, 'dd-Mon-yyyy')], ['Due Date:', dateText(v.due, 'dd-Mon-yyyy')], ['P.O. Number:', v.order], ['Sales Order:', ours], ['Ship Date:', dateText(daysAfter(v.date, -2), 'dd-Mon-yyyy')]], { size: 8.5, leading: 12 });
    const lots = v.items.map(() => `Lot ${r.int(23, 26)}${letters(r, 1)}${r.digits(4)}   Exp ${String(r.int(1, 12)).padStart(2, '0')}/${r.int(2027, 2030)}`);
    let y = table(s, 172, [
      { head: 'Item #', x: 36, w: 56, value: (item) => item.code },
      { head: 'Description', x: 92, w: 224, value: (item) => item.description },
      { head: ['Qty', 'Ord'], x: 316, w: 36, align: 'right', value: (item) => String(item.quantity) },
      { head: ['Qty', 'Ship'], x: 352, w: 36, align: 'right', value: (item) => String(item.quantity) },
      { head: 'UOM', x: 388, w: 36, align: 'center', value: (item) => item.unit },
      { head: 'Price', x: 424, w: 66, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Extended', x: 490, w: 86, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 8.5, leading: 10.5, gap: 5, rules: true, bottom: 740, head: { fill: '#dff0f1', color: teal }, onNextPage: top, below: (_, i) => [lots[i]!] });
    if (y > 660) {
      s.nextPage();
      y = top(s);
    }
    totals(s, y + 20, 424, 574, [['Product Total', money(v.subtotal)], ['Shipping', money(v.freight)], ['Sales Tax', '0.00'], ['Invoice Total', money(v.total, { sign: '$' }), true]], { size: 9 });
    s.wrap(36, y + 20, 'Tax exempt certificate on file. Products may be returned within 30 days with prior authorization. Sterile items are not returnable once opened.', 300, { size: 8 });
    return truth(v, [...noBank, 'taxRate', 'supplierTaxId']);
  }),

  layout('h11', { pools, goods: 'food', items: [28, 44], terms: 15, size: [612, 1008], number: (r) => r.digits(7), order: (r) => r.digits(5), face: 'mono' }, (s, v, r) => {
    const our = shout(v);
    relist(v, () => ({ quantity: r.int(1, 14) }));
    const fuel = r.pick([650, 895, 1250]);
    totalUp(v, { fees: fuel });
    s.text(306, 44, v.supplier.name, { size: 13, bold: true, align: 'center' });
    s.text(306, 57, `${v.supplier.street}  ${place(v.supplier)}`, { size: 8, align: 'center' });
    s.text(306, 67, `ORDER DESK ${v.supplier.phone}`, { size: 8, align: 'center' });
    stack(s, 40, 96, ['SOLD', 'TO'], { size: 8 });
    stack(s, 74, 96, [v.buyer.name, ...address(v.buyer), v.buyer.phone], { size: 8.5 });
    stack(s, 320, 96, ['SHIP', 'TO'], { size: 8 });
    stack(s, 354, 96, [v.shipTo.name, ...address(v.shipTo)], { size: 8.5 });
    cells(s, 36, 152, [[70, 'INVOICE NO', v.number], [80, 'INV DATE', dateText(v.date, 'mm/dd/yyyy')], [70, 'CUST NO', r.digits(6)], [70, 'CUST PO', v.order], [60, 'ROUTE', `${r.int(10, 69)}-${r.int(1, 30)}`], [50, 'SLSM', r.digits(3)], [60, 'TERMS', v.terms.toUpperCase()], [80, 'PAY BY', dateText(v.due, 'mm/dd/yyyy')]], { size: 8, headSize: 7, body: 15 });
    const y = table(s, 192, [
      { head: 'QTY', x: 36, w: 34, align: 'right', value: (item) => String(item.quantity) },
      { head: 'UM', x: 74, w: 24, value: () => 'CS' },
      { head: 'ITEM', x: 98, w: 44, value: (item) => item.code },
      { head: 'PACK', x: 142, w: 66, value: (item) => item.unit },
      { head: 'DESCRIPTION', x: 208, w: 212, value: (item) => item.description },
      { head: 'TX', x: 420, w: 20, value: () => 'N' },
      { head: 'PRICE', x: 440, w: 60, align: 'right', value: (item) => priceText(item.price) },
      { head: 'EXTENSION', x: 500, w: 76, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 8, leading: 10, gap: 3.5, head: { rules: true } });
    const foot = Math.max(y + 24, 800);
    s.rule(36, foot - 14, 576, foot - 14);
    s.text(36, foot, `TOTAL CASES ${v.items.reduce((sum, item) => sum + item.quantity, 0)}`, { size: 8.5 });
    s.wrap(36, foot + 16, 'THE PERISHABLE AGRICULTURAL COMMODITIES LISTED ON THIS INVOICE ARE SOLD SUBJECT TO THE STATUTORY TRUST. CHECK YOUR ORDER BEFORE THE DRIVER LEAVES.', 290, { size: 7 });
    totals(s, foot, 390, 574, [['SUB TOTAL', money(v.subtotal)], ['FUEL SURCHARGE', money(fuel)], ['INVOICE TOTAL', money(v.total), true]], { size: 8.5, leading: 15 });
    s.text(36, foot + 76, 'X_______________________________  CUSTOMER SIGNATURE', { size: 8 });
    return truth(v, [...noBank, 'tax', 'taxRate', 'freight', 'supplierTaxId', 'supplierEmail'], our);
  }),

  layout('h12', { pools, goods: 'beverage', items: [5, 12], terms: 10, number: (r) => `${r.int(20, 89)}${r.digits(6)}`, shatter: 'letters' }, (s, v, r) => {
    relist(v, (item) => ({ quantity: item.price > 60 ? r.int(1, 6) : r.int(2, 60) }));
    const off = v.items.map(() => r.pick([0, 0, 0, 50, 75, 125]));
    v.items = v.items.map((item, i) => ({ ...item, amount: item.amount - off[i]! * item.quantity }));
    const cases = v.items.reduce((sum, item) => sum + item.quantity, 0);
    const deposit = cases * 120;
    totalUp(v, { fees: deposit });
    const red = '#b3261e';
    stack(s, 44, 60, [v.buyer.name, `Location ${r.int(2, 99)}`, ...address(v.buyer)], { size: 10 });
    s.text(568, 52, v.supplier.name, { size: 13, bold: true, color: red, align: 'right' });
    stack(s, 568, 66, [...address(v.supplier), `Orders ${paren(v.supplier.phone)}`], { size: 8.5, align: 'right' });
    s.box(44, 120, 524, 40, { fill: '#f7e9e7' });
    const head: [string, string][] = [['Invoice', v.number], ['Date', dateText(v.date, 'm/d/yyyy')], ['Due', dateText(v.due, 'm/d/yyyy')], ['Account', r.digits(6)], ['Driver', r.pick(['R. Tamsin', 'L. Oduya', 'K. Breck'])], ['Load', String(r.int(1, 8))]];
    head.forEach(([label, value], i) => {
      s.text(52 + i * 88, 134, label, { size: 8, color: red });
      s.text(52 + i * 88, 150, value, { size: 10 });
    });
    const y = table(s, 178, [
      { head: 'Item', x: 44, w: 44, value: (item) => item.code },
      { head: 'Product', x: 88, w: 180, value: (item) => item.description },
      { head: 'Pack', x: 268, w: 46, value: (item) => item.unit },
      { head: 'Cases', x: 314, w: 46, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Price', x: 360, w: 62, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Disc/Case', x: 422, w: 64, align: 'right', value: (_, i) => (off[i] ? `-${plain(off[i])}` : '') },
      { head: 'Net Amount', x: 486, w: 82, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9, gap: 8, rules: true, head: { color: red } });
    s.text(90, y + 20, `${cases} cases delivered`, { size: 9 });
    totals(s, y + 20, 400, 566, [['Product Total', money(v.subtotal)], ['Container Deposit', money(deposit)], ['Invoice Total', money(v.total, { sign: '$' }), true]], { size: 10 });
    s.text(44, 720, 'Received in good condition: ______________________________', { size: 9 });
    return truth(v, [...noBank, 'orderNumber', 'tax', 'taxRate', 'freight', 'supplierTaxId', 'supplierEmail']);
  }),

  layout('h13', { pools, goods: 'printing', items: [1, 5], taxRate: 6, freight: [18, 140], number: (r) => String(r.int(30100, 69900)), order: (r) => r.pick([r.digits(5), r.digits(6), `MKT-${r.digits(3)}`]), face: 'serif', shatter: 'words' }, (s, v, r) => {
    relist(v, (item) => ({ quantity: item.price < 50 ? r.int(1, 40) * 250 : r.int(1, 5) }));
    s.text(560, 54, v.supplier.name, { size: 19, italic: true, align: 'right', color: '#5b3a1e' });
    stack(s, 560, 69, [`${v.supplier.street}, ${place(v.supplier)}`, `${dots(v.supplier.phone)}  ~  ${v.supplier.web}`], { size: 9.5, align: 'right' });
    s.rule(52, 90, 560, 90, 0.5, '#5b3a1e');
    stack(s, 52, 118, [v.buyer.name, 'Marketing Department', ...address(v.buyer)], { size: 11 });
    pairs(s, 380, 470, 118, [['Invoice', v.number], ['Invoice date', dateText(v.date, 'Mon d, yyyy')], ['Due', dateText(v.due, 'Mon d, yyyy')], ['Customer PO', v.order], ['Job', `J${r.digits(5)}`], ['Sales rep', r.pick(['Colleen', 'Martin', 'Dee'])]], { size: 10.5, leading: 14 });
    const y = table(s, 212, [
      { head: 'Quantity', x: 52, w: 64, align: 'right', value: (item) => count(item.quantity) },
      { head: 'Description', x: 130, w: 330, value: (item) => item.description },
      { head: 'Amount', x: 470, w: 90, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 10.5, gap: 12, head: { rules: true, bold: false } });
    totals(s, y + 24, 400, 558, [['Subtotal', money(v.subtotal)], ['Sales tax', money(v.tax)], ['Shipping', money(v.freight)], ['Total', money(v.total, { sign: '$' }), true]], { size: 11, leading: 17 });
    s.text(52, 690, 'ACH payments', { size: 10, bold: true });
    s.text(52, 704, `${v.bank.name}, routing number ${v.bank.routing}, account number ${v.bank.account}`, { size: 10 });
    s.text(52, 718, 'Overs and unders of 10% are customary in the trade and are billed as delivered.', { size: 9, italic: true });
    return truth(v, ['unitPrice', 'taxRate', 'supplierTaxId', 'supplierEmail', 'itemNumber']);
  }),

  layout('h14', { pools, goods: 'rental', items: [1, 6], freight: [90, 420], number: (r) => `${r.digits(6)}-000${r.int(1, 6)}`, order: (r) => r.pick([`JOB ${r.digits(4)}`, `${r.digits(5)}-R`, r.digits(6)]), shatter: 'words' }, (s, v, r) => {
    relist(v, () => ({ quantity: r.int(1, 4) }));
    const waiver = Math.round(v.subtotal * 0.12);
    const green = Math.round(v.subtotal * 0.015);
    const taxes = totalUp(v, { fees: waiver + green, rates: [5.75, 1.25] });
    const gold = '#f2b705';
    s.box(0, 0, 612, 10, { fill: gold });
    s.text(36, 42, v.supplier.name, { size: 15, bold: true });
    stack(s, 36, 56, [`${v.supplier.street}, ${place(v.supplier)}`, `Branch phone ${v.supplier.phone}`], { size: 8.5 });
    s.text(576, 44, 'RENTAL INVOICE', { size: 15, bold: true, align: 'right' });
    s.text(576, 58, `Contract ${r.digits(6)}`, { size: 9, align: 'right' });
    s.box(36, 84, 262, 76, { stroke: '#999999' });
    s.text(42, 96, 'Bill To:', { size: 8, bold: true });
    stack(s, 42, 110, [v.buyer.name, ...address(v.buyer), `Ph ${v.buyer.phone}`], { size: 9 });
    s.box(314, 84, 262, 76, { stroke: '#999999' });
    s.text(320, 96, 'Jobsite:', { size: 8, bold: true });
    stack(s, 320, 110, [r.pick(['North Parking Structure', 'Warehouse Expansion', 'Plant 3 Roof']), ...address(v.shipTo)], { size: 9 });
    cells(s, 36, 170, [[110, 'Invoice #', v.number], [90, 'Invoice Date', dateText(v.date, 'mm/dd/yyyy')], [90, 'Due Date', dateText(v.due, 'mm/dd/yyyy')], [110, 'PO Number', v.order], [140, 'Ordered By', r.pick(['Marcus Hale', 'Priya Nolan', 'Site Office'])]], { fill: gold, size: 9.5 });
    const outs = v.items.map((item) => daysAfter(v.date, -item.quantity * 7 - r.int(1, 6)));
    const y = table(s, 212, [
      { head: 'Equipment #', x: 36, w: 74, value: (item) => item.code },
      { head: 'Description', x: 110, w: 252, value: (item) => item.description },
      { head: 'Weeks', x: 362, w: 44, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Weekly Rate', x: 406, w: 80, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 486, w: 90, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9, gap: 8, rules: true, head: { rules: true }, below: (item, i) => [`Out ${dateText(outs[i]!, 'mm/dd/yyyy')} 7:30 AM, In ${dateText(daysAfter(outs[i]!, item.quantity * 7), 'mm/dd/yyyy')} 3:00 PM`] });
    totals(s, y + 20, 370, 574, [
      ['Rental Subtotal', money(v.subtotal)], ['Delivery', money(v.freight)], ['Rental Protection Plan 12%', money(waiver)], ['Environmental Fee', money(green)],
      ['State Tax 5.75%', money(taxes[0]!)], ['County Tax 1.25%', money(taxes[1]!)], ['Invoice Total', money(v.total, { sign: '$' }), true],
    ], { size: 9, leading: 14 });
    s.wrap(36, 728, 'Customer is responsible for fuel, tire damage and cleaning. Equipment left on site after the return date is billed at the daily rate until it is called off rent.', 540, { size: 7.5 });
    return truth(v, [...noBank, 'supplierTaxId', 'supplierEmail']);
  }),

  layout('h15', { pools, goods: 'it', items: [2, 7], taxRate: 8.875, freight: [0, 90], order: (r) => `PO${r.digits(7)}`, shatter: 'letters' }, (s, v, r) => {
    v.number = `${letters(r, 2)}-${v.date.getUTCFullYear()}-${r.digits(4)}`;
    const ink = '#14213d';
    s.box(0, 0, 612, 78, { fill: ink });
    s.text(42, 40, v.supplier.name, { size: 18, bold: true, color: '#ffffff' });
    s.text(42, 57, `${v.supplier.street}, ${place(v.supplier)}`, { size: 9, color: '#c9d3e8' });
    s.text(570, 46, 'INVOICE', { size: 22, color: '#fca311', bold: true, align: 'right' });
    stack(s, 42, 108, ['Billed to', v.buyer.name, ...address(v.buyer)], { size: 9.5, leading: 14 });
    stack(s, 232, 108, ['Shipped to', v.shipTo.street, place(v.shipTo)], { size: 9.5, leading: 14 });
    pairs(s, 424, 570, 108, [['Invoice no.', v.number], ['Issued', dateText(v.date, 'Month d, yyyy')], ['Due', dateText(v.due, 'Month d, yyyy')], ['PO', v.order], ['Quote', `Q-${r.digits(5)}`]], { size: 9.5, leading: 14, valueAlign: 'right' });
    const serial = v.items.map((item) => (item.price > 150 && item.unit === 'EA' && !item.code.startsWith('LIC') ? `S/N ${letters(r, 3)}${r.digits(7)}${item.quantity > 1 ? ` and ${item.quantity - 1} more, see packing list` : ''}` : ''));
    const y = table(s, 190, [
      { head: 'Part number', x: 42, w: 92, value: (item) => item.code },
      { head: 'Description', x: 134, w: 246, value: (item) => item.description },
      { head: 'Unit price', x: 380, w: 70, align: 'right', value: (item) => priceText(item.price, '$') },
      { head: 'Qty', x: 450, w: 34, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Line total', x: 484, w: 86, align: 'right', value: (item) => money(item.amount, { sign: '$' }) },
    ], v.items, { size: 9, gap: 10, rules: true, head: { color: '#555555', bold: false }, below: (_, i) => (serial[i] ? [serial[i]] : []) });
    const end = totals(s, y + 24, 390, 568, [['Subtotal', money(v.subtotal, { sign: '$' })], ['Shipping', money(v.freight, { sign: '$' })], ['Sales tax (8.875%)', money(v.tax, { sign: '$' })]], { size: 9.5 });
    s.box(380, end - 8, 190, 24, { fill: '#fca311' });
    s.text(390, end + 8, 'Total', { size: 11, bold: true });
    s.text(562, end + 8, money(v.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    s.text(42, 660, 'Payment details', { size: 10, bold: true });
    pairs(s, 42, 130, 675, [['Bank', v.bank.name], ['ABA routing no.', v.bank.routing], ['Account no.', v.bank.account]], { size: 9 });
    stack(s, 360, 675, [v.supplier.email, paren(v.supplier.phone), `EIN ${v.supplier.taxId}`], { size: 9 });
    return truth(v, []);
  }),

  layout('h16', { pools, goods: 'law', items: [13, 20], number: (r) => String(r.int(40100, 98900)), face: 'serif' }, (s, v, r) => {
    const people = r.shuffled(['Helen Ashcombe', 'David Pruett', 'Karin Lindqvist', 'Tomas Wexcombe', 'Joan Marlow', 'Ellis Garvey']).slice(0, 4).map((name, i) => ({ name, short: name.split(' ').map((w) => w[0]).join(''), rate: [485, 395, 310, 165][i]! }));
    const who = v.items.map(() => r.pick(people));
    relist(v, (_, i) => ({ quantity: r.int(2, 38) / 10, price: who[i]!.rate }));
    const fees = v.subtotal;
    const costs: [string, number][] = [['Filing fee, district court', 40500], ['Court reporter and transcript', r.int(21000, 98000)], ['Overnight delivery', r.int(2200, 6400)]];
    const spent = costs.reduce((sum, [, amount]) => sum + amount, 0);
    v.total = fees + spent;
    const matter = `${r.digits(5)}-${r.digits(3)}`;
    let page = 1;
    s.text(306, 60, v.supplier.name.toUpperCase(), { size: 16, align: 'center' });
    s.text(306, 74, 'Attorneys at Law', { size: 10, italic: true, align: 'center' });
    s.text(306, 88, `${v.supplier.street}, ${place(v.supplier)}`, { size: 10, align: 'center' });
    s.text(306, 101, `Telephone ${paren(v.supplier.phone)}   Facsimile ${paren(v.supplier.fax)}   Tax I.D. No. ${v.supplier.taxId}`, { size: 9, align: 'center' });
    stack(s, 60, 140, [v.buyer.name, 'Attention: General Counsel', ...address(v.buyer)], { size: 11 });
    pairs(s, 400, 552, 140, [['Invoice No.', v.number], ['Invoice Date', dateText(v.date, 'Month d, yyyy')], ['Client-Matter', matter]], { size: 11, leading: 15, valueAlign: 'right' });
    s.text(60, 212, `Re: ${r.pick(['Distribution Center Lease', 'Supply Agreement Dispute', 'Acquisition of Assets'])}`, { size: 11, bold: true });
    s.text(60, 228, `For professional services rendered through ${dateText(daysAfter(v.date, -5), 'Month d, yyyy')}`, { size: 11 });
    const top = (sheet: Sheet) => {
      page++;
      stack(sheet, 60, 50, [v.buyer.name, `Invoice No. ${v.number}`], { size: 10 });
      sheet.text(552, 50, `Page ${page}`, { size: 10, align: 'right' });
      return 78;
    };
    const days = v.items.map(() => r.int(6, 34)).sort((a, b) => b - a);
    let y = table(s, 242, [
      { head: 'Date', x: 60, w: 56, value: (_, i) => dateText(daysAfter(v.date, -days[i]!), 'm/d/yy') },
      { head: 'Atty', x: 116, w: 30, value: (_, i) => who[i]!.short },
      { head: 'Services', x: 146, w: 246, value: (item) => item.description },
      { head: 'Hours', x: 392, w: 42, align: 'right', value: (item) => count(item.quantity, 1) },
      { head: 'Rate', x: 434, w: 50, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 484, w: 68, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 10, gap: 8, bottom: 730, onNextPage: top, head: { rules: true } });
    if (y > 480) {
      s.nextPage();
      y = top(s);
    }
    s.text(392, y + 18, 'Total Fees', { size: 10, bold: true });
    s.text(550, y + 18, money(fees, { sign: '$' }), { size: 10, bold: true, align: 'right' });
    y += 46;
    s.text(60, y, 'Costs Advanced', { size: 11, bold: true });
    for (const [text, amount] of costs) {
      y += 15;
      s.text(60, y, text, { size: 10 });
      s.text(550, y, money(amount), { size: 10, align: 'right' });
    }
    y += 20;
    s.text(392, y, 'Total Costs', { size: 10, bold: true });
    s.text(550, y, money(spent, { sign: '$' }), { size: 10, bold: true, align: 'right' });
    y += 24;
    s.rule(300, y - 14, 552, y - 14);
    s.text(300, y, 'TOTAL AMOUNT OF THIS INVOICE', { size: 11, bold: true });
    s.text(550, y, money(v.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    s.text(60, y + 40, 'Wire instructions', { size: 10, bold: true });
    pairs(s, 60, 160, y + 54, [['Bank', v.bank.name], ['ABA Number', v.bank.routing], ['Account Number', v.bank.account], ['Reference', `Invoice ${v.number}`]], { size: 10, leading: 13 });
    s.text(60, y + 116, 'Payment is due within thirty days. Retainer balances are held in trust and are not shown on this invoice.', { size: 9, italic: true });
    const result = truth(v, ['orderNumber', 'dueDate', 'subtotal', 'tax', 'taxRate', 'freight', 'supplierEmail', 'itemNumber']);
    result.fields.supplierName = v.supplier.name.toUpperCase();
    for (const [description, amount] of costs) result.lines.push({ description, quantity: null, unitPrice: null, amount: plain(amount) });
    return result;
  }),
];
