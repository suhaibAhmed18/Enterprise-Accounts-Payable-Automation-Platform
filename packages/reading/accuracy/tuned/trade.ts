import { address, stack, table, totals, type Column } from '../kit/blocks.js';
import { cents, dateText, money, plain, priceText, truthOf, type Invoice } from '../kit/invoice.js';
import { layout } from '../kit/layout.js';
import type { Sheet } from '../kit/sheet.js';
import { pools } from './pools.js';

const usd = (n: number) => money(n, { sign: '$' });
const day = (v: Invoice, days: number) => new Date(v.date.getTime() + days * 86400000);

export const trade = [
  layout('long-distributor', { pools, goods: 'industrial', items: [70, 95], taxRate: 8, freight: [60, 300], number: (r) => `S${r.digits(7)}.00${r.int(1, 9)}`, order: (r) => `4500${r.digits(6)}` }, (s, v) => {
    const top = (sheet: Sheet) => {
      sheet.text(40, 44, v.supplier.name, { size: 13, bold: true });
      sheet.text(40, 57, address(v.supplier).join(', '), { size: 8 });
      sheet.text(40, 67, `Ph ${v.supplier.phone}`, { size: 8 });
      const boxes: [string, string][] = [['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy')], ['INVOICE NUMBER', v.number], ['PAGE NO.', `${sheet.pages} of 4`]];
      boxes.forEach(([label, value], i) => {
        sheet.box(330 + i * 80, 34, 80, 15, { fill: '#e6e6e6', stroke: '#000000' });
        sheet.box(330 + i * 80, 49, 80, 17, { stroke: '#000000' });
        sheet.text(370 + i * 80, 44, label, { size: 7, align: 'center' });
        sheet.text(370 + i * 80, 61, value, { align: 'center' });
      });
      return 84;
    };
    top(s);
    s.text(40, 96, 'BILL TO:', { size: 7 });
    stack(s, 40, 108, [v.buyer.name.toUpperCase(), ...address(v.buyer)]);
    s.text(320, 96, 'SHIP TO:', { size: 7 });
    stack(s, 320, 108, [v.shipTo.name.toUpperCase(), ...address(v.shipTo)]);
    const grid: [string, string, number][] = [['CUSTOMER NUMBER', v.customer, 90], ['CUSTOMER PO NUMBER', v.order, 130], ['RELEASE NUMBER', '', 90], ['SALESPERSON', 'HOUSE', 80], ['DUE DATE', dateText(v.due, 'mm/dd/yyyy'), 72], ['TERMS', v.terms, 70]];
    let x = 40;
    for (const [label, value, w] of grid) {
      s.box(x, 150, w, 14, { fill: '#e6e6e6', stroke: '#000000' });
      s.box(x, 164, w, 16, { stroke: '#000000' });
      s.text(x + 3, 160, label, { size: 6.5 });
      s.text(x + 3, 175, value, { size: 8.5 });
      x += w;
    }
    const y = table(s, 190, [
      { head: 'ORDER QTY', x: 40, w: 56, align: 'right', value: (i) => `${i.quantity}${i.unit.toLowerCase()}` },
      { head: 'SHIP QTY', x: 96, w: 52, align: 'right', value: (i) => `${i.quantity}${i.unit.toLowerCase()}` },
      { head: 'DESCRIPTION', x: 156, w: 236, value: (i) => `${i.description}` },
      { head: 'UNIT PRICE', x: 392, w: 84, align: 'right', value: (i) => priceText(i.price) },
      { head: 'EXT PRICE', x: 476, w: 96, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { size: 8.5, bottom: 742, onNextPage: top, head: { rules: true, size: 7 }, gap: 4 });
    let from = y + 14;
    if (from > 690) {
      s.nextPage();
      from = top(s) + 20;
    }
    totals(s, from, 410, 570, [['Subtotal', money(v.subtotal)], ['S&H Charges', money(v.freight)], ['Sales Tax', money(v.tax)], ['Amount Due', usd(v.total), true]], { leading: 13 });
    return ['supplierTaxId', 'supplierEmail', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('page-totals', { pools, goods: 'office', items: [34, 44], taxRate: 5.5, number: (r) => `${r.int(20, 26)}-${r.digits(5)}`, freight: [8, 60] }, (s, v) => {
    const head = (sheet: Sheet, page: number) => {
      sheet.text(40, 46, v.supplier.name, { size: 15, bold: true, face: 'serif' });
      sheet.text(572, 46, `Invoice ${v.number}`, { size: 12, bold: true, align: 'right' });
      sheet.text(572, 60, `Page ${page}`, { align: 'right' });
      return 76;
    };
    head(s, 1);
    stack(s, 40, 60, [...address(v.supplier), v.supplier.web, `Customer service ${v.supplier.phone}`]);
    stack(s, 572, 74, [`Invoice date ${dateText(v.date, 'Mon d, yyyy')}`, `Due date ${dateText(v.due, 'Mon d, yyyy')}`, `Your PO ${v.order}`], { align: 'right' });
    s.text(40, 130, 'Invoice to', { bold: true });
    stack(s, 40, 143, [v.buyer.name, ...address(v.buyer)]);
    s.text(300, 130, 'Deliver to', { bold: true });
    stack(s, 300, 143, [v.shipTo.name, ...address(v.shipTo)]);
    const columns: Column[] = [
      { head: 'Item no.', x: 40, w: 66, value: (i) => i.code },
      { head: 'Item description', x: 106, w: 246, value: (i) => i.description },
      { head: 'Qty', x: 352, w: 46, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit', x: 404, w: 34, value: (i) => i.unit },
      { head: 'Price', x: 438, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Total', x: 498, w: 74, align: 'right', value: (i) => money(i.amount) },
    ];
    let y = table(s, 190, columns, v.items.slice(0, 22), { head: { rules: true } });
    const first = v.items.slice(0, 22).reduce((sum, i) => sum + i.amount, 0);
    s.text(440, y + 16, 'Page total', { bold: true });
    s.text(570, y + 16, money(first), { align: 'right', bold: true });
    s.text(40, y + 16, 'Continued on next page', { italic: true });
    s.nextPage();
    y = table(s, head(s, 2), columns, v.items.slice(22), { head: { rules: true } });
    totals(s, y + 20, 440, 570, [['Subtotal', money(v.subtotal)], ['Delivery', money(v.freight)], ['Tax 5.5%', money(v.tax)], ['Total USD', money(v.total), true]]);
    return ['supplierTaxId', 'supplierEmail', 'routingNumber', 'accountNumber'];
  }),

  layout('lab-supplies', { pools, goods: 'medical', taxRate: 0, freight: [25, 95], number: (r) => `9${r.digits(8)}` }, (s, v, r) => {
    s.box(0, 0, 612, 62, { fill: '#123a63' });
    s.text(40, 38, v.supplier.name, { size: 17, bold: true, color: '#ffffff' });
    s.text(572, 38, 'INVOICE', { size: 15, bold: true, align: 'right', color: '#ffffff' });
    s.text(40, 78, `${address(v.supplier).join(', ')}   Toll free ${v.supplier.phone}   ${v.supplier.email}   FEIN ${v.supplier.taxId}`, { size: 7.5 });
    const rows: [string, string][] = [['Invoice #', v.number], ['Invoice date', dateText(v.date, 'dd-Mon-yyyy')], ['Payment due', dateText(v.due, 'dd-Mon-yyyy')], ['PO #', v.order], ['Sales order #', r.digits(7)], ['Customer #', v.customer]];
    rows.forEach(([label, value], i) => {
      s.text(370, 104 + i * 13, label, { color: '#555555' });
      s.text(572, 104 + i * 13, value, { bold: i < 3, align: 'right' });
    });
    s.text(40, 104, 'Bill to', { bold: true, color: '#123a63' });
    stack(s, 40, 117, [v.buyer.name, 'Accounts Payable', ...address(v.buyer)]);
    s.text(205, 104, 'Ship to', { bold: true, color: '#123a63' });
    stack(s, 205, 117, [v.shipTo.name, 'Receiving dock 2', ...address(v.shipTo)]);
    const y = table(s, 196, [
      { head: 'Cat. no.', x: 40, w: 62, value: (i) => i.code },
      { head: 'Description', x: 102, w: 214, value: (i) => i.description },
      { head: 'Lot', x: 316, w: 56, value: () => `L${r.digits(5)}` },
      { head: 'Qty', x: 372, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: 'UOM', x: 416, w: 32, value: (i) => i.unit },
      { head: 'Unit price', x: 448, w: 56, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Extended', x: 504, w: 68, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { zebra: '#eef3f8', head: { fill: '#123a63', color: '#ffffff' }, below: (_, i) => (i % 2 ? [`Exp ${dateText(day(v, 400), 'mm/dd/yyyy')}`] : []) });
    totals(s, y + 22, 420, 570, [['Merchandise total', money(v.subtotal)], ['Shipping & handling', money(v.freight)], ['Sales tax (exempt)', money(v.tax)], ['Invoice total', usd(v.total), true]]);
    s.box(40, 660, 532, 74, { stroke: '#123a63' });
    s.text(50, 675, 'Pay by ACH', { bold: true });
    stack(s, 50, 689, [`Bank: ${v.bank.name}`, `Routing number: ${v.bank.routing}`, `Account number: ${v.bank.account}`]);
    s.text(300, 675, 'Pay by check', { bold: true });
    stack(s, 300, 689, [v.supplier.name, 'P.O. Box 88120', `${v.supplier.city}, ${v.supplier.state} ${v.supplier.zip}`]);
    return ['taxRate'];
  }),

  layout('concrete-tickets', { pools, goods: 'building', taxRate: 7, terms: 10, wholeUnits: false, number: (r) => r.digits(6), order: (r) => `JOB ${r.digits(4)}` }, (s, v, r) => {
    s.text(306, 50, v.supplier.name.toUpperCase(), { size: 18, bold: true, align: 'center' });
    s.text(306, 64, `${address(v.supplier).join(' - ')} - ${v.supplier.phone}`, { align: 'center' });
    s.box(430, 84, 142, 60, { stroke: '#000000' });
    stack(s, 436, 98, [`INVOICE # ${v.number}`, `DATE ${dateText(v.date, 'm/d/yy')}`, `DUE ${dateText(v.due, 'm/d/yy')}`], { size: 10, leading: 17 });
    s.text(40, 98, 'SOLD TO', { size: 8 });
    stack(s, 40, 112, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    s.text(40, 166, `Job site: ${v.shipTo.street}, ${v.shipTo.city}`);
    const y = table(s, 180, [
      { head: 'Date', x: 40, w: 54, value: (_, i) => dateText(day(v, -8 + i), 'm/d/yy') },
      { head: 'Ticket', x: 94, w: 52, value: () => r.digits(6) },
      { head: 'Product', x: 146, w: 206, value: (i) => i.description },
      { head: 'Quantity', x: 352, w: 60, align: 'right', value: (i) => i.quantity.toFixed(2) },
      { head: 'UM', x: 418, w: 28, value: (i) => i.unit },
      { head: 'Price', x: 446, w: 54, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Extension', x: 500, w: 72, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { grid: true });
    totals(s, y + 22, 440, 570, [['Subtotal', usd(v.subtotal)], ['7% sales tax', usd(v.tax)], ['INVOICE TOTAL', usd(v.total), true]]);
    s.text(40, 740, 'A finance charge of 1.5% per month is added after 30 days. Returned checks $35.00.', { size: 7.5 });
    return ['supplierTaxId', 'supplierEmail', 'orderNumber', 'freight', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  layout('produce', { pools, goods: 'food', taxRate: 0, face: 'mono', shatter: 'words', wholeUnits: false, terms: 15, number: (r) => r.digits(6), order: (r) => r.digits(5) }, (s, v) => {
    stack(s, 36, 44, [v.supplier.name, ...address(v.supplier), `TEL: ${v.supplier.phone}  FAX: ${v.supplier.fax}`]);
    stack(s, 400, 44, [`Invoice:    ${v.number}`, `Inv. date:  ${dateText(v.date, 'mm/dd/yyyy')}`, `Ship date:  ${dateText(day(v, -1), 'mm/dd/yyyy')}`, `Cust. PO:   ${v.order}`, 'Route:      12   Stop: 4']);
    s.text(36, 110, 'Bill to:');
    stack(s, 90, 110, [v.buyer.name, ...address(v.buyer)]);
    s.text(310, 110, 'Ship to:');
    stack(s, 364, 110, [v.shipTo.name, ...address(v.shipTo)]);
    const y = table(s, 160, [
      { head: 'Shipped', x: 36, w: 56, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Pack', x: 98, w: 34, value: (i) => i.unit },
      { head: 'Item', x: 132, w: 50, value: (i) => i.code },
      { head: 'Description', x: 182, w: 236, value: (i) => i.description },
      { head: 'Price', x: 418, w: 62, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 480, w: 90, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { bold: false, rules: true } });
    s.rule(480, y + 6, 570, y + 6);
    s.text(360, y + 20, 'INVOICE TOTAL');
    s.text(568, y + 20, usd(v.total), { align: 'right' });
    s.text(36, y + 20, `Total pieces: ${v.items.length * 11}`);
    s.wrap(36, 700, 'The perishable agricultural commodities listed on this invoice are sold subject to the statutory trust authorized by section 5(c) of the Perishable Agricultural Commodities Act, 1930.', 530, { size: 7 });
    return ['supplierTaxId', 'supplierEmail', 'dueDate', 'subtotal', 'freight', 'tax', 'taxRate', 'routingNumber', 'accountNumber'];
  }),

  layout('window-envelope', { pools, goods: 'industrial', taxRate: 6, number: (r) => `IN${r.digits(6)}`, freight: [10, 50] }, (s, v) => {
    // The buyer stands first, where the envelope has its window.
    stack(s, 60, 110, [v.buyer.name, ...address(v.buyer)], { size: 10.5 });
    s.text(360, 52, v.supplier.name, { size: 12, bold: true });
    stack(s, 360, 65, [...address(v.supplier), `Telephone: ${v.supplier.phone}`, `E-mail: ${v.supplier.email}`]);
    const rows: [string, string][] = [['Invoice number', v.number], ['Invoice date', dateText(v.date, 'mm-dd-yyyy')], ['Customer order', v.order], ['Net due date', dateText(v.due, 'mm-dd-yyyy')]];
    rows.forEach(([label, value], i) => {
      s.text(360, 130 + i * 13, label);
      s.text(460, 130 + i * 13, value);
    });
    const y = table(s, 205, [
      { head: 'Pos', x: 40, w: 26, value: (_, i) => String((i + 1) * 10) },
      { head: 'Material', x: 66, w: 66, value: (i) => i.code },
      { head: 'Description', x: 132, w: 220, value: (i) => i.description },
      { head: 'Quantity', x: 352, w: 56, align: 'right', value: (i) => `${i.quantity}` },
      { head: 'Unit', x: 412, w: 30, value: (i) => i.unit },
      { head: 'Price', x: 442, w: 56, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Net value', x: 498, w: 74, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { head: { rules: true } });
    totals(s, y + 20, 400, 570, [['Net amount', money(v.subtotal)], ['Freight', money(v.freight)], ['Sales tax 6.000 %', money(v.tax)], ['Total amount', `${money(v.total)} USD`, true]]);
    return ['supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  layout('footer-only-sender', { pools, goods: 'building', taxRate: 8.875, number: (r) => `${r.digits(8)}` }, (s, v) => {
    // The name at the top is part of a picture, so the text has it only at the foot.
    s.box(40, 30, 130, 40, { fill: '#c9d6df' });
    s.text(572, 54, 'Invoice', { size: 20, align: 'right' });
    s.text(40, 100, 'Invoice to:');
    stack(s, 40, 113, [v.buyer.name, ...address(v.buyer)], { size: 10 });
    const rows: [string, string][] = [['Invoice no', v.number], ['Date', dateText(v.date, 'mm/dd/yyyy')], ['Order no', v.customer], ['Your PO no', v.order], ['Pay by', dateText(v.due, 'mm/dd/yyyy')]];
    rows.forEach(([label, value], i) => {
      s.text(430, 100 + i * 13, label);
      s.text(572, 100 + i * 13, value, { align: 'right' });
    });
    const y = table(s, 190, [
      { head: 'Product', x: 40, w: 70, value: (i) => i.code },
      { head: 'Details', x: 110, w: 250, value: (i) => i.description },
      { head: 'Qty', x: 360, w: 50, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Each', x: 410, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Line total', x: 480, w: 92, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { rules: true });
    totals(s, y + 22, 400, 570, [['Total before tax', usd(v.subtotal)], ['NY sales tax (8.875%)', usd(v.tax)], ['Total to pay', usd(v.total), true]]);
    s.rule(40, 735, 572, 735, 0.5);
    s.text(306, 748, `${v.supplier.name} | ${address(v.supplier).join(', ')}`, { size: 7.5, align: 'center' });
    s.text(306, 758, `${v.supplier.phone} | ${v.supplier.email} | ${v.supplier.web} | EIN ${v.supplier.taxId}`, { size: 7.5, align: 'center' });
    return ['freight', 'routingNumber', 'accountNumber'];
  }),

  layout('split-tax', { pools, goods: 'office', taxRate: 7.25 }, (s, v) => {
    const state = Math.round((v.subtotal * 6) / 100);
    const county = v.tax - state;
    s.text(40, 52, v.supplier.name, { size: 16, bold: true, color: '#204080' });
    stack(s, 40, 66, [...address(v.supplier), `Tel: ${v.supplier.phone}`, v.supplier.email]);
    stack(s, 400, 52, [`Invoice number: ${v.number}`, `Invoice date: ${dateText(v.date, 'Month d, yyyy')}`, `Payment due date: ${dateText(v.due, 'Month d, yyyy')}`, `Purchase order: ${v.order}`]);
    s.text(40, 130, 'Bill To:', { bold: true });
    stack(s, 40, 143, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 190, [
      { head: 'SKU', x: 40, w: 70, value: (i) => i.code },
      { head: 'Product', x: 110, w: 240, value: (i) => i.description },
      { head: 'Price', x: 350, w: 70, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Quantity', x: 420, w: 60, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Amount', x: 480, w: 92, align: 'right', value: (i) => usd(i.amount) },
    ], v.items, { head: { fill: '#204080', color: '#ffffff' }, zebra: '#f2f5fa' });
    totals(s, y + 22, 390, 570, [['Subtotal', usd(v.subtotal)], ['State tax (6%)', usd(state)], ['County tax (1.25%)', usd(county)], ['Grand total', usd(v.total), true]]);
    return ['supplierTaxId', 'freight', 'routingNumber', 'accountNumber'];
  }),

  layout('per-hundred', { pools, goods: 'industrial', taxRate: 6.875, items: [3, 6], number: (r) => `${r.digits(6)}-00`, order: (r) => `${r.pick(['MRO', 'TR', 'KX'])}${r.digits(5)}` }, (s, v) => {
    // Prices per hundred pieces, so quantity times price is a hundred times the amount.
    const items = v.items.map((i) => ({ ...i, quantity: i.quantity * 10, price: Math.round(i.price * 1000) / 100, unit: 'C' })).map((i) => ({ ...i, amount: cents((i.price * i.quantity) / 100) }));
    const subtotal = items.reduce((sum, i) => sum + i.amount, 0);
    const tax = Math.round((subtotal * v.taxRate) / 100);
    const w: Invoice = { ...v, items, subtotal, tax, total: subtotal + tax };
    s.text(40, 48, w.supplier.name, { size: 14, bold: true });
    stack(s, 40, 61, [...address(w.supplier), `Phone ${w.supplier.phone} · Fax ${w.supplier.fax}`]);
    s.text(572, 48, 'INVOICE', { size: 14, align: 'right', bold: true });
    const heads: [string, string][] = [['Invoice No', w.number], ['Inv Date', dateText(w.date, 'mm/dd/yyyy')], ['PO Number', w.order], ['Due Date', dateText(w.due, 'mm/dd/yyyy')]];
    heads.forEach(([label, value], i) => {
      s.text(330 + i * 62, 75, label, { size: 7.5, bold: true });
      s.text(330 + i * 62, 87, value, { size: 8 });
    });
    s.text(40, 115, 'Sold To:', { bold: true });
    stack(s, 84, 115, [w.buyer.name, ...address(w.buyer)]);
    const y = table(s, 165, [
      { head: 'Ln', x: 40, w: 22, value: (_, i) => String(i + 1) },
      { head: 'Part number', x: 62, w: 76, value: (i) => i.code },
      { head: 'Description', x: 138, w: 214, value: (i) => i.description },
      { head: 'Shipped', x: 352, w: 54, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Net price', x: 406, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Per', x: 472, w: 24, value: (i) => i.unit },
      { head: 'Ext. amount', x: 496, w: 76, align: 'right', value: (i) => money(i.amount) },
    ], items, { head: { rules: true } });
    totals(s, y + 24, 430, 570, [['Sub Total', money(subtotal)], ['Tax', money(tax)], ['Invoice Amount', usd(w.total), true]]);
    return truthOf(w, ['supplierTaxId', 'supplierEmail', 'freight', 'taxRate', 'routingNumber', 'accountNumber']);
  }),

  layout('fees-and-fuel', { pools, goods: 'building', taxRate: 6.5, freight: [45, 190], items: [3, 6] }, (s, v) => {
    const fuel = 1875;
    const handling = 950;
    const w = { ...v, total: v.total + fuel + handling };
    s.text(40, 50, w.supplier.name, { size: 15, bold: true });
    s.text(40, 63, `${address(w.supplier).join(', ')} • ${w.supplier.phone} • ${w.supplier.web}`, { size: 8.5 });
    s.rule(40, 70, 572, 70);
    stack(s, 40, 88, [`Invoice No.: ${w.number}`, `Invoice Date: ${dateText(w.date, 'm/d/yyyy')}`, `Due Date: ${dateText(w.due, 'm/d/yyyy')}`, `Customer PO #: ${w.order}`, `Order Date: ${dateText(day(w, -6), 'm/d/yyyy')}`]);
    s.text(300, 88, 'Billed to:', { bold: true });
    stack(s, 300, 101, [w.buyer.name, ...address(w.buyer)]);
    const y = table(s, 165, [
      { head: 'Description', x: 40, w: 260, value: (i) => `${i.code} ${i.description}` },
      { head: 'Unit', x: 300, w: 40, value: (i) => i.unit },
      { head: 'Qty Shipped', x: 340, w: 70, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit Cost', x: 410, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Total Cost', x: 480, w: 92, align: 'right', value: (i) => money(i.amount) },
    ], w.items, { grid: true, head: { fill: '#e8e8e8' } });
    totals(s, y + 22, 400, 570, [['Product total', money(w.subtotal)], ['Delivery charge', money(w.freight)], ['Fuel surcharge', money(fuel)], ['Handling', money(handling)], ['Sales tax', money(w.tax)], ['TOTAL DUE', usd(w.total), true]]);
    const truth = truthOf(w, ['supplierTaxId', 'supplierEmail', 'taxRate', 'routingNumber', 'accountNumber', 'itemNumber']);
    truth.lines = w.items.map((i) => ({ description: `${i.code} ${i.description}`, quantity: String(i.quantity), unitPrice: String(i.price), amount: plain(i.amount) }));
    return truth;
  }),

  layout('landscape-wide', { pools, size: [792, 612], goods: 'medical', taxRate: 9.5, freight: [20, 80], discount: 5 }, (s, v) => {
    s.text(40, 46, v.supplier.name, { size: 16, bold: true });
    stack(s, 40, 60, [...address(v.supplier), v.supplier.phone]);
    s.text(752, 46, 'TAX INVOICE', { size: 14, bold: true, align: 'right' });
    const cells: [string, string][] = [['Invoice number', v.number], ['Invoice date', dateText(v.date, 'mm/dd/yyyy')], ['Order reference', v.customer], ['PO number', v.order], ['Payment terms', v.terms], ['Due date', dateText(v.due, 'mm/dd/yyyy')]];
    cells.forEach(([label, value], i) => {
      s.text(40 + i * 119, 120, label, { size: 7.5, color: '#666666' });
      s.text(40 + i * 119, 133, value, { bold: true });
    });
    s.text(300, 60, 'Customer:', { bold: true });
    stack(s, 300, 73, [v.buyer.name, ...address(v.buyer)]);
    const y = table(s, 150, [
      { head: 'Item', x: 40, w: 70, value: (i) => i.code },
      { head: 'Description', x: 110, w: 300, value: (i) => i.description },
      { head: 'UOM', x: 410, w: 50, value: (i) => i.unit },
      { head: 'Quantity', x: 460, w: 70, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit price (USD)', x: 530, w: 110, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount (USD)', x: 640, w: 112, align: 'right', value: (i) => money(i.amount) },
    ], v.items, { zebra: '#f4f4f4', head: { rules: true } });
    totals(s, y + 20, 580, 750, [['Subtotal', money(v.subtotal)], ['Less 5% discount', money(-v.discount)], ['Freight', money(v.freight)], ['Sales tax 9.5%', money(v.tax)], ['Invoice total', usd(v.total), true]]);
    return ['supplierTaxId', 'supplierEmail', 'routingNumber', 'accountNumber'];
  }),
];
