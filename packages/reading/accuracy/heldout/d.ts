import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, priceText } from '../kit/invoice.js';
import { layout, type Layout } from '../kit/layout.js';
import { cells, count, daysAfter, dots, letters, noBank, padLeft, padRight, pairs, paren, place, poBox, relist, shout, totalUp, truth } from './parts.js';
import { pools } from './pools.js';

export const fourth: Layout[] = [
  layout('h25', { pools, goods: 'packaging', credit: true, items: [1, 5], taxRate: 7.25, freight: [12, 65], number: (r) => `CM${r.digits(6)}`, order: (r) => `${r.digits(6)}`, shatter: 'letters' }, (s, v, r) => {
    const orange = '#c75b12';
    const back = (amount: number) => money(amount, { negative: 'parens' });
    s.text(40, 50, v.supplier.name, { size: 15, bold: true, color: orange });
    stack(s, 40, 64, [v.supplier.street, place(v.supplier), `P ${dots(v.supplier.phone)}`, v.supplier.email], { size: 9 });
    s.text(572, 52, 'CREDIT MEMO', { size: 18, bold: true, align: 'right', color: orange });
    pairs(s, 420, 572, 72, [['Credit Memo No.', v.number], ['Credit Date', dateText(v.date, 'mm/dd/yyyy')], ['Original Invoice', `IN${r.digits(6)}`], ['Your PO', v.order], ['Return Auth.', `RA-${r.digits(5)}`]], { size: 9, valueAlign: 'right' });
    s.box(40, 150, 532, 15, { fill: '#fbeadf' });
    s.text(46, 161, 'Customer', { size: 9, bold: true });
    s.text(306, 161, 'Returned From', { size: 9, bold: true });
    stack(s, 46, 178, [v.buyer.name, ...address(v.buyer)], { size: 9.5 });
    stack(s, 306, 178, [v.shipTo.name, ...address(v.shipTo)], { size: 9.5 });
    const y = table(s, 224, [
      { head: 'Item', x: 40, w: 88, value: (item) => item.code },
      { head: 'Description', x: 128, w: 212, value: (item) => item.description },
      { head: 'UOM', x: 340, w: 40, align: 'center', value: (item) => item.unit },
      { head: 'Qty', x: 380, w: 44, align: 'right', value: (item) => `(${count(-item.quantity)})` },
      { head: 'Price', x: 424, w: 62, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 486, w: 86, align: 'right', value: (item) => back(item.amount) },
    ], v.items, { size: 9, gap: 8, rules: true, head: { fill: '#fbeadf' } });
    s.text(40, y + 22, `Reason: ${r.pick(['Damaged in transit', 'Ordered in error', 'Wrong size shipped'])}`, { size: 9 });
    totals(s, y + 22, 400, 570, [['Subtotal', back(v.subtotal)], ['Freight', back(v.freight)], ['Sales Tax (7.25%)', back(v.tax)], ['Total Credit', back(v.total), true]], { size: 9.5 });
    s.text(40, 740, 'This credit has been applied to your account. Do not pay.', { size: 9 });
    return truth(v, [...noBank, 'dueDate', 'supplierTaxId']);
  }),

  layout('h26', { pools, goods: 'fasteners', credit: true, items: [2, 8], taxRate: 6, number: (r) => r.digits(7), order: (r) => r.digits(7), face: 'mono' }, (s, v, r) => {
    const our = shout(v);
    const size = 8.5;
    const back = (amount: number) => money(amount, { negative: 'trailing' });
    let y = 42;
    const print = (text: string) => {
      if (text.trim()) s.text(40, y, text, { size });
      y += 11;
    };
    const width = 102;
    print(padLeft(v.supplier.name, 62) + padRight('CREDIT MEMO', 40));
    print(padLeft(v.supplier.street, 62) + padRight(`NUMBER ${v.number}`, 40));
    print(padLeft(place(v.supplier), 62) + padRight(`DATE ${dateText(v.date, 'mm/dd/yyyy')}`, 40));
    print(padLeft(`TEL ${v.supplier.phone}  FAX ${v.supplier.fax}`, 62) + padRight('PAGE 1', 40));
    y += 22;
    print(padLeft('BILL TO', 56) + 'SHIP TO');
    const ship = [v.shipTo.name, ...address(v.shipTo)];
    [v.buyer.name, ...address(v.buyer)].forEach((line, i) => print(padLeft(line, 56) + ship[i]!));
    y += 11;
    print('='.repeat(width));
    print(padLeft('CUST#', 12) + padLeft('CUSTOMER PO', 18) + padLeft('REF INVOICE', 16) + padLeft('ORDER DATE', 14) + padLeft('SHIP VIA', 20) + 'SALESMAN');
    print(padLeft(r.digits(6), 12) + padLeft(v.order, 18) + padLeft(r.digits(7), 16) + padLeft(dateText(daysAfter(v.date, -24), 'mm/dd/yyyy'), 14) + padLeft(r.pick(['CUSTOMER RETURN', 'OUR TRUCK']), 20) + r.digits(3));
    print('='.repeat(width));
    print(`${padLeft('LN', 4)}${padLeft('PART NUMBER', 16)}${padLeft('DESCRIPTION', 42)}${padRight('QTY', 8)}  ${padLeft('UM', 4)}${padRight('PRICE', 11)}${padRight('AMOUNT', 15)}`);
    print('-'.repeat(width));
    v.items.forEach((item, i) => print(`${padLeft(String(i + 1), 4)}${padLeft(item.code, 16)}${padLeft(item.description, 42)}${padRight(`${-item.quantity}-`, 8)}  ${padLeft(item.unit, 4)}${padRight(item.price.toFixed(4), 11)}${padRight(back(item.amount), 15)}`));
    print('-'.repeat(width));
    print('');
    print(padRight(`MERCHANDISE TOTAL ${padRight(back(v.subtotal), 16)}`, width));
    print(padRight(`STATE TAX  6.00% ${padRight(back(v.tax), 16)}`, width));
    print(padRight(`CREDIT TOTAL ${padRight(back(v.total), 16)}`, width));
    print('');
    print('PARTS RETURNED TO STOCK. CREDIT MAY BE TAKEN AGAINST OPEN INVOICES.');
    return truth(v, [...noBank, 'dueDate', 'freight', 'supplierTaxId', 'supplierEmail'], our);
  }),

  layout('h27', { pools, goods: 'lab', credit: true, items: [1, 4], number: (r) => `CR-${r.digits(6)}`, order: (r) => `LAB${r.digits(5)}`, shatter: 'words' }, (s, v, r) => {
    const violet = '#5a3e9b';
    s.text(40, 56, 'Credit', { size: 22, bold: true, color: violet });
    s.text(306, 50, v.supplier.name, { size: 14, bold: true });
    stack(s, 306, 64, [`${v.supplier.street}, ${place(v.supplier)}`, `${paren(v.supplier.phone)}  |  ${v.supplier.web}`], { size: 9 });
    s.rule(40, 92, 572, 92, 1.4, violet);
    const facts: [string, string][] = [['Credit number', v.number], ['Issue date', dateText(v.date, 'yyyy-mm-dd')], ['Applies to invoice', r.digits(8)], ['Purchase order', v.order]];
    facts.forEach(([label, value], i) => {
      s.text(40 + i * 134, 112, label, { size: 8.5, color: violet });
      s.text(40 + i * 134, 126, value, { size: 10.5 });
    });
    stack(s, 40, 156, ['Account', v.buyer.name, ...address(v.buyer)], { size: 10 });
    stack(s, 308, 156, ['Contact', r.pick(['Dr. Imani Rowe', 'Stockroom', 'Paul Destrehan']), v.buyer.phone], { size: 10 });
    const y = table(s, 224, [
      { head: 'Catalog no.', x: 40, w: 76, value: (item) => item.code },
      { head: 'Product', x: 116, w: 240, value: (item) => item.description },
      { head: 'Qty', x: 356, w: 44, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Unit price', x: 400, w: 76, align: 'right', value: (item) => priceText(item.price, '$') },
      { head: 'Credit', x: 476, w: 96, align: 'right', value: (item) => money(item.amount, { sign: '$' }) },
    ], v.items, { size: 9.5, gap: 9, rules: true, head: { color: violet } });
    totals(s, y + 24, 390, 570, [['Products', money(v.subtotal, { sign: '$' })], ['Sales tax', '$0.00'], ['Credit total', money(v.total, { sign: '$' }), true]], { size: 10 });
    s.wrap(40, y + 24, 'Items were received unopened and within the return period. The credit appears on your next statement.', 280, { size: 9 });
    return truth(v, [...noBank, 'dueDate', 'taxRate', 'freight', 'supplierTaxId', 'supplierEmail']);
  }),

  layout('h28', { pools, goods: 'lumber', items: [4, 11], discount: 2, freight: [45, 180], taxRate: 6.35, number: (r) => `${r.int(1, 8)}0${r.digits(5)}`, order: (r) => r.pick([`LOT ${r.int(3, 88)}`, r.digits(5), `${r.digits(3)}-FRAMING`]), face: 'serif' }, (s, v, r) => {
    const box = poBox(r);
    s.text(40, 52, 'Invoice', { size: 22, bold: true });
    cells(s, 330, 34, [[80, 'Invoice No.', v.number], [80, 'Date', dateText(v.date, 'm/d/yy')], [80, 'Ticket', `T${r.digits(6)}`]], { size: 10.5, headSize: 8.5, body: 19 });
    stack(s, 40, 92, ['Sold to', v.buyer.name, ...address(v.buyer)], { size: 10.5 });
    stack(s, 330, 92, ['Delivered to', v.shipTo.street, place(v.shipTo), `Jobsite contact ${v.buyer.phone}`], { size: 10.5 });
    cells(s, 40, 156, [[130, 'Customer PO', v.order], [90, 'Account', r.digits(4)], [100, 'Delivery Date', dateText(daysAfter(v.date, -1), 'm/d/yy')], [110, 'Terms', `2% 10, ${v.terms}`], [100, 'Due', dateText(v.due, 'm/d/yy')]], { size: 10.5, headSize: 8.5, body: 19 });
    const y = table(s, 200, [
      { head: 'Qty', x: 40, w: 44, align: 'right', value: (item) => String(item.quantity) },
      { head: 'U/M', x: 84, w: 40, align: 'center', value: (item) => item.unit },
      { head: 'Product', x: 124, w: 76, value: (item) => item.code },
      { head: 'Description', x: 200, w: 208, value: (item) => item.description },
      { head: 'Price', x: 408, w: 70, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Extended', x: 478, w: 92, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 10, gap: 6, grid: true, head: { size: 9.5 } });
    totals(s, y + 24, 390, 568, [['Material', money(v.subtotal)], ['Contractor discount 2%', money(-v.discount)], ['Delivery', money(v.freight)], ['Sales tax 6.35%', money(v.tax)], ['Total', money(v.total, { sign: '$' }), true]], { size: 10.5 });
    stack(s, 40, y + 24, ['Please remit to', v.supplier.name, box, place(v.supplier)], { size: 10.5 });
    s.rule(40, 734, 570, 734, 0.5);
    s.text(305, 748, `${v.supplier.name}   ${v.supplier.street}, ${place(v.supplier)}   ${v.supplier.phone}`, { size: 9, align: 'center' });
    return truth(v, [...noBank, 'supplierTaxId', 'supplierEmail']);
  }),

  layout('h29', { pools, goods: 'office', credit: true, items: [1, 6], taxRate: 8.1, number: (r) => `${r.digits(7)}-CR`, order: (r) => `REQ-${r.digits(5)}`, shatter: 'letters' }, (s, v, r) => {
    const sky = '#0b6fa4';
    const back = (amount: number) => money(amount, { negative: 'CR' });
    s.text(576, 46, 'Credit Invoice', { size: 17, align: 'right', color: sky });
    s.box(36, 60, 540, 3, { fill: sky });
    stack(s, 36, 84, ['BILL TO', v.buyer.name, ...address(v.buyer), `Fax ${v.buyer.fax}`], { size: 9 });
    stack(s, 400, 84, ['FROM', v.supplier.name, ...address(v.supplier), v.supplier.phone, v.supplier.email], { size: 9 });
    cells(s, 36, 164, [[100, 'Credit Invoice #', v.number], [85, 'Date', dateText(v.date, 'Mon d, yyyy')], [85, 'Account #', r.digits(6)], [90, 'Order #', `W${r.digits(7)}`], [90, 'Customer PO', v.order], [90, 'Returned', dateText(daysAfter(v.date, -5), 'Mon d, yyyy')]], { size: 9, line: '#9db8c8', fill: '#e6f1f7' });
    const y = table(s, 210, [
      { head: 'Line', x: 36, w: 32, align: 'center', value: (_, i) => String(i + 1) },
      { head: 'Description', x: 68, w: 210, value: (item) => item.description },
      { head: 'SKU', x: 278, w: 62, value: (item) => item.code },
      { head: 'Unit', x: 340, w: 34, align: 'center', value: (item) => item.unit },
      { head: 'Qty', x: 374, w: 42, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Unit Price', x: 416, w: 66, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Extended', x: 482, w: 94, align: 'right', value: (item) => back(item.amount) },
    ], v.items, { size: 9, gap: 7, grid: true, head: { fill: '#e6f1f7' } });
    totals(s, y + 22, 390, 574, [['Merchandise Total', back(v.subtotal)], ['Tax at 8.1%', back(v.tax)], ['Credit Amount', back(v.total), true]], { size: 9.5 });
    s.text(36, 742, 'Credits expire one year from the date of issue. Thank you for shopping with us.', { size: 8 });
    return truth(v, [...noBank, 'dueDate', 'freight', 'supplierTaxId']);
  }),

  layout('h30', { pools, goods: 'machining', items: [3, 8], freight: [22, 190], number: (r) => String(r.int(14020, 48800)), order: (r) => `${letters(r, 1)}${r.digits(5)}-${r.int(1, 9)}`, face: 'serif', shatter: 'words' }, (s, v, r) => {
    relist(v, (item) => (item.code === 'SETUP' ? { quantity: 1 } : {}));
    totalUp(v);
    s.text(48, 52, v.supplier.name, { size: 17, bold: true });
    stack(s, 48, 67, [`${v.supplier.street}, ${place(v.supplier)}`, `Phone: ${v.supplier.phone}  Fax: ${v.supplier.fax}`, `Federal ID: ${v.supplier.taxId}`], { size: 10 });
    s.text(564, 52, `INVOICE ${v.number}`, { size: 15, bold: true, align: 'right' });
    s.text(564, 68, `Dated ${dateText(v.date, 'Month d, yyyy')}`, { size: 10.5, align: 'right' });
    s.rule(48, 104, 564, 104, 0.8);
    stack(s, 48, 122, ['Sold To:', v.buyer.name, ...address(v.buyer)], { size: 10.5 });
    stack(s, 318, 122, ['Shipped To:', v.shipTo.name, ...address(v.shipTo)], { size: 10.5 });
    cells(s, 48, 188, [[104, 'Your P.O.', v.order], [104, 'Packing Slip', r.digits(5)], [104, 'Ship Via', r.pick(['Motor Freight', 'Parcel', 'Customer Pickup'])], [100, 'F.O.B.', 'Our Dock'], [104, 'Terms', v.terms]], { size: 10.5, headSize: 9, align: 'left' });
    const shipped = v.items.map(() => r.int(1, 9));
    const y = table(s, 232, [
      { head: 'Part No.', x: 48, w: 80, value: (item) => item.code },
      { head: 'Description', x: 128, w: 192, value: (item) => item.description },
      { head: 'Shipped', x: 320, w: 60, value: (_, i) => dateText(daysAfter(v.date, -shipped[i]!), 'm/d/yy') },
      { head: 'Qty', x: 380, w: 40, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Unit Price', x: 420, w: 66, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Extension', x: 486, w: 78, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 10.5, gap: 8, head: { rules: true, size: 10 } });
    s.rule(48, y + 4, 564, y + 4);
    totals(s, y + 24, 400, 562, [['Parts', money(v.subtotal)], ['Freight, prepaid and added', money(v.freight)], ['Total', money(v.total, { sign: '$' }), true]], { size: 10.5 });
    s.wrap(48, 700, 'We certify that the goods on this invoice were produced in compliance with the Fair Labor Standards Act of 1938, as amended. Resale certificate on file.', 516, { size: 9 });
    return truth(v, [...noBank, 'dueDate', 'tax', 'taxRate', 'supplierEmail']);
  }),
];
