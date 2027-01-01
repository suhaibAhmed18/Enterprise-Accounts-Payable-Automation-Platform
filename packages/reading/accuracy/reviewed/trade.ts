import { dateText, money, priceText } from '../kit/invoice.js';
import { address, stack, table, totals, type Column } from '../kit/blocks.js';
import { layout } from '../kit/layout.js';
import { cityLine, dots, later, pairs, parens, retally, strip, truth, whole } from './parts.js';
import { pools } from './pools.js';

/** Goods sold over the counter or shipped from a warehouse. */
export const trade = [
  // Small business accounting program, desktop form
  layout('h01', { pools, goods: 'janitorial', items: [3, 8], taxRate: 8.25, number: (r) => String(r.int(10240, 68999)), order: (r) => String(r.int(4100, 9899)) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'm/d/yyyy');
    sheet.text(36, 50, s.name, { size: 13, bold: true });
    stack(sheet, 36, 64, address(s), { size: 9.5 });
    sheet.text(576, 54, 'Invoice', { size: 22, bold: true, align: 'right' });
    strip(sheet, 416, 72, [{ w: 80, label: 'Date', value: day(inv.date) }, { w: 80, label: 'Invoice #', value: inv.number }], { labelSize: 9, labelHeight: 16, height: 34, size: 9.5 });
    for (const [x, head, lines] of [[36, 'Bill To', [b.name, ...address(b)]], [326, 'Ship To', [shipTo.name, 'Receiving Dock', ...address(shipTo)]]] as const) {
      sheet.box(x, 128, 250, 16, { stroke: '#555555' });
      sheet.box(x, 144, 250, 62, { stroke: '#555555' });
      sheet.text(x + 5, 139.5, head, { size: 9 });
      stack(sheet, x + 5, 157, [...lines], { size: 9.5 });
    }
    strip(sheet, 36, 222, [
      { w: 92, label: 'P.O. Number', value: inv.order }, { w: 80, label: 'Terms', value: inv.terms }, { w: 84, label: 'Due Date', value: day(inv.due) },
      { w: 54, label: 'Rep', value: random.pick(['JKL', 'MS', 'HOUSE', 'TW']) }, { w: 84, label: 'Ship', value: day(later(inv.date, -1)) },
      { w: 72, label: 'Via', value: random.pick(['Our Truck', 'Will Call', 'Ground']) }, { w: 74, label: 'Project', value: '' },
    ], { labelSize: 9, labelHeight: 16, height: 34 });
    const columns: Column[] = [
      { head: 'Quantity', x: 36, w: 56, align: 'right', headAlign: 'center', value: (i) => String(i.quantity) },
      { head: 'Item Code', x: 92, w: 84, headAlign: 'center', value: (i) => i.code },
      { head: 'Description', x: 176, w: 238, headAlign: 'center', value: (i) => i.description },
      { head: 'Price Each', x: 414, w: 76, align: 'right', headAlign: 'center', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 490, w: 86, align: 'right', headAlign: 'center', value: (i) => `${money(i.amount)}T` },
    ];
    table(sheet, 268, columns, inv.items, { head: { bold: false }, gap: 3 });
    for (const c of columns) sheet.box(c.x, 268, c.w, 330, { stroke: '#555555' });
    sheet.rule(36, 286, 576, 286, 0.7, '#555555');
    sheet.wrap(40, 618, 'We appreciate your prompt payment. A 1.5% monthly service charge is added to past due accounts.', 250, { size: 9 });
    let y = 598;
    for (const [label, value, strong] of [
      ['Subtotal', money(inv.subtotal, { sign: '$' })], [`Sales Tax (${inv.taxRate}%)`, money(inv.tax, { sign: '$' })], ['Total', money(inv.total, { sign: '$' }), true],
      ['Payments/Credits', '$0.00'], ['Balance Due', money(inv.total, { sign: '$' }), true],
    ] as [string, string, boolean?][]) {
      sheet.box(326, y, 250, 20, { stroke: '#555555' });
      sheet.text(332, y + 14, label, { size: 10, bold: strong ?? false });
      sheet.text(571, y + 14, value, { size: 10, align: 'right', bold: strong ?? false });
      y += 20;
    }
    strip(sheet, 36, 712, [{ w: 110, label: 'Phone #', value: s.phone }, { w: 110, label: 'Fax #', value: s.fax }, { w: 180, label: 'E-mail', value: s.email }, { w: 140, label: 'Web Site', value: s.web }], { labelSize: 8.5, labelHeight: 15, height: 32 });
    return ['freight', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  // Distributor ERP form on two pages
  layout('h02', {
    pools, goods: 'electrical', items: [30, 32], freight: [18, 95], taxRate: 7, face: 'mono', shatter: 'lines', terms: 30,
    number: (r) => `S${r.int(1020000, 1989999)}.001`, order: (r) => `${r.int(10, 99)}-${r.int(1000, 9999)}`,
  }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    for (const item of inv.items) item.description = item.description.toUpperCase();
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    const late = inv.items.map(() => (random.chance(0.12) ? random.int(1, 20) : 0));
    const slip = { customer: String(random.int(10000, 99999)), rep: random.pick(['041 DWIGHT', '017 HOUSE', '022 CARLA']), via: random.pick(['OUR TRUCK', 'UPS GROUND', 'WILL CALL']) };
    const top = (on: typeof sheet) => {
      on.text(306, 44, s.name.toUpperCase(), { size: 14, bold: true, align: 'center' });
      on.text(306, 57, `${s.street.toUpperCase()}  ${cityLine(s).toUpperCase()}`, { size: 8, align: 'center' });
      on.text(306, 67, `PHONE ${s.phone}   FAX ${s.fax}`, { size: 8, align: 'center' });
      on.text(582, 44, 'INVOICE', { size: 13, bold: true, align: 'right' });
      strip(on, 372, 80, [{ w: 76, label: 'INVOICE DATE', value: day(inv.date) }, { w: 94, label: 'INVOICE NUMBER', value: inv.number }, { w: 40, label: 'PAGE', value: String(on.pages) }], { size: 8.5 });
      on.text(30, 132, 'BILL TO:', { size: 8 });
      stack(on, 78, 132, [b.name.toUpperCase(), 'ACCOUNTS PAYABLE', b.street.toUpperCase(), cityLine(b).toUpperCase()], { size: 8.5, leading: 11 });
      on.text(318, 132, 'SHIP TO:', { size: 8 });
      stack(on, 366, 132, [shipTo.name.toUpperCase(), shipTo.street.toUpperCase(), cityLine(shipTo).toUpperCase()], { size: 8.5, leading: 11 });
      strip(on, 30, 184, [
        { w: 62, label: 'CUSTOMER NO', value: slip.customer }, { w: 112, label: 'CUSTOMER P.O. NUMBER', value: inv.order }, { w: 82, label: 'ORDER NUMBER', value: inv.number.slice(0, 8) },
        { w: 86, label: 'SALESPERSON', value: slip.rep }, { w: 78, label: 'SHIP VIA', value: slip.via }, { w: 66, label: 'SHIP DATE', value: day(later(inv.date, -1)) }, { w: 66, label: 'TERMS', value: inv.terms.toUpperCase() },
      ], { size: 8, labelSize: 6 });
      return 224;
    };
    const columns: Column[] = [
      { head: ['ORDER', 'QTY'], x: 30, w: 36, align: 'right', value: (i, n) => String(i.quantity + late[n]!) },
      { head: ['SHIP', 'QTY'], x: 66, w: 36, align: 'right', value: (i) => String(i.quantity) },
      { head: ['B/O', 'QTY'], x: 102, w: 30, align: 'right', value: (_, n) => (late[n] ? String(late[n]) : '') },
      { head: 'PRODUCT', x: 138, w: 76, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 214, w: 196, value: (i) => i.description },
      { head: 'U/M', x: 416, w: 26, value: (i) => i.unit },
      { head: ['UNIT', 'PRICE'], x: 442, w: 62, align: 'right', value: (i) => priceText(i.price) },
      { head: ['EXTENDED', 'AMOUNT'], x: 504, w: 78, align: 'right', value: (i) => money(i.amount) },
    ];
    const end = table(sheet, top(sheet), columns, inv.items, { size: 8, leading: 10, gap: 5, bottom: 668, head: { bold: false, rules: true, size: 7.5 }, onNextPage: top });
    sheet.text(214, end + 16, '*** END OF INVOICE ***', { size: 8 });
    strip(sheet, 182, 690, [
      { w: 100, label: 'MERCHANDISE', value: money(inv.subtotal) }, { w: 80, label: 'FREIGHT', value: money(inv.freight) },
      { w: 90, label: 'SALES TAX', value: money(inv.tax) }, { w: 130, label: 'PLEASE PAY THIS AMOUNT', value: money(inv.total) },
    ], { size: 9.5 });
    sheet.text(30, 740, 'NO RETURNS WITHOUT AUTHORIZATION. CLAIMS FOR SHORTAGE MUST BE MADE WITHIN 5 DAYS OF RECEIPT.', { size: 7 });
    return truth(inv, ['dueDate', 'taxRate', 'supplierEmail', 'supplierTaxId', 'routingNumber', 'accountNumber'], { supplierName: s.name.toUpperCase(), billTo: b.name.toUpperCase() });
  }),

  // Medical distributor, tax exempt buyer, ACH details
  layout('h03', { pools, goods: 'medical', items: [4, 9], freight: [12, 60], terms: 45, shatter: 'words', number: (r) => String(r.int(71000000, 79999999)), order: (r) => `PO${r.digits(7)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    sheet.text(306, 46, s.name, { size: 17, bold: true, align: 'center', color: '#0b5d6b' });
    sheet.text(306, 60, `${s.street}, ${cityLine(s)}`, { size: 8.5, align: 'center' });
    sheet.text(306, 71, `Tel ${parens(s.phone)}  |  Fax ${parens(s.fax)}  |  ${s.email}`, { size: 8.5, align: 'center' });
    sheet.box(36, 80, 540, 18, { fill: '#0b5d6b' });
    sheet.text(306, 93, 'INVOICE', { size: 12, bold: true, align: 'center', color: '#ffffff' });
    sheet.text(36, 118, 'BILL TO', { size: 8, bold: true, color: '#0b5d6b' });
    stack(sheet, 36, 131, [b.name, 'Attn: Accounts Payable', ...address(b), `Phone: ${parens(b.phone)}`], { size: 9 });
    sheet.text(206, 118, 'SHIP TO', { size: 8, bold: true, color: '#0b5d6b' });
    stack(sheet, 206, 131, [shipTo.name, 'Central Supply, Dock 2', ...address(shipTo)], { size: 9 });
    pairs(sheet, 118, 386, 576, [
      ['Invoice Number:', inv.number], ['Invoice Date:', day(inv.date)], ['Account Number:', String(random.int(200000, 899999))], ['Purchase Order:', inv.order],
      ['Sales Order:', String(random.int(3000000, 3999999))], ['Ship Date:', day(later(inv.date, -1))], ['Payment Terms:', inv.terms], ['Payment Due:', day(inv.due)],
    ], { valueAlign: 'right', labelStyle: { bold: true }, leading: 12.5 });
    const lots = inv.items.map(() => `Lot: ${random.pick(['K', 'M', 'T'])}${random.digits(5)}   Exp: ${random.int(2027, 2029)}-${String(random.int(1, 12)).padStart(2, '0')}`);
    const y = table(sheet, 228, [
      { head: 'Line', x: 36, w: 28, align: 'center', value: (_, n) => String(n + 1) },
      { head: 'Catalog No.', x: 64, w: 66, value: (i) => i.code },
      { head: 'Description', x: 130, w: 230, value: (i) => i.description },
      { head: 'UOM', x: 360, w: 34, align: 'center', value: (i) => i.unit },
      { head: 'Qty', x: 394, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit Price', x: 434, w: 64, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Extension', x: 498, w: 78, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { size: 8.5, gap: 6, zebra: '#eef5f6', head: { fill: '#d5e7ea' }, below: (_, n) => [lots[n]!] });
    sheet.rule(36, y, 576, y, 0.7, '#0b5d6b');
    totals(sheet, y + 18, 400, 572, [
      ['Merchandise Subtotal', money(inv.subtotal, { sign: '$' })], ['Freight', money(inv.freight, { sign: '$' })], ['Sales Tax', '$0.00'], ['Total Amount Due', money(inv.total, { sign: '$' }), true],
    ], { size: 9.5 });
    sheet.text(36, y + 18, `Tax exempt certificate on file: ${b.state}-${random.digits(6)}`, { size: 8.5 });
    sheet.box(36, 648, 540, 74, { stroke: '#0b5d6b' });
    sheet.text(44, 662, 'PAY ELECTRONICALLY (ACH)', { size: 8.5, bold: true, color: '#0b5d6b' });
    pairs(sheet, 676, 44, 130, [['Bank:', inv.bank.name], ['ABA Routing No.:', inv.bank.routing], ['Bank Account No.:', inv.bank.account]], { size: 8.5 });
    sheet.text(330, 662, 'PAY BY CHECK', { size: 8.5, bold: true, color: '#0b5d6b' });
    stack(sheet, 330, 676, [s.name, `P.O. Box ${random.int(1000, 9899)}`, cityLine(s)], { size: 8.5 });
    sheet.text(306, 742, `Federal Tax ID ${s.taxId}   Returns need an RGA number. Page 1 of 1`, { size: 7.5, align: 'center' });
    return ['taxRate'];
  }),

  // Laboratory supplier, quantity first, discount and hazmat fee
  layout('h04', { pools, goods: 'lab', items: [3, 7], discount: 5, freight: [15, 80], taxRate: 6.25, shatter: 'letters', number: (r) => `9${r.digits(7)}`, order: (r) => `${r.pick(['R', 'LAB'])}-${r.int(20000, 89999)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'dd-Mon-yyyy');
    const fee = random.pick([2450, 3500, 2895]);
    retally(inv, { fees: fee });
    sheet.text(36, 60, 'Invoice', { size: 26, color: '#444444' });
    sheet.text(576, 48, s.name, { size: 14, bold: true, align: 'right', color: '#7a1f3d' });
    stack(sheet, 576, 61, [...address(s), `Customer care ${s.phone}`, s.email], { size: 8.5, align: 'right' });
    sheet.rule(36, 108, 576, 108, 1.4, '#7a1f3d');
    sheet.text(36, 124, 'Invoice to', { size: 8, color: '#777777' });
    stack(sheet, 36, 137, [b.name, 'Accounts Payable', ...address(b)], { size: 9.5 });
    sheet.text(306, 124, 'Deliver to', { size: 8, color: '#777777' });
    stack(sheet, 306, 137, [shipTo.name, `Receiving, Bldg ${random.int(1, 9)}`, ...address(shipTo)], { size: 9.5 });
    sheet.box(36, 196, 540, 36, { fill: '#f3f0ee' });
    sheet.text(42, 210, `Invoice No: ${inv.number}`, { bold: true });
    sheet.text(222, 210, `Invoice Date: ${day(inv.date)}`);
    sheet.text(402, 210, `Due Date: ${day(inv.due)}`);
    sheet.text(42, 224, `Your PO: ${inv.order}`);
    sheet.text(222, 224, `Our Order: ${random.int(4000000, 4999999)}`);
    sheet.text(402, 224, `Shipped: ${day(later(inv.date, -2))}`);
    const y = table(sheet, 246, [
      { head: 'Qty', x: 36, w: 34, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit', x: 74, w: 32, value: (i) => i.unit },
      { head: 'Cat. No.', x: 106, w: 84, value: (i) => i.code },
      { head: 'Product', x: 190, w: 226, value: (i) => i.description },
      { head: 'Price (USD)', x: 416, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Net (USD)', x: 486, w: 90, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { rules: true, gap: 9, head: { rules: true, bold: true, size: 8.5 } });
    const end = totals(sheet, y + 20, 380, 574, [
      ['Product Total', money(inv.subtotal)], ['Contract Discount 5%', money(-inv.discount)], ['Hazardous Material Handling', money(fee)], ['Shipping', money(inv.freight)],
      [`Tax ${inv.taxRate}%`, money(inv.tax)], ['Total USD', money(inv.total), true],
    ]);
    sheet.rule(380, end - 26, 576, end - 26, 0.7, '#7a1f3d');
    sheet.text(36, 650, 'Wire or ACH payments', { bold: true });
    stack(sheet, 36, 663, [`${inv.bank.name}, for credit to ${s.name}`, `ABA ${inv.bank.routing}   Account ${inv.bank.account}`, `Please quote invoice ${inv.number} with your payment.`]);
    sheet.wrap(36, 716, 'Products are for research use only. Sales tax is charged on goods after discount. Title passes to the buyer on delivery to the carrier. Overdue amounts bear interest at 1% per month.', 540, { size: 7.5, color: '#666666' });
    return truth(inv, ['supplierTaxId']);
  }),

  // Food wholesaler, long delivery invoice on legal paper
  layout('h05', { pools, goods: 'food', items: [20, 32], size: [612, 1008], face: 'mono', taxRate: 0, terms: 14, number: (r) => String(r.int(2100000, 2999999)) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'm/d/yy');
    const fuel = random.pick([695, 850, 1200]);
    inv.items.sort((a, c) => Number(a.code) - Number(c.code));
    retally(inv, { fees: fuel });
    sheet.text(30, 46, s.name.toUpperCase(), { size: 13, bold: true });
    stack(sheet, 30, 59, [s.street.toUpperCase(), cityLine(s).toUpperCase(), `ORDER DESK ${parens(s.phone)}`], { size: 8.5 });
    sheet.text(582, 46, `INVOICE ${inv.number}`, { size: 13, bold: true, align: 'right' });
    stack(sheet, 582, 60, [`INVOICE DATE ${day(inv.date)}`, `DUE DATE ${day(inv.due)}`, `TERMS ${inv.terms.toUpperCase()} DAYS`], { size: 8.5, align: 'right' });
    sheet.rule(30, 92, 582, 92);
    sheet.text(30, 106, 'SOLD TO', { size: 8 });
    stack(sheet, 80, 106, [b.name.toUpperCase(), b.street.toUpperCase(), cityLine(b).toUpperCase(), parens(b.phone)], { size: 9 });
    pairs(sheet, 106, 400, 480, [['CUSTOMER', String(random.int(10000, 99999))], ['ROUTE/STOP', `${random.int(10, 48)} / ${random.int(1, 19)}`], ['DRIVER', random.pick(['R. TATE', 'L. OKAFOR', 'J. BLUM'])], ['SALES REP', random.pick(['212 KERN', '108 ADLER'])]], { size: 9, leading: 11.7 });
    const y = table(sheet, 160, [
      { head: 'ITEM', x: 30, w: 44, value: (i) => i.code },
      { head: 'ORD', x: 74, w: 34, align: 'right', value: (i) => String(i.quantity) },
      { head: 'SHP', x: 108, w: 34, align: 'right', value: (i) => String(i.quantity) },
      { head: 'PACK SIZE', x: 152, w: 70, value: (i) => i.unit },
      { head: 'DESCRIPTION', x: 222, w: 200, value: (i) => i.description },
      { head: 'PRICE', x: 422, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'EXTENSION', x: 492, w: 90, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { size: 9, gap: 6, head: { rules: true, bold: false } });
    sheet.rule(30, y + 4, 582, y + 4);
    sheet.text(30, y + 20, `TOTAL PIECES ${whole(inv.items.reduce((n, i) => n + i.quantity, 0))}`, { size: 9 });
    totals(sheet, y + 20, 380, 580, [['SUBTOTAL', money(inv.subtotal)], ['FUEL SURCHARGE', money(fuel)], ['TAX', '0.00'], ['INVOICE TOTAL', money(inv.total), true]], { size: 9.5 });
    sheet.text(30, 920, 'RECEIVED BY ______________________________   CASES ________   TIME ________', { size: 8.5 });
    sheet.wrap(30, 942, 'CHECK YOUR ORDER BEFORE THE DRIVER LEAVES. SHORTAGES AND DAMAGE MUST BE NOTED ON THIS INVOICE. PERISHABLE GOODS MAY NOT BE RETURNED AFTER DELIVERY. SELLER KEEPS A TRUST CLAIM ON PRODUCE UNTIL PAID IN FULL.', 552, { size: 7.5 });
    return truth(inv, ['orderNumber', 'supplierEmail', 'supplierTaxId', 'freight', 'taxRate', 'routingNumber', 'accountNumber'], { supplierName: s.name.toUpperCase(), billTo: b.name.toUpperCase() });
  }),

  // Packaging company, modern ERP document, name only at the foot of the page
  layout('h06', { pools, goods: 'packaging', items: [25, 26], taxRate: 5.5, terms: 30, number: (r) => `PSI-${r.int(103000, 128999)}`, order: (r) => String(r.int(4500100000, 4500999999)) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'Month d, yyyy');
    const off = inv.items.map(() => random.pick([0, 0, 0, 5, 10]));
    inv.items.forEach((item, n) => (item.amount = Math.round((item.amount * (100 - off[n]!)) / 100)));
    retally(inv);
    const foot = (on: typeof sheet) => {
      on.rule(50, 716, 562, 716, 0.5, '#999999');
      const grey = { size: 7, color: '#555555', leading: 9.5 };
      stack(on, 50, 727, [s.name, s.street, cityLine(s)], grey);
      stack(on, 230, 727, [`Phone No.  ${s.phone}`, `Email  ${s.email}`, `Home Page  ${s.web}`], grey);
      stack(on, 410, 727, [`Bank  ${inv.bank.name}`, `Routing No.  ${inv.bank.routing}`, `Account No.  ${inv.bank.account}`], grey);
    };
    sheet.box(478, 36, 84, 40, { fill: '#2e6f57' });
    sheet.box(490, 46, 20, 20, { fill: '#ffffff' });
    sheet.box(516, 46, 34, 20, { stroke: '#ffffff', thickness: 2 });
    sheet.text(50, 58, `Invoice ${inv.number}`, { size: 17, color: '#2e6f57' });
    sheet.text(50, 72, 'Page 1', { size: 8 });
    stack(sheet, 50, 106, [b.name, 'Accounts Payable', ...address(b)], { size: 9.5 });
    sheet.text(330, 94, 'Ship-to Address', { size: 8, bold: true });
    stack(sheet, 330, 106, [shipTo.name, ...address(shipTo)], { size: 9.5 });
    const cells = [
      ['Document Date', day(inv.date)], ['Due Date', day(inv.due)], ['Payment Terms', `${inv.terms} days`], ['Shipment Method', random.pick(['Common carrier', 'Customer pickup'])],
      ['Your PO No.', inv.order], ['Order No.', `SO-${random.int(101000, 131000)}`], ['Customer No.', `C${random.digits(5)}`], ['Salesperson', random.pick(['Dana Whitlock', 'Ruben Hsu'])],
    ] as const;
    cells.forEach(([label, value], n) => {
      sheet.text(50 + (n % 4) * 130, 176 + Math.floor(n / 4) * 30, label, { size: 8, bold: true, color: '#2e6f57' });
      sheet.text(50 + (n % 4) * 130, 187 + Math.floor(n / 4) * 30, value);
    });
    foot(sheet);
    const y = table(sheet, 236, [
      { head: 'No.', x: 50, w: 58, value: (i) => i.code },
      { head: 'Description', x: 108, w: 186, value: (i) => i.description },
      { head: 'Quantity', x: 294, w: 46, align: 'right', value: (i) => whole(i.quantity) },
      { head: ['Unit of', 'Measure'], x: 346, w: 42, value: (i) => i.unit },
      { head: ['Unit Price', 'Excl. Tax'], x: 388, w: 54, align: 'right', value: (i) => priceText(i.price) },
      { head: ['Disc.', '%'], x: 442, w: 34, align: 'right', value: (_, n) => (off[n] ? String(off[n]) : '') },
      { head: ['Line Amount', 'Excl. Tax'], x: 476, w: 86, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, {
      size: 8.5, gap: 9, bottom: 690, head: { bold: true, rules: true, size: 8 },
      onNextPage: (on) => {
        on.text(50, 50, `Invoice ${inv.number}`, { size: 11, color: '#2e6f57' });
        on.text(50, 62, `Page ${on.pages}`, { size: 8 });
        foot(on);
        return 78;
      },
    });
    let at = y;
    if (at > 600) {
      sheet.nextPage();
      sheet.text(50, 50, `Invoice ${inv.number}`, { size: 11, color: '#2e6f57' });
      sheet.text(50, 62, `Page ${sheet.pages}`, { size: 8 });
      foot(sheet);
      at = 78;
    }
    totals(sheet, at + 20, 360, 560, [['Total USD Excl. Tax', money(inv.subtotal)], [`${inv.taxRate.toFixed(1)}% Tax`, money(inv.tax)], ['Total USD Incl. Tax', money(inv.total), true]]);
    return ['freight', 'supplierTaxId'];
  }),

  // Office products on a wide page, with list price, discount and tax flags
  layout('h07', { pools, goods: 'office', items: [5, 11], size: [792, 612], shatter: 'words', taxRate: 8.1, freight: [8, 35], number: (r) => `${r.int(310000, 389999)}-0`, order: (r) => r.pick(['VERBAL ', 'REQ ', '']) + r.int(7000, 9899) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    const off = inv.items.map(() => random.pick([20, 30, 35, 40]));
    const list = inv.items.map((i, n) => Math.round((i.price / (100 - off[n]!)) * 10000) / 100);
    const exempt = inv.items.map((i) => i.code === 'DM-81200' || i.code === 'DM-81455');
    const free = inv.items.reduce((sum, i, n) => sum + (exempt[n] ? i.amount : 0), 0);
    retally(inv, { taxable: inv.subtotal - free });
    sheet.text(36, 48, s.name, { size: 18, bold: true, color: '#b3541e' });
    sheet.text(36, 62, `${s.street}  ${cityLine(s)}  ${dots(s.phone)}  ${s.email}`, { size: 8.5 });
    sheet.text(756, 50, 'INVOICE', { size: 18, bold: true, align: 'right' });
    strip(sheet, 36, 76, [
      { w: 90, label: 'INVOICE NO.', value: inv.number }, { w: 80, label: 'INVOICE DATE', value: day(inv.date) }, { w: 80, label: 'ACCOUNT', value: String(random.int(10000, 99999)) }, { w: 110, label: 'CUSTOMER PO', value: inv.order },
      { w: 90, label: 'ORDER NO.', value: String(random.int(310000, 389999)) }, { w: 110, label: 'ORDERED BY', value: random.pick(['FRONT OFFICE', 'M. REYES', 'PURCHASING']) }, { w: 90, label: 'TERMS', value: inv.terms }, { w: 70, label: 'PAGE', value: '1 OF 1' },
    ], { fill: '#f6e3d8' });
    sheet.text(36, 124, 'BILL TO', { size: 7.5, bold: true });
    stack(sheet, 80, 124, [b.name, ...address(b)]);
    sheet.text(400, 124, 'SHIP TO', { size: 7.5, bold: true });
    stack(sheet, 444, 124, [shipTo.name, ...address(shipTo)]);
    const y = table(sheet, 162, [
      { head: 'LN', x: 36, w: 24, align: 'center', value: (_, n) => String(n + 1) },
      { head: 'ITEM NUMBER', x: 60, w: 76, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 136, w: 230, value: (i) => i.description },
      { head: 'UM', x: 366, w: 28, align: 'center', value: (i) => i.unit },
      { head: 'ORD', x: 394, w: 36, align: 'right', value: (i) => String(i.quantity) },
      { head: 'SHIP', x: 430, w: 36, align: 'right', value: (i) => String(i.quantity) },
      { head: 'B/O', x: 466, w: 32, align: 'right', value: () => '0' },
      { head: 'LIST', x: 498, w: 58, align: 'right', value: (_, n) => priceText(list[n]!) },
      { head: 'DISC', x: 556, w: 40, align: 'right', value: (_, n) => `${off[n]}%` },
      { head: 'NET PRICE', x: 596, w: 62, align: 'right', value: (i) => priceText(i.price) },
      { head: 'EXTENDED', x: 658, w: 76, align: 'right', value: (i) => money(i.amount) },
      { head: 'TX', x: 734, w: 22, align: 'center', value: (_, n) => (exempt[n] ? 'N' : 'Y') },
    ], inv.items, { size: 8.5, gap: 6, grid: true, head: { fill: '#f6e3d8', size: 7.5 } });
    stack(sheet, 36, y + 20, [`Taxable ${money(inv.subtotal - free)}`, `Non-taxable ${money(free)}`, 'Returns accepted within 30 days in original carton.'], { size: 8.5 });
    totals(sheet, y + 20, 570, 732, [['SUBTOTAL', money(inv.subtotal)], ['DELIVERY', money(inv.freight)], [`SALES TAX ${inv.taxRate.toFixed(2)}%`, money(inv.tax)], ['INVOICE TOTAL', money(inv.total, { sign: '$' }), true]], { grid: 1, leading: 16 });
    return ['dueDate', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  // Steel yard, heat numbers under the lines, prompt payment note
  layout('h08', { pools, goods: 'steel', items: [3, 8], face: 'mono', freight: [75, 240], terms: 30, number: (r) => String(r.int(480000, 499999)), order: (r) => `${r.pick(['JOB', 'PO'])} ${r.int(2200, 2899)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'm/d/yy');
    stack(sheet, 40, 50, [s.name], { size: 15, bold: true });
    stack(sheet, 40, 63, [`${s.street}, ${cityLine(s)}`, `Office ${s.phone}  Fax ${s.fax}`], { size: 8 });
    sheet.text(40, 104, 'Sold to', { size: 8 });
    stack(sheet, 40, 116, [b.name, ...address(b)], { size: 9 });
    sheet.text(40, 160, 'Ship to', { size: 8 });
    stack(sheet, 40, 172, [shipTo.name, ...address(shipTo)], { size: 9 });
    sheet.box(360, 86, 212, 126, { stroke: '#000000' });
    sheet.text(466, 102, 'INVOICE', { size: 13, bold: true, align: 'center' });
    pairs(sheet, 118, 368, 464, [['Invoice no', inv.number], ['Date', day(inv.date)], ['Net due by', day(inv.due)], ['Cust order no', inv.order], ['Our order', `${random.int(61000, 69999)}`], ['Shipped', day(later(inv.date, -1))], ['Truck', random.pick(['Yard 2', 'Flatbed 11', 'Customer'])]], { leading: 13 });
    const heats = inv.items.map(() => `HEAT ${random.int(1, 9)}${random.pick(['T', 'K', 'B'])}${random.digits(4)}  MILL CERT ATTACHED`);
    const pounds = inv.items.map((i) => Math.round(i.quantity * i.price * 1.05));
    const y = table(sheet, 228, [
      { head: 'PCS', x: 40, w: 34, align: 'right', value: (i) => String(i.quantity) },
      { head: 'DESCRIPTION', x: 84, w: 240, value: (i) => i.description },
      { head: 'WT LBS', x: 324, w: 54, align: 'right', value: (_, n) => whole(pounds[n]!) },
      { head: 'PRICE', x: 378, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'PER', x: 454, w: 28, value: (i) => i.unit },
      { head: 'AMOUNT', x: 482, w: 90, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { gap: 8, head: { rules: true }, below: (_, n) => [heats[n]!] });
    sheet.rule(40, y + 2, 572, y + 2);
    sheet.text(84, y + 18, `TOTAL WEIGHT ${whole(pounds.reduce((n, p) => n + p, 0))} LBS`);
    const end = totals(sheet, y + 18, 378, 570, [['MATERIAL', money(inv.subtotal)], ['FREIGHT', money(inv.freight)], ['TOTAL', money(inv.total, { sign: '$' }), true]], { size: 9.5 });
    sheet.text(40, end + 16, `IF PAID BY ${day(later(inv.date, 10))} YOU MAY DEDUCT ${money(Math.round(inv.subtotal / 100), { sign: '$' })}`, { size: 9 });
    sheet.text(40, end + 29, `MATERIAL FOR RESALE. ${b.state} RESALE CERTIFICATE ON FILE.`, { size: 9 });
    sheet.text(40, 744, 'All claims must be made within 10 days. Material cut to size is not returnable.', { size: 7.5 });
    return ['tax', 'taxRate', 'itemNumber', 'supplierEmail', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  // Welding gases with several small fees
  layout('h09', { pools, goods: 'gases', items: [3, 7], shatter: 'words', taxRate: 7.75, freight: [15, 45], number: (r) => `R${r.int(10, 30)}${r.digits(5)}`, order: (r) => r.pick(['STOCK', 'SHOP', 'MAINT']) + `-${r.int(100, 999)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'Mon d, yyyy');
    const [hazmat, fuel] = [random.pick([795, 1150]), random.pick([625, 899])];
    retally(inv, { fees: hazmat + fuel });
    sheet.box(0, 0, 612, 26, { fill: '#1f2a44' });
    sheet.text(40, 62, 'INVOICE', { size: 20, bold: true, color: '#1f2a44' });
    stack(sheet, 40, 84, ['Questions about this invoice?', `Call ${parens(s.phone)}`, s.email], { size: 8.5 });
    pairs(sheet, 56, 400, 572, [['Invoice number', inv.number], ['Invoice date', day(inv.date)], ['Account', String(random.int(20000, 79999))], ['PO number', inv.order], ['Delivery ticket', String(random.int(880000, 899999))], ['Terms', inv.terms]], { valueAlign: 'right', labelStyle: { color: '#555555' } });
    sheet.box(40, 140, 258, 66, { stroke: '#1f2a44' });
    sheet.box(314, 140, 258, 66, { stroke: '#1f2a44' });
    sheet.text(46, 152, 'SOLD TO', { size: 7, bold: true });
    stack(sheet, 46, 166, [b.name, ...address(b)], { size: 9.5 });
    sheet.text(320, 152, 'DELIVERED TO', { size: 7, bold: true });
    stack(sheet, 320, 166, [shipTo.name, ...address(shipTo)], { size: 9.5 });
    const back = inv.items.map((i) => (i.unit === 'CYL' && i.code !== 'CYLRENT' ? random.int(0, i.quantity) : 0));
    const y = table(sheet, 220, [
      { head: 'Product', x: 40, w: 68, value: (i) => i.code },
      { head: 'Description', x: 108, w: 226, value: (i) => i.description },
      { head: 'Shipped', x: 334, w: 44, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Returned', x: 378, w: 46, align: 'right', value: (_, n) => String(back[n]) },
      { head: 'Unit', x: 430, w: 30, value: (i) => i.unit },
      { head: 'Price', x: 460, w: 50, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 510, w: 62, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { rules: true, gap: 8, head: { fill: '#1f2a44', color: '#ffffff' } });
    const end = totals(sheet, y + 20, 360, 570, [
      ['Subtotal', money(inv.subtotal)], ['Hazmat and safety compliance', money(hazmat)], ['Fuel surcharge', money(fuel)], ['Delivery charge', money(inv.freight)], [`Sales tax (${inv.taxRate}% on products)`, money(inv.tax)],
      ['Amount due', money(inv.total, { sign: '$' }), true],
    ]);
    sheet.rule(40, end + 30, 572, end + 30, 0.5, '#999999');
    sheet.text(40, end + 46, 'Remit payment to', { size: 8, color: '#555555' });
    stack(sheet, 40, end + 59, [s.name, `PO Box ${random.int(10000, 79999)}`, cityLine(s)], { size: 9.5, bold: true });
    sheet.wrap(330, end + 46, 'Cylinders remain the property of the seller. Lost cylinders are billed at replacement cost.', 242, { size: 8 });
    return ['dueDate', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  // Chemical distributor, boxed form, prices per pound with four decimals, wire instructions
  layout('h10', { pools, goods: 'chemical', items: [2, 5], face: 'serif', shatter: 'words', freight: [140, 480], terms: 45, number: (r) => `94${r.digits(6)}`, order: (r) => `45${r.digits(8)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    const fuel = random.int(1800, 5200);
    const drums = inv.items.map(() => random.int(1, 9));
    const fill = inv.items.map(() => random.pick([440, 500, 550, 600]));
    inv.items.forEach((item, n) => {
      item.quantity = drums[n]! * fill[n]!;
      item.amount = Math.round((Math.round(item.price * 10000) * item.quantity) / 100);
    });
    retally(inv, { fees: fuel });
    sheet.text(36, 52, s.name, { size: 14, bold: true });
    stack(sheet, 36, 66, [...address(s), `Telephone ${s.phone}`, `FEIN ${s.taxId}`], { size: 9 });
    sheet.text(576, 54, 'INVOICE', { size: 20, bold: true, align: 'right' });
    sheet.text(36, 130, 'BILL TO:', { size: 8 });
    stack(sheet, 84, 130, [b.name, 'Attention: Accounts Payable', ...address(b)], { size: 10 });
    const box = { align: 'left', labelSize: 7, labelHeight: 11, height: 28, size: 9.5, divide: false } as const;
    strip(sheet, 346, 66, [{ w: 90, label: 'INVOICE NO.', value: inv.number }, { w: 80, label: 'INVOICE DATE', value: day(inv.date) }, { w: 60, label: 'PAGE', value: '1 of 1' }], box);
    strip(sheet, 346, 94, [{ w: 130, label: 'CUSTOMER ORDER NO.', value: inv.order }, { w: 100, label: 'OUR ORDER NO.', value: String(random.int(1200000, 1299999)) }], box);
    strip(sheet, 346, 122, [{ w: 130, label: 'PAYMENT TERMS', value: `${inv.terms} days` }, { w: 100, label: 'NET DUE DATE', value: day(inv.due) }], box);
    strip(sheet, 346, 150, [{ w: 130, label: 'CARRIER', value: random.pick(['Seller fleet', 'Regional LTL']) }, { w: 100, label: 'DATE SHIPPED', value: day(later(inv.date, -3)) }], box);
    sheet.text(36, 196, 'SHIP TO:', { size: 8 });
    sheet.text(84, 196, `${shipTo.name}, ${shipTo.street}, ${cityLine(shipTo)}`, { size: 9.5 });
    const hazard: Record<string, string> = {
      104420: 'UN1791, class 8, PG III', 104735: 'UN1830, class 8, PG II', 105110: 'UN1824, class 8, PG II', 108854: 'UN1219, class 3, PG II', 110271: 'UN2014, class 5.1 (8), PG II', 112066: 'UN3264, class 8, PG III',
    };
    const batch = inv.items.map(() => `Batch ${random.int(24, 26)}-${random.digits(5)}`);
    const columns: Column[] = [
      { head: 'MATERIAL', x: 36, w: 56, value: (i) => i.code },
      { head: 'DESCRIPTION', x: 92, w: 206, value: (i) => i.description },
      { head: 'PACKAGES', x: 298, w: 66, align: 'center', value: (_, n) => `${drums[n]} drum${drums[n] === 1 ? '' : 's'}` },
      { head: 'NET QTY', x: 364, w: 50, align: 'right', value: (i) => whole(i.quantity) },
      { head: 'UOM', x: 414, w: 34, align: 'center', value: (i) => i.unit },
      { head: 'UNIT PRICE', x: 448, w: 54, align: 'right', value: (i) => i.price.toFixed(4) },
      { head: 'AMOUNT', x: 502, w: 74, align: 'right', value: (i) => money(i.amount) },
    ];
    const y = table(sheet, 212, columns, inv.items, { size: 9.5, gap: 8, grid: true, head: { size: 7.5, bold: true, fill: '#e8e8e8' }, below: (i, n) => [batch[n]!, hazard[i.code] ?? 'Not DOT regulated'] });
    totals(sheet, y + 20, 402, 570, [['TOTAL GOODS', money(inv.subtotal)], ['FREIGHT', money(inv.freight)], ['FUEL SURCHARGE', money(fuel)], ['INVOICE TOTAL USD', money(inv.total), true]], { size: 9.5 });
    sheet.text(36, 650, 'WIRE INSTRUCTIONS', { size: 9, bold: true });
    pairs(sheet, 664, 36, 136, [['Beneficiary', s.name], ['Bank', inv.bank.name], ['ABA No. (wire)', inv.bank.routing], ['Account No.', inv.bank.account]], { size: 9.5 });
    sheet.wrap(330, 650, 'Seller warrants only that the goods meet the published specification on the date of shipment. Empty returnable drums must be sent back within 90 days, freight collect.', 246, { size: 8 });
    return ['tax', 'taxRate', 'supplierEmail'];
  }),

  // Computer reseller with serial numbers
  layout('h11', { pools, goods: 'computers', items: [2, 6], shatter: 'letters', taxRate: 8.875, freight: [18, 160], terms: 30, number: (r) => `INV${r.int(200000, 299999)}`, order: (r) => `P${r.digits(6)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'm/d/yyyy');
    sheet.text(40, 56, s.name, { size: 15, bold: true, color: '#1c4fd6' });
    stack(sheet, 40, 70, [s.street, cityLine(s), dots(s.phone), s.email], { size: 8.5, color: '#444444' });
    sheet.box(372, 36, 200, 92, { fill: '#eef2fd' });
    sheet.text(382, 54, 'Invoice', { size: 14, bold: true });
    pairs(sheet, 70, 382, 564, [['Invoice #', inv.number], ['Date', day(inv.date)], ['Sales order #', `SO${random.int(180000, 189999)}`], ['Customer PO #', inv.order], ['Due date', day(inv.due)]], { valueAlign: 'right', leading: 12 });
    stack(sheet, 40, 148, ['BILL TO'], { size: 8, bold: true, color: '#1c4fd6' });
    stack(sheet, 40, 161, [b.name, ...address(b)]);
    stack(sheet, 306, 148, ['SHIP TO'], { size: 8, bold: true, color: '#1c4fd6' });
    stack(sheet, 306, 161, [shipTo.name, 'IT Department', ...address(shipTo)]);
    const serial = (n: number) => Array.from({ length: Math.min(n, 3) }, () => `${random.int(2, 9)}C${random.pick(['G', 'D', 'X'])}${random.digits(4)}${random.pick(['F', 'H', 'L'])}`).join(', ');
    const marks = inv.items.map((i) => (i.price > 200 && !i.code.startsWith('SRV') ? [`S/N: ${serial(i.quantity)}`] : []));
    const y = table(sheet, 216, [
      { head: '#', x: 40, w: 20, value: (_, n) => String(n + 1) },
      { head: 'Part number', x: 60, w: 96, value: (i) => i.code },
      { head: 'Description', x: 156, w: 220, value: (i) => i.description },
      { head: 'Qty', x: 376, w: 32, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit price', x: 408, w: 76, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Ext. price', x: 484, w: 88, align: 'right', value: (i) => money(i.amount, { sign: '$' }) },
    ], inv.items, { rules: true, gap: 10, head: { fill: '#1c4fd6', color: '#ffffff' }, below: (_, n) => marks[n]! });
    totals(sheet, y + 22, 400, 570, [['Sub-total', money(inv.subtotal, { sign: '$' })], [`Tax (${inv.taxRate}%)`, money(inv.tax, { sign: '$' })], ['Shipping', money(inv.freight, { sign: '$' })], ['Total due', money(inv.total, { sign: '$' }), true]], { size: 10 });
    sheet.text(40, y + 22, 'Payment by ACH or EFT', { bold: true });
    pairs(sheet, y + 36, 40, 110, [['Bank', inv.bank.name], ['Routing #', inv.bank.routing], ['Account #', inv.bank.account]]);
    sheet.text(306, 740, `${s.name}  |  Fed. ID ${s.taxId}  |  ${s.web}`, { size: 8, align: 'center', color: '#666666' });
    return [];
  }),
];
