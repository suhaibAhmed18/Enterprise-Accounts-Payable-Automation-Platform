import { cents, dateText, money, priceText, type Item } from '../kit/invoice.js';
import { address, stack, table, totals, type Column } from '../kit/blocks.js';
import { layout } from '../kit/layout.js';
import { cityLine, dots, later, pairs, parens, reprice, retally, row, strip, sumOf, truth, whole } from './parts.js';
import { firstNames, lastNames, pools } from './pools.js';

/** Work, rent and subscriptions rather than goods. */
export const services = [
  // Online accounting program, design studio, no tax
  layout('h12', { pools, goods: 'design', items: [2, 5], shatter: 'words', terms: 15, number: (r) => String(r.int(1012, 2480)) }, (sheet, inv) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    reprice(inv, (i) => Math.round(i.price / 5) * 5, (_, n) => [6.5, 12, 3.25, 9, 4.5][n]!);
    retally(inv);
    sheet.text(44, 56, s.name, { size: 12, bold: true });
    stack(sheet, 44, 70, [s.street, cityLine(s), parens(s.phone), s.email], { size: 9.5, leading: 12.5 });
    sheet.text(44, 148, 'INVOICE', { size: 18, color: '#3f7fa6' });
    sheet.text(44, 172, 'BILL TO', { size: 9, color: '#7a7a7a' });
    stack(sheet, 44, 185, [b.name, ...address(b)], { size: 9.5, leading: 12.5 });
    pairs(sheet, 172, 478, 486, [['INVOICE #', inv.number], ['DATE', day(inv.date)], ['DUE DATE', day(inv.due)], ['TERMS', inv.terms]], { labelAlign: 'right', labelStyle: { color: '#7a7a7a' }, size: 9.5, leading: 13.5 });
    sheet.rule(44, 238, 568, 238, 0.8, '#3f7fa6');
    const y = table(sheet, 252, [
      { head: 'DATE', x: 44, w: 70, value: (_, n) => day(later(inv.date, n * 3 - 14)) },
      { head: 'ACTIVITY', x: 114, w: 254, value: (i) => i.description },
      { head: 'QTY', x: 368, w: 44, align: 'right', value: (i) => String(i.quantity) },
      { head: 'RATE', x: 412, w: 68, align: 'right', value: (i) => priceText(i.price) },
      { head: 'AMOUNT', x: 480, w: 88, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { size: 9.5, gap: 12, head: { fill: '#dcebf3', color: '#3f7fa6', bold: false, size: 9 } });
    for (let x = 44; x < 566; x += 5) sheet.rule(x, y + 8, x + 2, y + 8, 0.6, '#9a9a9a');
    sheet.text(44, y + 30, 'Thank you for working with us.', { size: 9.5 });
    sheet.text(330, y + 31, 'BALANCE DUE', { size: 9.5, color: '#7a7a7a' });
    sheet.text(566, y + 32, money(inv.total, { sign: '$' }), { size: 15, bold: true, align: 'right' });
    return ['orderNumber', 'subtotal', 'freight', 'tax', 'taxRate', 'supplierTaxId', 'routingNumber', 'accountNumber', 'itemNumber'];
  }),

  // Print shop, long descriptions, no unit price
  layout('h13', { pools, goods: 'printing', items: [2, 4], face: 'serif', taxRate: 6, freight: [22, 140], number: (r) => String(r.int(41000, 58999)), order: (r) => `${r.int(20, 26)}-${r.int(100, 999)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'Month d, yyyy');
    reprice(inv, (i) => i.price, () => random.int(2, 30) * 250);
    retally(inv);
    sheet.text(48, 66, s.name, { size: 28, bold: true });
    sheet.text(48, 82, 'Offset and digital printing, binding and mailing', { size: 10, italic: true });
    stack(sheet, 564, 50, [s.street, cityLine(s), s.phone, s.web], { size: 9.5, align: 'right' });
    sheet.rule(48, 104, 564, 104, 2);
    sheet.text(48, 128, 'Invoice', { size: 18 });
    sheet.text(122, 128, `No. ${inv.number}`, { size: 18, bold: true });
    sheet.text(48, 152, 'Sold to', { size: 10, italic: true });
    stack(sheet, 48, 166, [b.name, `Attn: ${random.pick(firstNames)} ${random.pick(lastNames)}`, ...address(b)], { size: 10.5 });
    pairs(sheet, 152, 350, 450, [['Invoice date', day(inv.date)], ['Job number', `J${random.int(70000, 89999)}`], ['Your P.O. number', inv.order], ['Sales representative', `${random.pick(firstNames)} ${random.pick(lastNames)}`], ['Terms', inv.terms]], { size: 10, leading: 14 });
    const y = table(sheet, 238, [
      { head: 'Quantity', x: 48, w: 80, align: 'right', headAlign: 'center', value: (i) => whole(i.quantity) },
      { head: 'Description', x: 128, w: 316, headAlign: 'center', value: (i) => i.description },
      { head: 'Amount', x: 444, w: 120, align: 'right', headAlign: 'center', value: (i) => money(i.amount) },
    ], inv.items, { size: 10.5, leading: 13.5, gap: 14, grid: true, head: { fill: '#e9e4da' } });
    totals(sheet, y + 24, 380, 562, [['Subtotal', money(inv.subtotal)], ['Shipping', money(inv.freight)], [`Sales tax ${inv.taxRate}%`, money(inv.tax)], ['Please pay', money(inv.total, { sign: '$' }), true]], { size: 11 });
    sheet.wrap(48, y + 24, 'Trade custom allows delivery of up to 5% over or under the quantity ordered. Files are kept for two years.', 260, { size: 9, italic: true });
    return ['dueDate', 'unitPrice', 'itemNumber', 'supplierEmail', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  // Equipment rental with dates per line, state and county tax
  layout('h14', { pools, goods: 'rental', items: [1, 4], shatter: 'words', taxRate: 7, freight: [120, 360], number: (r) => `${r.int(180000, 219999)}-${r.pick(['0001', '0002', '0003'])}`, order: (r) => String(r.int(880, 2960)) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'm/d/yy');
    reprice(inv, (i) => Math.round(i.price), () => random.int(2, 20));
    inv.subtotal = sumOf(inv.items);
    const waiver = Math.round(inv.subtotal * 0.12);
    const green = random.pick([975, 1450]);
    const state = Math.round((inv.subtotal * 6) / 100);
    const county = Math.round(inv.subtotal / 100);
    inv.tax = state + county;
    inv.total = inv.subtotal + waiver + green + inv.freight + inv.tax;
    sheet.box(36, 32, 540, 46, { fill: '#f2b705' });
    sheet.text(46, 54, s.name, { size: 17, bold: true });
    sheet.text(46, 68, `${s.street}, ${cityLine(s)}   ${parens(s.phone)}`, { size: 8.5 });
    sheet.text(566, 60, 'RENTAL INVOICE', { size: 13, bold: true, align: 'right' });
    strip(sheet, 36, 88, [{ w: 108, label: 'Invoice #', value: inv.number }, { w: 108, label: 'Invoice Date', value: dateText(inv.date, 'mm/dd/yyyy') }, { w: 108, label: 'Payment Due', value: dateText(inv.due, 'mm/dd/yyyy') }, { w: 108, label: 'Contract #', value: inv.number.slice(0, 6) }, { w: 108, label: 'Customer #', value: String(random.int(4000, 9899)) }], { labelSize: 7.5, labelBold: true, fill: '#eeeeee' });
    strip(sheet, 36, 118, [{ w: 108, label: 'P.O. #', value: inv.order }, { w: 216, label: 'Ordered By', value: `${random.pick(firstNames)} ${random.pick(lastNames)}` }, { w: 216, label: 'Job Location', value: `${shipTo.street}, ${shipTo.city}` }], { labelSize: 7.5, labelBold: true, fill: '#eeeeee' });
    sheet.text(36, 168, 'Customer', { size: 8, bold: true });
    stack(sheet, 36, 181, [b.name, ...address(b), `Phone ${parens(b.phone)}   Fax ${parens(b.fax)}`], { size: 9.5 });
    const meters = inv.items.map(() => `Serial ${random.int(100, 999)}${random.pick(['A', 'B', 'R'])}${random.digits(5)}, meter out ${random.int(100, 2900)}.${random.int(0, 9)}`);
    const y = table(sheet, 240, [
      { head: 'Equipment', x: 36, w: 64, value: (i) => i.code },
      { head: 'Description', x: 100, w: 206, value: (i) => i.description },
      { head: 'Out', x: 306, w: 52, align: 'center', value: (i) => day(later(inv.date, -i.quantity)) },
      { head: 'In', x: 358, w: 52, align: 'center', value: () => day(inv.date) },
      { head: 'Days', x: 410, w: 36, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Day Rate', x: 446, w: 56, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 502, w: 74, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { rules: true, gap: 8, head: { rules: true }, below: (_, n) => [meters[n]!] });
    const end = totals(sheet, y + 22, 380, 574, [
      ['Rental Subtotal', money(inv.subtotal)], ['Damage Waiver 12%', money(waiver)], ['Environmental Fee', money(green)], ['Delivery and Pickup', money(inv.freight)],
      ['State Tax 6%', money(state)], ['County Tax 1%', money(county)], ['Total Invoice', money(inv.total, { sign: '$' }), true],
    ]);
    sheet.text(36, y + 22, 'Tax applies to rental charges only.', { size: 8.5 });
    sheet.rule(36, end + 6, 576, end + 6, 0.5);
    sheet.wrap(36, end + 20, 'Customer is responsible for fuel, cleaning and damage while the equipment is on rent. Rent continues until the equipment is called off and a pickup number is given.', 540, { size: 8 });
    return ['supplierEmail', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),

  // Law firm, time entries over several pages, costs without hours, recap of hours
  layout('h15', { pools, goods: 'legal', items: [31, 36], face: 'serif', number: (r) => String(r.int(112000, 139999)) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const people = [['MJA', 'Margaret J. Averill', 'Partner', 485], ['TRS', 'Thomas R. Stroud', 'Partner', 460], ['LKP', 'Lena K. Pembry', 'Associate', 310], ['DCW', 'Devon C. Wells', 'Paralegal', 165]] as const;
    const who = inv.items.map(() => random.pick(people));
    const start = new Date(Date.UTC(inv.date.getUTCFullYear(), inv.date.getUTCMonth() - 1, 1));
    const last = new Date(Date.UTC(inv.date.getUTCFullYear(), inv.date.getUTCMonth(), 0));
    const days = inv.items.map(() => random.int(0, 27)).sort((x, z) => x - z);
    reprice(inv, (_, n) => who[n]![3], () => random.int(2, 38) / 10);
    const fees = inv.items;
    const costs: Item[] = [row('Filing fee, Secretary of State', '', 1, random.int(50, 150)), row('Overnight courier', '', 1, random.int(2200, 6900) / 100), row('Certified copies of recorded documents', '', 1, random.int(1200, 4800) / 100)].slice(0, random.int(2, 3));
    inv.total = sumOf(fees) + sumOf(costs);
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    sheet.text(306, 62, s.name, { size: 20, align: 'center' });
    sheet.text(306, 77, 'ATTORNEYS AT LAW', { size: 9, align: 'center' });
    sheet.text(306, 90, `${s.street}, ${cityLine(s)}   ${s.phone}`, { size: 9.5, align: 'center' });
    sheet.text(306, 102, `Federal Tax I.D. ${s.taxId}`, { size: 9.5, align: 'center' });
    sheet.text(60, 138, dateText(inv.date, 'Month d, yyyy'), { size: 11 });
    stack(sheet, 60, 164, [b.name, 'Office of the General Counsel', ...address(b)], { size: 11 });
    stack(sheet, 552, 138, [`Invoice No. ${inv.number}`, `Client/Matter ${random.int(2000, 4999)}-${random.digits(4)}`], { size: 11, align: 'right' });
    sheet.text(60, 236, `For professional services rendered through ${dateText(last, 'Month d, yyyy')}`, { size: 11, italic: true });
    const more = (on: typeof sheet) => {
      on.text(60, 50, s.name, { size: 10 });
      on.text(306, 50, `Invoice No. ${inv.number}`, { size: 10, align: 'center' });
      on.text(552, 50, `Page ${on.pages}`, { size: 10, align: 'right' });
      return 68;
    };
    let y = table(sheet, 252, [
      { head: 'Date', x: 60, w: 58, value: (_, n) => day(later(start, days[n]!)) },
      { head: 'Atty', x: 118, w: 34, value: (_, n) => who[n]![0] },
      { head: 'Description of Services', x: 152, w: 236, value: (i) => i.description },
      { head: 'Hours', x: 388, w: 40, align: 'right', value: (i) => i.quantity.toFixed(1) },
      { head: 'Rate', x: 428, w: 50, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 478, w: 74, align: 'right', value: (i) => money(i.amount) },
    ], fees, { size: 10.5, leading: 13, gap: 8, bottom: 730, head: { rules: true, bold: false }, onNextPage: more });
    const room = (need: number) => {
      if (y + need < 740) return;
      sheet.nextPage();
      y = more(sheet) + 10;
    };
    room(40);
    const hours = (Math.round(fees.reduce((n, i) => n + i.quantity * 10, 0)) / 10).toFixed(1);
    sheet.rule(388, y + 2, 552, y + 2, 0.5);
    sheet.text(152, y + 16, 'Total Fees', { size: 10.5, bold: true });
    sheet.text(426, y + 16, hours, { size: 10.5, align: 'right', bold: true });
    sheet.text(550, y + 16, money(sumOf(fees), { sign: '$' }), { size: 10.5, align: 'right', bold: true });
    y += 40;
    room(150);
    sheet.text(60, y, 'Costs Advanced', { size: 11, italic: true });
    y = table(sheet, y + 8, [
      { head: 'Date', x: 60, w: 58, value: (_, n) => day(later(start, 8 + n * 7)) },
      { head: 'Description', x: 118, w: 360, value: (i) => i.description },
      { head: 'Amount', x: 478, w: 74, align: 'right', value: (i) => money(i.amount) },
    ], costs, { size: 10.5, leading: 13, gap: 8, head: { rules: true, bold: false } });
    sheet.text(118, y + 14, 'Total Costs', { size: 10.5, bold: true });
    sheet.text(550, y + 14, money(sumOf(costs), { sign: '$' }), { size: 10.5, align: 'right', bold: true });
    sheet.box(300, y + 28, 252, 24, { stroke: '#000000' });
    sheet.text(308, y + 44, 'TOTAL THIS INVOICE', { size: 11, bold: true });
    sheet.text(546, y + 44, money(inv.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    y += 82;
    room(190);
    sheet.text(60, y, 'Summary of time by attorney', { size: 11, italic: true });
    const used = people.filter((p) => who.includes(p));
    y += 16;
    for (const p of used) {
      const mine = fees.filter((_, n) => who[n] === p);
      const time = (Math.round(mine.reduce((n, i) => n + i.quantity * 10, 0)) / 10).toFixed(1);
      sheet.text(60, y, p[1], { size: 10.5 });
      sheet.text(220, y, p[2], { size: 10.5 });
      sheet.text(360, y, `${time} hrs`, { size: 10.5, align: 'right' });
      sheet.text(440, y, `at ${p[3]}.00`, { size: 10.5, align: 'right' });
      sheet.text(550, y, money(sumOf(mine)), { size: 10.5, align: 'right' });
      y += 14;
    }
    sheet.rule(60, y + 8, 552, y + 8, 0.5);
    stack(sheet, 60, y + 24, ['Payment is due upon receipt.', `Wire to ${inv.bank.name}, ABA No. ${inv.bank.routing}, Operating Account No. ${inv.bank.account}.`, 'Please include the invoice number with your payment.'], { size: 10 });
    const all = truth({ ...inv, items: [...fees, ...costs] }, ['dueDate', 'orderNumber', 'subtotal', 'freight', 'tax', 'taxRate', 'supplierEmail', 'itemNumber']);
    all.lines.slice(fees.length).forEach((line) => Object.assign(line, { quantity: null, unitPrice: null }));
    return all;
  }),

  // Trucking company freight bill with shipper and consignee
  layout('h16', { pools, goods: 'trucking', items: [1, 1], shatter: 'words', terms: 30, number: (r) => String(r.int(5510000, 5989999)), order: (r) => `${r.pick(['TR', 'LOG'])}${r.int(30000, 79999)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    const miles = random.int(180, 1480);
    const extra = [row('Detention at receiver, after 2 free hours', 'HR', random.int(1, 5), 65), row('Driver assist unload', 'EA', 1, 125), row('Lumper receipt', 'EA', 1, random.int(90, 260)), row('Stop off charge', 'EA', random.int(1, 2), 75)];
    inv.items = [row('Line haul, 53 ft dry van', 'MI', miles, random.int(205, 318) / 100), row('Fuel surcharge', 'MI', miles, random.int(38, 62) / 100), ...random.shuffled(extra).slice(0, random.int(1, 3))];
    retally(inv);
    const from = random.pick(pools.places);
    sheet.text(576, 52, s.name, { size: 15, bold: true, align: 'right' });
    stack(sheet, 576, 65, [`Remit to: P.O. Box ${random.int(1000, 9899)}, ${cityLine(s)}`, `Dispatch ${s.phone}   FEIN ${s.taxId}`, `MC ${random.int(210000, 989999)}   USDOT ${random.int(1200000, 3900000)}`], { size: 8.5, align: 'right' });
    sheet.text(36, 56, 'FREIGHT INVOICE', { size: 16, bold: true });
    pairs(sheet, 74, 36, 104, [['Invoice no.', inv.number], ['Invoice date', day(inv.date)], ['Due date', day(inv.due)]], { valueStyle: { bold: true } });
    const thirds = [['SHIPPER', random.pick(['Marlow Bend Paperboard', 'Sixpenny Tile Works', 'Hatchfield Plastics']), `${random.int(100, 9899)} ${random.pick(pools.streets)}`, `${from[0]}, ${from[1]} ${from[2]}`], ['CONSIGNEE', shipTo.name, shipTo.street, cityLine(shipTo)], ['BILL TO', b.name, b.street, cityLine(b)]];
    thirds.forEach(([head, ...lines], n) => {
      const x = 36 + n * 180;
      sheet.box(x, 118, 180, 64, { stroke: '#555555' });
      sheet.box(x, 118, 180, 14, { fill: '#dddddd', stroke: '#555555' });
      sheet.text(x + 5, 128, head!, { size: 8, bold: true });
      stack(sheet, x + 5, 145, lines, { size: 9 });
    });
    strip(sheet, 36, 192, [{ w: 90, label: 'Load no.', value: String(random.int(700000, 799999)) }, { w: 90, label: 'Bill of lading', value: String(random.int(1000000, 9899999)) }, { w: 90, label: 'Customer PO', value: inv.order }, { w: 90, label: 'Picked up', value: day(later(inv.date, -4)) }, { w: 90, label: 'Delivered', value: day(later(inv.date, -2)) }, { w: 90, label: 'Trailer', value: String(random.int(5000, 5899)) }], { labelSize: 7.5, fill: '#dddddd' });
    sheet.text(36, 242, `${random.int(10, 26)} pallets, ${whole(random.int(18, 43) * 1000)} lbs, class 70`);
    const y = table(sheet, 256, [
      { head: 'Description of charges', x: 36, w: 270, value: (i) => i.description },
      { head: 'Units', x: 306, w: 60, align: 'right', value: (i) => whole(i.quantity) },
      { head: 'Per', x: 366, w: 46, value: (i) => i.unit },
      { head: 'Rate', x: 412, w: 70, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Charges', x: 482, w: 94, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { size: 9.5, gap: 8, grid: true, head: { fill: '#dddddd' } });
    sheet.text(412, y + 24, 'TOTAL CHARGES', { size: 10, bold: true, align: 'left' });
    sheet.text(574, y + 24, money(inv.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    sheet.text(36, y + 24, 'Signed delivery receipt attached. Freight charges are not subject to sales tax.', { size: 8 });
    return ['subtotal', 'freight', 'tax', 'taxRate', 'itemNumber', 'supplierEmail', 'routingNumber', 'accountNumber'];
  }),

  // Weekly uniform service; the company name stands only at the remit-to address
  layout('h17', { pools, goods: 'uniforms', items: [4, 9], shatter: 'words', taxRate: 6.75, number: (r) => `${r.int(40, 89)}${r.int(100000, 999999)}` }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    reprice(inv, (i) => Math.round(i.price * 100) / 100, (i) => (i.code.startsWith('M') || i.code === 'AF-DISP' ? random.int(1, 8) : i.code === 'TW-SHOP' ? random.int(4, 24) * 25 : random.int(5, 60)));
    const service = random.pick([1295, 1650, 1875]);
    retally(inv, { fees: service, taxable: sumOf(inv.items) + service });
    sheet.box(40, 36, 54, 54, { fill: '#8b1e2d' });
    sheet.box(50, 46, 34, 34, { stroke: '#ffffff', thickness: 3 });
    sheet.text(572, 58, 'SERVICE INVOICE', { size: 16, bold: true, align: 'right', color: '#8b1e2d' });
    pairs(sheet, 78, 400, 572, [['Account', String(random.int(300000, 399999))], ['Invoice', inv.number], ['Date', day(inv.date)], ['Route / day', `${random.int(11, 58)} / ${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][inv.date.getUTCDay()]}`], ['Terms', inv.terms]], { valueAlign: 'right', valueStyle: { bold: true } });
    stack(sheet, 66, 128, [b.name.toUpperCase(), 'ACCOUNTS PAYABLE', b.street.toUpperCase(), cityLine(b).toUpperCase()], { size: 10 });
    const y = table(sheet, 196, [
      { head: 'Item', x: 40, w: 74, value: (i) => i.code },
      { head: 'Description', x: 114, w: 196, value: (i) => i.description },
      { head: ['Total', 'inventory'], x: 310, w: 56, align: 'right', value: (i) => whole(i.quantity * 2) },
      { head: ['Billed', 'quantity'], x: 366, w: 54, align: 'right', value: (i) => whole(i.quantity) },
      { head: 'Rate', x: 420, w: 54, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 474, w: 66, align: 'right', value: (i) => money(i.amount) },
      { head: 'Tax', x: 540, w: 32, align: 'center', value: () => 'Y' },
    ], inv.items, { zebra: '#f5ecee', gap: 7, head: { fill: '#8b1e2d', color: '#ffffff' } });
    totals(sheet, y + 20, 366, 538, [['Subtotal', money(inv.subtotal)], ['Energy and service charge', money(service)], [`Tax @ ${inv.taxRate}%`, money(inv.tax)], ['Invoice total', money(inv.total, { sign: '$' }), true]]);
    sheet.text(40, y + 20, 'Received by: ______________________', { size: 9 });
    sheet.rule(40, 660, 572, 660, 0.7, '#8b1e2d');
    sheet.text(40, 676, 'REMIT TO', { size: 8, bold: true, color: '#8b1e2d' });
    stack(sheet, 40, 689, [s.name, `P.O. Box ${random.int(10000, 79999)}`, cityLine(s)]);
    sheet.text(306, 676, 'CUSTOMER SERVICE', { size: 8, bold: true, color: '#8b1e2d' });
    stack(sheet, 306, 689, [parens(s.phone), s.email, 'Weekdays 7:30 am to 5 pm']);
    return truth(inv, ['dueDate', 'orderNumber', 'freight', 'supplierTaxId', 'routingNumber', 'accountNumber'], { billTo: b.name.toUpperCase() });
  }),

  // Staffing agency, regular and overtime hours per person, two pages
  layout('h18', { pools, goods: 'staffing', items: [1, 1], shatter: 'words', terms: 30, number: (r) => `${r.int(26000, 29999)}`, order: (r) => r.digits(4) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'm/d/yyyy');
    inv.order = `PO-${inv.date.getUTCFullYear()}-${inv.order}`;
    const week = later(inv.date, -((inv.date.getUTCDay() + 7) % 7) - 1);
    const kind: string[] = [];
    inv.items = [];
    const names = random.shuffled(lastNames);
    for (let n = 0, count = random.int(19, 20); n < count; n++) {
      const [, job, , rate] = random.pick(pools.goods['staffing']!);
      const label = `${names[n % names.length]}, ${random.pick(firstNames)} - ${job}`;
      const full = random.chance(0.8);
      inv.items.push(row(label, 'HR', full ? 40 : random.int(96, 156) / 4, rate));
      kind.push('REG');
      if (full && random.chance(0.6)) {
        inv.items.push(row(label, 'HR', random.int(2, 36) / 4, cents(rate * 1.5) / 100));
        kind.push('OT');
      }
    }
    retally(inv);
    sheet.text(40, 58, s.name, { size: 15, bold: true, color: '#3a5a40' });
    stack(sheet, 40, 72, [...address(s), `${dots(s.phone)}  ${s.email}`], { size: 8.5 });
    sheet.text(572, 58, 'INVOICE', { size: 18, bold: true, align: 'right', color: '#3a5a40' });
    sheet.text(40, 126, 'Bill To', { bold: true });
    stack(sheet, 40, 139, [b.name, 'Attn: Accounts Payable', ...address(b)], { size: 9.5 });
    pairs(sheet, 84, 470, 478, [['Invoice Number:', inv.number], ['Invoice Date:', day(inv.date)], ['Week Ending:', day(week)], ['PO Number:', inv.order], ['Terms:', inv.terms], ['Due Date:', day(inv.due)], ['Federal ID:', s.taxId]], { labelAlign: 'right', labelStyle: { bold: true } });
    const columns: Column[] = [
      { head: 'Employee / Position', x: 40, w: 232, value: (i) => i.description },
      { head: 'Week Ending', x: 272, w: 66, align: 'center', value: () => day(week) },
      { head: 'Type', x: 338, w: 38, align: 'center', value: (_, n) => kind[n]! },
      { head: 'Hours', x: 376, w: 48, align: 'right', value: (i) => i.quantity.toFixed(2) },
      { head: 'Bill Rate', x: 424, w: 60, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Amount', x: 484, w: 88, align: 'right', value: (i) => money(i.amount) },
    ];
    let y = table(sheet, 200, columns, inv.items, {
      gap: 9, rules: true, bottom: 735, head: { fill: '#dfe8dc' },
      onNextPage: (on) => {
        on.text(40, 48, `${s.name}   Invoice ${inv.number}   Page ${on.pages}`, { size: 8.5 });
        return 60;
      },
    });
    if (y > 610) {
      sheet.nextPage();
      sheet.text(40, 48, `${s.name}   Invoice ${inv.number}   Page ${sheet.pages}`, { size: 8.5 });
      y = 60;
    }
    sheet.text(272, y + 22, 'Total Hours');
    sheet.text(422, y + 22, inv.items.reduce((n, i) => n + i.quantity, 0).toFixed(2), { align: 'right', bold: true });
    sheet.text(424, y + 44, 'Total Due', { size: 11, bold: true });
    sheet.text(570, y + 44, money(inv.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    sheet.box(40, y + 62, 532, 62, { stroke: '#3a5a40' });
    sheet.text(48, y + 76, 'Remit by ACH', { bold: true });
    stack(sheet, 48, y + 89, [`Bank: ${inv.bank.name}`, `Routing Number: ${inv.bank.routing}`, `Account Number: ${inv.bank.account}`]);
    sheet.wrap(310, y + 76, 'Overtime is billed at one and one half times the regular bill rate. Please report time card differences within 5 business days.', 250, { size: 8 });
    return ['subtotal', 'freight', 'tax', 'taxRate', 'itemNumber'];
  }),

  // Mechanical contractor, lump sums written out in a word processor
  layout('h19', { pools, goods: 'contracting', items: [1, 4], face: 'serif', shatter: 'words', number: (r) => String(r.int(101, 489)), order: (r) => String(r.int(61000, 68999)) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    inv.number = `${inv.date.getUTCFullYear() % 100}-${inv.number}`;
    reprice(inv, (i) => Math.round(i.price / 5) * 5, () => 1);
    retally(inv);
    sheet.text(306, 62, s.name, { size: 18, bold: true, align: 'center' });
    sheet.text(306, 78, `${s.street} \u2022 ${cityLine(s)}`, { size: 10, align: 'center' });
    sheet.text(306, 91, `Phone ${parens(s.phone)} \u2022 Fax ${parens(s.fax)} \u2022 License No. ${random.int(100000, 899999)}`, { size: 10, align: 'center' });
    sheet.rule(72, 100, 540, 100, 1);
    sheet.text(306, 128, 'INVOICE', { size: 15, bold: true, align: 'center' });
    sheet.text(72, 156, `Invoice No.: ${inv.number}`, { size: 11 });
    sheet.text(540, 156, `Date: ${dateText(inv.date, 'Month d, yyyy')}`, { size: 11, align: 'right' });
    sheet.text(72, 184, 'To:', { size: 11 });
    stack(sheet, 108, 184, [b.name, ...address(b)], { size: 11 });
    sheet.text(72, 240, 'Re:', { size: 11 });
    stack(sheet, 108, 240, [`Mechanical work at ${shipTo.street}, ${shipTo.city}`, `Our job ${random.int(2300, 2699)}, your purchase order ${inv.order}`], { size: 11 });
    const y = table(sheet, 276, [
      { head: 'Description of Work', x: 72, w: 372, value: (i) => i.description },
      { head: 'Amount', x: 444, w: 96, align: 'right', value: (i) => money(i.amount, { sign: '$' }) },
    ], inv.items, { size: 11, leading: 14.5, gap: 14, head: { rules: true } });
    sheet.rule(444, y + 4, 540, y + 4);
    sheet.text(430, y + 22, 'TOTAL AMOUNT DUE', { size: 11, bold: true, align: 'right' });
    sheet.text(538, y + 22, money(inv.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    stack(sheet, 72, y + 60, ['Payment is due upon receipt of this invoice.', `Taxpayer ID No. ${s.taxId}`, 'All materials and labor carry a one year warranty.'], { size: 10.5 });
    return ['dueDate', 'subtotal', 'freight', 'tax', 'taxRate', 'quantity', 'unitPrice', 'itemNumber', 'supplierEmail', 'routingNumber', 'accountNumber'];
  }),

  // One-person grounds care business, plain template, sender and customer side by side
  layout('h20', { pools, goods: 'grounds', items: [2, 6], shatter: 'letters', terms: 15, number: (r) => String(r.int(318, 1290)) }, (sheet, inv) => {
    const { supplier: s, buyer: b } = inv;
    reprice(inv, (i) => Math.round(i.price / 5) * 5, () => 1);
    retally(inv);
    sheet.text(60, 72, 'Invoice', { size: 30, bold: true });
    sheet.text(60, 100, `#${inv.number}`, { size: 12 });
    sheet.text(60, 116, dateText(inv.date, 'Mon d, yyyy'), { size: 12 });
    sheet.text(60, 152, 'From', { size: 10, color: '#888888' });
    stack(sheet, 60, 168, [s.name, ...address(s), s.phone, s.email, `EIN ${s.taxId}`], { size: 10.5, leading: 14 });
    sheet.text(330, 152, 'To', { size: 10, color: '#888888' });
    stack(sheet, 330, 168, [b.name, ...address(b)], { size: 10.5, leading: 14 });
    const y = table(sheet, 268, [
      { head: 'Service date', x: 60, w: 84, value: (_, n) => dateText(later(inv.date, n * 4 - 26), 'm/d/yyyy') },
      { head: 'Service', x: 144, w: 308, value: (i) => i.description },
      { head: 'Price', x: 452, w: 100, align: 'right', value: (i) => money(i.amount, { sign: '$' }) },
    ], inv.items, { size: 10.5, gap: 12, rules: true });
    sheet.text(400, y + 30, 'Total', { size: 13, bold: true });
    sheet.text(550, y + 30, money(inv.total, { sign: '$' }), { size: 13, bold: true, align: 'right' });
    sheet.text(60, y + 66, `Please make your check out to ${s.name} and pay within 15 days. Thank you!`, { size: 10.5 });
    return ['orderNumber', 'dueDate', 'subtotal', 'freight', 'tax', 'taxRate', 'quantity', 'unitPrice', 'itemNumber', 'routingNumber', 'accountNumber'];
  }),

  // Software subscription billed by a card processor, discount and state tax
  layout('h21', { pools, goods: 'software', items: [1, 4], shatter: 'words', discount: 10, taxRate: 5.75, terms: 30, number: (r) => `${r.pick(['7F', 'C4', 'E9'])}${r.digits(2)}${r.pick(['BD', 'A0', '1C'])}-${r.digits(4)}` }, (sheet, inv) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'Month d, yyyy');
    reprice(inv, (i) => Math.round(i.price), (i, n) => (i.unit === 'SEAT' ? 12 + n * 9 + (inv.date.getUTCDate() % 7) : 1 + (n % 2)));
    inv.discount = Math.round(sumOf(inv.items) / 10);
    retally(inv);
    sheet.text(42, 62, 'Invoice', { size: 20, bold: true });
    pairs(sheet, 88, 42, 130, [['Invoice number', inv.number], ['Date of issue', day(inv.date)], ['Date due', day(inv.due)]], { labelStyle: { bold: true }, leading: 13 });
    stack(sheet, 42, 142, [s.name], { bold: true });
    stack(sheet, 42, 154, [...address(s), 'United States', s.email]);
    stack(sheet, 306, 142, ['Bill to'], { bold: true });
    stack(sheet, 306, 154, [b.name, ...address(b), 'United States', b.email]);
    sheet.text(42, 236, `${money(inv.total, { sign: '$' })} USD due ${day(inv.due)}`, { size: 16, bold: true });
    sheet.text(42, 256, 'Pay online', { color: '#5a4fcf', bold: true });
    const period = `${dateText(inv.date, 'Mon d, yyyy')} - ${dateText(later(inv.date, 29), 'Mon d, yyyy')}`;
    const y = table(sheet, 282, [
      { head: 'Description', x: 42, w: 292, value: (i) => i.description },
      { head: 'Qty', x: 334, w: 48, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Unit price', x: 382, w: 84, align: 'right', value: (i) => priceText(i.price, '$') },
      { head: 'Amount', x: 466, w: 104, align: 'right', value: (i) => money(i.amount, { sign: '$' }) },
    ], inv.items, { gap: 14, head: { bold: false, size: 8 }, below: () => [period] });
    sheet.rule(42, 299, 570, 299, 0.7);
    const rows: [string, string, boolean?][] = [
      ['Subtotal', money(inv.subtotal, { sign: '$' })], ['Annual commitment discount (10% off)', money(-inv.discount, { sign: '$' })], ['Total excluding tax', money(inv.subtotal - inv.discount, { sign: '$' })],
      [`Sales tax - ${b.state} (${inv.taxRate}% on ${money(inv.subtotal - inv.discount, { sign: '$' })})`, money(inv.tax, { sign: '$' })], ['Total', money(inv.total, { sign: '$' })], ['Amount due', `${money(inv.total, { sign: '$' })} USD`, true],
    ];
    rows.forEach(([label, value, strong], n) => {
      sheet.rule(306, y + 4 + n * 20, 570, y + 4 + n * 20, 0.4, '#bbbbbb');
      sheet.text(306, y + 17 + n * 20, label, { bold: strong ?? false });
      sheet.text(568, y + 17 + n * 20, value, { align: 'right', bold: strong ?? false });
    });
    sheet.rule(42, 744, 570, 744, 0.4, '#bbbbbb');
    sheet.text(42, 757, `${inv.number}  \u00b7  ${money(inv.total, { sign: '$' })} USD due ${day(inv.due)}`, { size: 8 });
    sheet.text(570, 757, 'Page 1 of 1', { size: 8, align: 'right' });
    return ['orderNumber', 'freight', 'supplierPhone', 'supplierTaxId', 'itemNumber', 'routingNumber', 'accountNumber'];
  }),
];
