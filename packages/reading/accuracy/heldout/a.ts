import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, priceText } from '../kit/invoice.js';
import { layout, type Layout } from '../kit/layout.js';
import type { Sheet } from '../kit/sheet.js';
import { cells, cents, count, daysAfter, dots, letters, lumpSums, noBank, padLeft, padRight, pairs, paren, place, poBox, shout, totalUp, truth } from './parts.js';
import { pools } from './pools.js';

export const first: Layout[] = [
  layout('h01', { pools, goods: 'janitorial', items: [2, 6], taxRate: 7.5, number: (r) => String(r.int(1043, 9876)), shatter: 'words' }, (s, v, r) => {
    const blue = '#2b6c8f';
    s.text(40, 48, v.supplier.name, { size: 13, bold: true });
    stack(s, 40, 63, [...address(v.supplier), paren(v.supplier.phone), v.supplier.email, v.supplier.web], { size: 9 });
    s.text(40, 158, 'INVOICE', { size: 20, color: blue });
    s.text(40, 188, 'BILL TO', { size: 8, bold: true, color: '#666666' });
    stack(s, 40, 201, [v.buyer.name, ...address(v.buyer)], { size: 9 });
    const head: [string, string][] = [['INVOICE #', v.number], ['DATE', dateText(v.date, 'mm/dd/yyyy')], ['DUE DATE', dateText(v.due, 'mm/dd/yyyy')], ['TERMS', v.terms]];
    head.forEach(([label, value], i) => {
      s.text(478, 188 + i * 13, label, { size: 8, bold: true, color: '#666666', align: 'right' });
      s.text(486, 188 + i * 13, value, { size: 9 });
    });
    const days = v.items.map(() => r.int(1, 27)).sort((a, b) => b - a);
    const y = table(s, 262, [
      { head: 'DATE', x: 40, w: 66, value: (_, i) => dateText(daysAfter(v.date, -days[i]!), 'mm/dd/yyyy') },
      { head: 'DESCRIPTION', x: 106, w: 266, value: (item) => item.description },
      { head: 'QTY', x: 372, w: 50, align: 'right', value: (item) => String(item.quantity) },
      { head: 'RATE', x: 422, w: 70, align: 'right', value: (item) => priceText(item.price) },
      { head: 'AMOUNT', x: 492, w: 80, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9, gap: 9, head: { fill: '#dbe9f1', color: blue, bold: false, size: 8 } });
    s.rule(40, y + 6, 572, y + 6, 0.5, '#aaaaaa');
    s.wrap(40, y + 26, 'Thank you for your business. Please write the invoice number on your check.', 250, { size: 9 });
    const end = totals(s, y + 26, 362, 570, [['SUBTOTAL', money(v.subtotal)], ['TAX (7.5%)', money(v.tax)], ['TOTAL', money(v.total)]], { size: 9, leading: 16 });
    s.text(362, end + 8, 'BALANCE DUE', { size: 9 });
    s.text(570, end + 8, money(v.total, { sign: '$' }), { size: 15, bold: true, align: 'right' });
    return truth(v, [...noBank, 'orderNumber', 'freight', 'supplierTaxId', 'itemNumber']);
  }),

  layout('h02', { pools, goods: 'signs', items: [1, 6], taxRate: 8.25, number: (r) => String(r.int(2100, 9400)), order: (r) => String(r.int(10000, 99999)), face: 'serif' }, (s, v, r) => {
    s.text(36, 50, v.supplier.name, { size: 14, bold: true });
    stack(s, 36, 65, address(v.supplier), { size: 10 });
    s.text(576, 54, 'Invoice', { size: 24, bold: true, align: 'right' });
    cells(s, 416, 70, [[80, 'Date', dateText(v.date, 'm/d/yyyy')], [80, 'Invoice #', v.number]], { size: 10, headSize: 9 });
    for (const [x, title, party] of [[36, 'Bill To', v.buyer], [336, 'Ship To', v.shipTo]] as const) {
      s.box(x, 124, 240, 86, { stroke: '#000000' });
      s.rule(x, 140, x + 240, 140);
      s.text(x + 5, 136, title, { size: 10 });
      stack(s, x + 5, 154, [party.name, ...address(party)], { size: 10 });
    }
    cells(s, 36, 228, [
      [90, 'P.O. Number', v.order], [70, 'Terms', v.terms], [50, 'Rep', letters(r, 2)], [70, 'Ship', dateText(daysAfter(v.date, -r.int(0, 4)), 'm/d/yyyy')], [70, 'Via', r.pick(['Install', 'Our Truck', 'Pickup'])], [70, 'F.O.B.', ''], [120, 'Project', r.pick(['Front Entrance', 'Building 2', 'Lobby Refresh', 'South Lot'])],
    ], { size: 10, headSize: 9 });
    const columns = [
      { head: 'Quantity', x: 36, w: 55, headAlign: 'center', align: 'right', value: (item) => String(item.quantity) },
      { head: 'Item Code', x: 91, w: 85, headAlign: 'center', value: (item) => item.code },
      { head: 'Description', x: 176, w: 240, headAlign: 'center', value: (item) => item.description },
      { head: 'Price Each', x: 416, w: 75, headAlign: 'center', align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 491, w: 85, headAlign: 'center', align: 'right', value: (item) => money(item.amount) },
    ] satisfies Parameters<typeof table>[2];
    table(s, 273, columns, v.items, { size: 10, gap: 4, head: { bold: false } });
    for (const c of columns) s.box(c.x, 273, c.w, 317, { stroke: '#000000' });
    s.rule(36, 292, 576, 292);
    s.box(36, 590, 345, 66, { stroke: '#000000' });
    s.wrap(42, 606, 'All signs remain the property of the seller until paid in full. Thank you for your business.', 320, { size: 10 });
    for (const [i, [label, amount]] of ([['Subtotal', money(v.subtotal, { sign: '$' })], ['Sales Tax (8.25%)', money(v.tax, { sign: '$' })], ['Total', money(v.total, { sign: '$' })]] as const).entries()) {
      s.box(381, 590 + i * 22, 195, 22, { stroke: '#000000' });
      s.text(387, 605 + i * 22, label, { size: 11, bold: true });
      s.text(570, 605 + i * 22, amount, { size: 11, align: 'right' });
    }
    cells(s, 36, 684, [[120, 'Phone #', v.supplier.phone], [120, 'Fax #', v.supplier.fax], [200, 'E-mail', v.supplier.email]], { size: 10, headSize: 9 });
    return truth(v, [...noBank, 'dueDate', 'freight', 'supplierTaxId']);
  }),

  layout('h03', { pools, goods: 'electrical', items: [74, 92], taxRate: 6.25, taxOnFreight: true, freight: [18, 96], number: (r) => `S${r.digits(7)}`, order: (r) => `${r.int(4500, 4599)}${r.digits(6)}`, shatter: 'letters' }, (s, v, r) => {
    const box = poBox(r);
    const ours = r.digits(8);
    let page = 0;
    const top = (sheet: Sheet) => {
      page++;
      sheet.text(36, 46, v.supplier.name, { size: 14, bold: true, color: '#9a1b1b' });
      stack(sheet, 36, 60, [`${v.supplier.street}, ${place(v.supplier)}`, `Phone ${v.supplier.phone}   Fax ${v.supplier.fax}`], { size: 8 });
      sheet.text(576, 48, 'INVOICE', { size: 18, bold: true, align: 'right' });
      pairs(sheet, 440, 576, 66, [['Invoice Number', v.number], ['Invoice Date', dateText(v.date, 'mm/dd/yyyy')], ['Due Date', dateText(v.due, 'mm/dd/yyyy')], ['Page', String(page)]], { size: 8.5, leading: 12, valueAlign: 'right', strongValue: true });
      sheet.rule(36, 756, 576, 756, 0.5, '#999999');
      sheet.text(306, 767, `Remit to: ${v.supplier.name}, ${box}, ${place(v.supplier)}`, { size: 7.5, align: 'center' });
      return 122;
    };
    top(s);
    s.text(36, 124, 'Sold To', { size: 8, bold: true });
    stack(s, 36, 136, [v.buyer.name, ...address(v.buyer)], { size: 9 });
    s.text(320, 124, 'Ship To', { size: 8, bold: true });
    stack(s, 320, 136, [v.shipTo.name, ...address(v.shipTo)], { size: 9 });
    cells(s, 36, 176, [[80, 'Customer No.', v.customer], [110, 'Your Order No.', v.order], [90, 'Our Order No.', ours], [80, 'Ship Date', dateText(daysAfter(v.date, -1), 'mm/dd/yyyy')], [100, 'Ship Via', r.pick(['Our Truck', 'Will Call', 'Common Carrier'])], [80, 'Terms', v.terms]], { size: 8.5, fill: '#eeeeee' });
    const short = v.items.map(() => (r.chance(0.12) ? r.int(1, 10) : 0));
    let y = table(s, 218, [
      { head: 'Ln', x: 36, w: 22, align: 'right', value: (_, i) => String(i + 1) },
      { head: 'Ordered', x: 58, w: 42, align: 'right', value: (item, i) => String(item.quantity + short[i]!) },
      { head: 'Shipped', x: 100, w: 42, align: 'right', value: (item) => String(item.quantity) },
      { head: 'B/O', x: 142, w: 30, align: 'right', value: (_, i) => (short[i] ? String(short[i]) : '') },
      { head: 'UM', x: 174, w: 26, align: 'center', value: (item) => item.unit },
      { head: 'Item Number', x: 200, w: 78, value: (item) => item.code },
      { head: 'Description', x: 278, w: 184, value: (item) => item.description },
      { head: 'Unit Price', x: 462, w: 50, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 512, w: 64, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 8, gap: 4, bottom: 740, onNextPage: top, head: { rules: true } });
    if (y > 650) {
      s.nextPage();
      y = top(s);
    }
    s.rule(36, y + 4, 576, y + 4);
    totals(s, y + 20, 420, 574, [['Merchandise', money(v.subtotal)], ['Freight', money(v.freight)], ['Sales Tax 6.25%', money(v.tax)], ['TOTAL DUE', money(v.total, { sign: '$' }), true]], { size: 9 });
    s.wrap(36, y + 20, 'Returns need our written approval and may carry a restocking charge. Claims for shortage must be made within five days of receipt.', 300, { size: 7.5 });
    return truth(v, [...noBank, 'supplierTaxId', 'supplierEmail']);
  }),

  layout('h04', { pools, goods: 'plumbing', items: [4, 13], taxRate: 7, freight: [12, 60], number: (r) => `S${r.digits(7)}.00${r.int(1, 4)}`, order: (r) => r.pick([`${r.digits(4)} SHOP`, `BLDG ${r.int(1, 9)}-${r.digits(3)}`, r.digits(6)]), face: 'mono', shatter: 'words' }, (s, v, r) => {
    const our = shout(v);
    s.text(36, 44, v.supplier.name, { size: 11, bold: true });
    stack(s, 36, 57, [...address(v.supplier), `PHONE: ${v.supplier.phone}`, `FAX:   ${v.supplier.fax}`], { size: 8 });
    s.text(576, 40, 'INVOICE', { size: 13, bold: true, align: 'right' });
    cells(s, 396, 50, [[90, 'INVOICE DATE', dateText(v.date, 'mm/dd/yyyy')], [90, 'INVOICE NUMBER', v.number]], { size: 8.5, headSize: 7, body: 15 });
    stack(s, 396, 92, ['REMIT TO:', v.supplier.name, poBox(r), place(v.supplier)], { size: 7 });
    s.text(576, 136, 'PAGE 1 OF 1', { size: 7, align: 'right' });
    s.text(36, 146, 'BILL TO:', { size: 8 });
    stack(s, 54, 158, [v.buyer.name, ...address(v.buyer)], { size: 8.5 });
    s.text(320, 146, 'SHIP TO:', { size: 8 });
    stack(s, 338, 158, [v.shipTo.name, ...address(v.shipTo)], { size: 8.5 });
    let y = cells(s, 36, 204, [[120, 'CUSTOMER NUMBER', r.digits(5)], [140, 'CUSTOMER ORDER NUMBER', v.order], [140, 'RELEASE NUMBER', r.pick(['', 'PHASE 2', 'STOCK'])], [140, 'SALESPERSON', r.pick(['HOUSE ACCOUNT', 'D. WILKES', 'T. MAAS'])]], { size: 8, headSize: 7, body: 14 });
    y = cells(s, 36, y, [[120, 'WRITER', r.pick(['C. ORTEGA', 'B. STAHL'])], [140, 'SHIP VIA', r.pick(['OUR TRUCK', 'WILL CALL'])], [100, 'TERMS', v.terms.toUpperCase()], [90, 'SHIP DATE', dateText(v.date, 'mm/dd/yyyy')], [90, 'ORDER DATE', dateText(daysAfter(v.date, -r.int(1, 9)), 'mm/dd/yyyy')]], { size: 8, headSize: 7, body: 14 });
    y = table(s, y + 8, [
      { head: 'ORDER QTY', x: 36, w: 60, align: 'right', value: (item) => `${item.quantity}ea` },
      { head: 'SHIP QTY', x: 96, w: 60, align: 'right', value: (item) => `${item.quantity}ea` },
      { head: 'DESCRIPTION', x: 166, w: 230, value: (item) => item.description },
      { head: 'UNIT PRICE', x: 396, w: 90, align: 'right', value: (item) => `${item.price.toFixed(3)}/ea` },
      { head: 'EXT PRICE', x: 486, w: 90, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 8, gap: 5, head: { rules: true, size: 7.5 } });
    const foot = Math.max(y + 30, 590);
    s.text(36, foot + 10, `INVOICE IS DUE BY ${dateText(v.due, 'mm/dd/yyyy')}.`, { size: 8 });
    s.wrap(36, foot + 28, 'CLAIMS FOR SHORTAGES MUST BE MADE AT ONCE. RETURNED GOODS ARE SUBJECT TO A HANDLING CHARGE. PAST DUE ACCOUNTS MAY BE CHARGED 1.5% PER MONTH.', 300, { size: 7 });
    totals(s, foot + 10, 400, 572, [['SUBTOTAL', money(v.subtotal)], ['FREIGHT OUT', money(v.freight)], ['SALES TAX', money(v.tax)], ['AMOUNT DUE', money(v.total), true]], { size: 8.5, grid: 1, leading: 17 });
    return truth(v, [...noBank, 'supplierTaxId', 'supplierEmail', 'taxRate', 'itemNumber'], our);
  }),

  layout('h05', { pools, goods: 'autoparts', items: [3, 12], taxRate: 7, number: (r) => `${r.int(1, 9)}-${r.digits(6)}`, order: (r) => r.pick([`TRK ${r.int(10, 99)}`, `R${r.digits(5)}`, r.digits(5)]), face: 'mono' }, (s, v, r) => {
    const our = shout(v);
    const size = 8.5;
    let y = 130;
    const print = (text: string) => {
      s.text(48, y, text, { size });
      y += 11;
    };
    s.text(306, 48, v.supplier.name, { size: 12, bold: true, align: 'center' });
    s.text(306, 62, `${v.supplier.street} - ${place(v.supplier)}`, { size, align: 'center' });
    s.text(306, 74, `PHONE ${v.supplier.phone}`, { size, align: 'center' });
    s.text(306, 98, '*** CHARGE INVOICE ***', { size, align: 'center' });
    print(padLeft(`INVOICE: ${v.number}`, 34) + padLeft(`DATE: ${dateText(v.date, 'm/d/yy')}`, 24) + padLeft(`TIME: ${r.int(7, 11)}:${r.int(10, 59)} AM`, 24) + 'PAGE: 1');
    y += 8;
    print(`${padLeft('SOLD TO:', 50)}SHIP TO:`);
    const ship = [v.shipTo.name, ...address(v.shipTo)];
    [v.buyer.name, ...address(v.buyer)].forEach((line, i) => print(`  ${padLeft(line, 48)}  ${ship[i]!}`));
    y += 8;
    print(padLeft(`CUST NO: ${r.digits(5)}`, 24) + padLeft(`YOUR PO: ${v.order}`, 26) + padLeft(`SLSMN: ${r.int(2, 48)}`, 16) + 'TERMS: NET 10TH PROX');
    y += 6;
    const width = 97;
    print('-'.repeat(width));
    print(`${padRight('QTY', 5)}  ${padLeft('LINE', 6)}${padLeft('PART NUMBER', 16)}${padLeft('DESCRIPTION', 33)}${padRight('LIST', 11)}${padRight('NET', 11)}${padRight('EXTENSION', 13)}`);
    print('-'.repeat(width));
    for (const item of v.items) print(`${padRight(String(item.quantity), 5)}  ${padLeft(r.pick(['BRK', 'FLT', 'ENG', 'ELC', 'CHS']), 6)}${padLeft(item.code, 16)}${padLeft(item.description, 33)}${padRight(priceText(Math.round(item.price * 142) / 100), 11)}${padRight(priceText(item.price), 11)}${padRight(money(item.amount), 13)}`);
    print('-'.repeat(width));
    y += 4;
    print(padRight(`SUB-TOTAL ${padRight(money(v.subtotal), 14)}`, width));
    print(padRight(`TAX 7.000% ${padRight(money(v.tax), 14)}`, width));
    print(padRight(`TOTAL ${padRight(money(v.total), 14)}`, width));
    y += 30;
    print('RECEIVED BY ______________________________');
    y += 6;
    print('ALL RETURNS MUST BE ACCOMPANIED BY THIS INVOICE. NO RETURNS ON ELECTRICAL PARTS.');
    return truth(v, [...noBank, 'dueDate', 'freight', 'supplierTaxId', 'supplierEmail'], our);
  }),

  layout('h06', { pools, goods: 'hvac', items: [1, 4], face: 'serif', shatter: 'words' }, (s, v, r) => {
    v.number = `${v.date.getUTCFullYear() % 100}-${r.digits(4)}`;
    lumpSums(v);
    s.text(306, 54, v.supplier.name, { size: 18, bold: true, align: 'center' });
    s.text(306, 70, `${v.supplier.street}, ${place(v.supplier)}`, { size: 10, align: 'center' });
    s.text(306, 83, `Office ${paren(v.supplier.phone)}   Fax ${paren(v.supplier.fax)}`, { size: 10, align: 'center' });
    s.text(306, 96, `State Lic. ${letters(r, 3)}${r.digits(6)}   Federal I.D. ${v.supplier.taxId}`, { size: 10, align: 'center' });
    s.rule(54, 106, 558, 106, 1.5);
    s.text(306, 130, 'INVOICE', { size: 15, bold: true, align: 'center' });
    stack(s, 54, 158, ['To:', v.buyer.name, ...address(v.buyer)], { size: 11 });
    pairs(s, 360, 450, 158, [['Invoice No.', v.number], ['Date', dateText(v.date, 'Month d, yyyy')], ['Work Order', r.digits(5)], ['Payment due', dateText(v.due, 'Month d, yyyy')]], { size: 11, leading: 15 });
    s.text(54, 234, 'Job Location:', { size: 11, bold: true });
    s.text(130, 234, `${v.shipTo.street}, ${place(v.shipTo)}`, { size: 11 });
    const y = table(s, 250, [
      { head: 'Description of Work', x: 54, w: 404, value: (item) => item.description },
      { head: 'Amount', x: 458, w: 100, align: 'right', value: (item) => money(item.amount, { sign: '$' }) },
    ], v.items, { size: 11, gap: 14, head: { rules: true } });
    const paid = Math.max(5000, Math.floor((v.total * r.int(1, 4)) / 50000) * 5000);
    s.rule(54, y + 2, 558, y + 2);
    totals(s, y + 22, 330, 556, [['Invoice Total', money(v.total, { sign: '$' }), true], ['Less deposit received', `-${money(paid, { sign: '$' })}`], ['Balance Due', money(v.total - paid, { sign: '$' }), true]], { size: 11, leading: 18 });
    s.wrap(54, 690, 'Warranty: one year on parts and labor furnished by us. Manufacturer warranties apply to equipment. Interest of 1% per month is added to amounts over 30 days past due.', 504, { size: 9, italic: true });
    return truth(v, [...noBank, 'orderNumber', 'subtotal', 'tax', 'taxRate', 'freight', 'supplierEmail', 'quantity', 'unitPrice', 'itemNumber']);
  }),

  layout('h07', { pools, goods: 'utility', items: [4, 4], terms: 21, number: (r) => r.digits(10) }, (s, v, r) => {
    const from = r.int(10000, 80000);
    const used = r.int(1800, 48000);
    const demand = r.int(150, 1400) / 10;
    const row = (code: string, description: string, amount: number) => ({ code, description, unit: '', quantity: 1, price: amount / 100, amount });
    v.items = [
      row('1', 'Basic Service Charge', 4850),
      row('2', `Energy Charge ${count(used)} kWh @ $0.0894`, cents(used * 0.0894)),
      row('3', `Demand Charge ${demand.toFixed(1)} kW @ $9.35`, cents(demand * 9.35)),
      row('4', `Power Cost Adjustment ${count(used)} kWh @ $0.0062`, cents(used * 0.0062)),
      ...(r.chance(0.5) ? [row('5', 'Area Lighting, 250W HPS', 1875)] : []),
    ];
    const [state, county] = totalUp(v, { rates: [4, 1.5] });
    const account = `${r.digits(4)}-${r.digits(5)}-${r.int(1, 9)}`;
    const before = r.int(40000, 380000);
    s.box(36, 30, 540, 34, { fill: '#0f4c5c' });
    s.text(46, 52, v.supplier.name, { size: 15, bold: true, color: '#ffffff' });
    s.text(566, 51, 'Electric Service Invoice', { size: 11, align: 'right', color: '#ffffff' });
    stack(s, 36, 80, [`${v.supplier.street}, ${place(v.supplier)}`, `Customer Service ${v.supplier.phone}   Outages: text OUT to your local office`], { size: 8 });
    cells(s, 36, 104, [[135, 'Account Number', account], [135, 'Invoice Number', v.number], [135, 'Billing Date', dateText(v.date, 'mm/dd/yyyy')], [135, 'Due Date', dateText(v.due, 'mm/dd/yyyy')]], { fill: '#d9e6e9', size: 10, body: 19 });
    stack(s, 36, 156, [v.buyer.name, `Service at ${v.shipTo.street}, ${v.shipTo.city}`, `Rate class: ${r.pick(['GS-2 General Service', 'LP-1 Large Power'])}`], { size: 9 });
    cells(s, 36, 196, [[90, 'Meter', r.digits(8)], [80, 'From', dateText(daysAfter(v.date, -33), 'mm/dd/yyyy')], [80, 'To', dateText(daysAfter(v.date, -3), 'mm/dd/yyyy')], [85, 'Previous Reading', count(from)], [85, 'Present Reading', count(from + used)], [50, 'Mult.', '1'], [70, 'kWh Used', count(used)]], { size: 8.5, headSize: 7 });
    s.text(36, 252, 'Account Activity', { size: 11, bold: true, color: '#0f4c5c' });
    let y = pairs(s, 36, 260, 268, [['Previous Balance', money(before)], [`Payment ${dateText(daysAfter(v.date, -12), 'mm/dd/yyyy')}, Thank You`, money(-before)], ['Balance Forward', '0.00']], { size: 9, valueAlign: 'right' });
    s.text(300, 252, 'Current Charges', { size: 11, bold: true, color: '#0f4c5c' });
    y = 268;
    for (const item of v.items) {
      s.text(300, y, item.description, { size: 9 });
      s.text(576, y, money(item.amount), { size: 9, align: 'right' });
      y += 13;
    }
    s.rule(516, y - 9, 576, y - 9, 0.5);
    y = totals(s, y + 2, 300, 576, [['Total Electric Charges', money(v.subtotal)], ['State Sales Tax 4.0%', money(state!)], ['County Sales Tax 1.5%', money(county!)], ['Total Amount Due', money(v.total, { sign: '$' }), true]], { size: 9, leading: 13 });
    s.wrap(36, 470, 'A late charge of 1.5% applies to balances unpaid after the due date. Questions about this bill? Call customer service before the due date to avoid interruption of service.', 540, { size: 8 });
    for (let x = 36; x < 576; x += 8) s.rule(x, 560, x + 4, 560, 0.5, '#777777');
    s.text(306, 572, 'Please return this portion with your payment', { size: 7.5, align: 'center' });
    stack(s, 60, 630, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    pairs(s, 360, 560, 600, [['Account Number', account], ['Due Date', dateText(v.due, 'mm/dd/yyyy')], ['Amount Due', money(v.total, { sign: '$' })], ['Amount Enclosed', '$ ___________']], { size: 9.5, leading: 16, valueAlign: 'right' });
    stack(s, 360, 700, [v.supplier.name, poBox(r), place(v.supplier)], { size: 10 });
    return truth(v, [...noBank, 'orderNumber', 'freight', 'supplierTaxId', 'supplierEmail', 'quantity', 'unitPrice', 'itemNumber']);
  }),

  layout('h08', { pools, goods: 'telecom', items: [5, 11], terms: 20, number: (r) => r.digits(9) }, (s, v, r) => {
    const taxes = totalUp(v, { rates: [3, 6.25] });
    const late = r.chance(0.5) ? r.int(8000, 90000) : 0;
    const before = late + r.int(40000, 190000);
    const account = r.digits(7);
    const purple = '#4b2a7b';
    const top = (page: number) => {
      s.text(40, 50, v.supplier.name, { size: 16, bold: true, color: purple });
      s.text(572, 42, `Page ${page} of 2`, { size: 8, align: 'right' });
      pairs(s, 400, 572, 58, [['Account', account], ['Invoice', v.number], ['Invoice Date', dateText(v.date, 'Mon d, yyyy')]], { size: 9, leading: 12, valueAlign: 'right' });
      s.rule(40, 92, 572, 92, 2, purple);
    };
    top(1);
    stack(s, 40, 64, address(v.supplier), { size: 8.5 });
    stack(s, 40, 130, [v.buyer.name, 'Attn: Accounts Payable', ...address(v.buyer)], { size: 10 });
    s.box(310, 112, 262, 62, { fill: '#efeaf6' });
    pairs(s, 322, 560, 132, [['Total Amount Due', money(late + v.total, { sign: '$' })], ['Payment Due', dateText(v.due, 'Mon d, yyyy')]], { size: 12, leading: 24, valueAlign: 'right', bold: true, strongValue: true });
    s.text(40, 214, 'Account Summary', { size: 12, bold: true, color: purple });
    totals(s, 234, 40, 360, [
      ['Previous Balance', money(before, { sign: '$' })],
      ['Payments Received, Thank You', money(late - before, { sign: '$' })],
      ['Past Due Balance', money(late, { sign: '$' })],
      ['Monthly Services', money(v.subtotal, { sign: '$' })],
      ['Taxes', money(v.tax, { sign: '$' })],
      ['Total New Charges', money(v.total, { sign: '$' }), true],
      ['Total Amount Due', money(late + v.total, { sign: '$' }), true],
    ], { size: 10, leading: 17 });
    stack(s, 400, 234, ['Questions?', `Call ${v.supplier.phone}`, v.supplier.email, v.supplier.web], { size: 9 });
    s.rule(40, 560, 572, 560, 0.5, '#888888');
    s.text(40, 572, 'Detach here and mail with your check', { size: 7.5 });
    pairs(s, 40, 220, 600, [['Account', account], ['Invoice', v.number], ['Payment Due', dateText(v.due, 'Mon d, yyyy')], ['Total Amount Due', money(late + v.total, { sign: '$' })]], { size: 9, leading: 14, valueAlign: 'right' });
    stack(s, 340, 600, ['Make checks payable to:', v.supplier.name, poBox(r), place(v.supplier)], { size: 10 });
    s.nextPage();
    top(2);
    s.text(40, 118, 'Detail of New Charges', { size: 12, bold: true, color: purple });
    const period = `${dateText(v.date, 'm/d/yy')}-${dateText(daysAfter(v.date, 29), 'm/d/yy')}`;
    const y = table(s, 128, [
      { head: 'Service', x: 40, w: 232, value: (item) => item.description },
      { head: 'Period', x: 272, w: 100, value: () => period },
      { head: 'Quantity', x: 372, w: 50, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Price', x: 422, w: 70, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 492, w: 80, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9, gap: 7, rules: true, head: { fill: '#efeaf6' } });
    totals(s, y + 20, 330, 570, [['Subtotal', money(v.subtotal)], ['Federal Excise Tax 3%', money(taxes[0]!)], ['State and Local Sales Tax 6.25%', money(taxes[1]!)], ['Total New Charges', money(v.total), true]], { size: 9 });
    s.text(306, 760, `${v.supplier.name}  |  ${dots(v.supplier.phone)}`, { size: 7.5, align: 'center', color: '#666666' });
    return truth(v, [...noBank, 'orderNumber', 'freight', 'supplierTaxId', 'itemNumber']);
  }),
];
