import { address, stack, table, totals } from '../kit/blocks.js';
import { dateText, money, priceText } from '../kit/invoice.js';
import { layout, type Layout } from '../kit/layout.js';
import type { Sheet } from '../kit/sheet.js';
import { cells, count, daysAfter, dots, letters, lumpSums, noBank, pairs, paren, place, poBox, relist, shout, totalUp, truth } from './parts.js';
import { pools } from './pools.js';

export const third: Layout[] = [
  layout('h17', { pools, goods: 'design', items: [1, 4], shatter: 'letters' }, (s, v, r) => {
    v.number = `${v.date.getUTCFullYear()}-${String(r.int(3, 88)).padStart(3, '0')}`;
    lumpSums(v);
    totalUp(v, { discount: 10 });
    const soft = '#8a8a8a';
    s.text(306, 84, v.supplier.name, { size: 20, align: 'center' });
    s.text(306, 102, `${v.supplier.street}  /  ${place(v.supplier)}  /  ${v.supplier.email}`, { size: 8.5, align: 'center', color: soft });
    s.text(90, 168, `Invoice ${v.number}`, { size: 14 });
    s.text(90, 184, dateText(v.date, 'Month d, yyyy'), { size: 10, color: soft });
    s.text(360, 168, 'For', { size: 8.5, color: soft });
    stack(s, 360, 182, [v.buyer.name, ...address(v.buyer)], { size: 10, leading: 14 });
    let y = 262;
    s.rule(90, y - 18, 522, y - 18, 0.5, soft);
    for (const item of v.items) {
      const after = s.wrap(90, y, item.description, 300, { size: 10.5, leading: 15 });
      s.text(522, y, money(item.amount, { sign: '$' }), { size: 10.5, align: 'right' });
      y = after + 13;
      s.rule(90, y - 16, 522, y - 16, 0.3, '#cccccc');
    }
    y = totals(s, y + 12, 330, 522, [['Subtotal', money(v.subtotal, { sign: '$' })], ['Less 10% discount', money(-v.discount, { sign: '$' })]], { size: 10, leading: 18 });
    s.text(330, y + 8, 'Total USD', { size: 13, bold: true });
    s.text(522, y + 8, money(v.total, { sign: '$' }), { size: 13, bold: true, align: 'right' });
    s.text(90, 620, 'Payable within 30 days by wire or ACH', { size: 9, color: soft });
    stack(s, 90, 636, [v.bank.name, `Routing ${v.bank.routing}`, `Account ${v.bank.account}`], { size: 10, leading: 14 });
    s.text(306, 740, `thank you  /  ${v.supplier.web}`, { size: 8.5, color: soft, align: 'center' });
    return truth(v, ['orderNumber', 'dueDate', 'tax', 'taxRate', 'freight', 'supplierTaxId', 'supplierPhone', 'quantity', 'unitPrice', 'itemNumber']);
  }),

  layout('h18', { pools, goods: 'engineering', items: [4, 9], size: [792, 612], number: (r) => `${r.int(18, 26)}${r.digits(3)}.${String(r.int(1, 24)).padStart(2, '0')}`, order: (r) => `${r.pick(['C', 'PSA'])}-${r.digits(5)}` }, (s, v, r) => {
    lumpSums(v);
    v.items.sort((a, b) => Number(a.code) - Number(b.code));
    const work = v.items.map((item) => {
      const contract = Math.round(item.amount / 10000) * 10000;
      const before = r.int(0, 12) * 5;
      const now = before + r.int(1, 7) * 5;
      return { contract, now, earned: (contract * now) / 100, billed: (contract * before) / 100 };
    });
    v.items = v.items.map((item, i) => ({ ...item, amount: work[i]!.earned - work[i]!.billed }));
    totalUp(v);
    const sum = (key: 'contract' | 'earned' | 'billed') => money(work.reduce((total, w) => total + w[key], 0));
    const blue = '#1f4e79';
    s.text(40, 50, v.supplier.name, { size: 16, bold: true, color: blue });
    stack(s, 40, 65, [`${v.supplier.street}, ${place(v.supplier)}`, `T ${dots(v.supplier.phone)}   F ${dots(v.supplier.fax)}   FEIN ${v.supplier.taxId}`], { size: 8.5 });
    s.text(752, 50, 'INVOICE', { size: 18, bold: true, align: 'right', color: blue });
    s.rule(40, 86, 752, 86, 1.2, blue);
    stack(s, 40, 106, [v.buyer.name, 'Attn: Facilities Engineering', ...address(v.buyer)], { size: 10 });
    pairs(s, 330, 410, 106, [['Project:', r.pick(['Water Main Replacement', 'Plant Entrance Road', 'Stormwater Improvements'])], ['Project No.:', `${r.int(18, 26)}-${r.digits(4)}`], ['Contract No.:', `${v.order.startsWith('C') ? 'A' : 'B'}-${r.int(100, 999)}`], ['Client P.O.:', v.order]], { size: 9.5 });
    pairs(s, 590, 752, 106, [['Invoice No.:', v.number], ['Invoice Date:', dateText(v.date, 'mm/dd/yyyy')], ['Services Through:', dateText(daysAfter(v.date, -9), 'mm/dd/yyyy')], ['Terms:', v.terms]], { size: 9.5, valueAlign: 'right' });
    const y = table(s, 176, [
      { head: 'Phase', x: 40, w: 50, value: (item) => item.code },
      { head: 'Description', x: 90, w: 222, value: (item) => item.description },
      { head: 'Contract Amount', x: 312, w: 100, align: 'right', value: (_, i) => money(work[i]!.contract) },
      { head: '% Complete', x: 412, w: 70, align: 'right', value: (_, i) => `${work[i]!.now}%` },
      { head: 'Earned to Date', x: 482, w: 90, align: 'right', value: (_, i) => money(work[i]!.earned) },
      { head: 'Previously Billed', x: 572, w: 90, align: 'right', value: (_, i) => money(work[i]!.billed) },
      { head: 'This Invoice', x: 662, w: 90, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9.5, gap: 7, rules: true, head: { fill: '#dce6f0', size: 8.5 } });
    s.text(92, y + 16, 'Totals', { size: 9.5, bold: true });
    for (const [x, text] of [[412, sum('contract')], [572, sum('earned')], [662, sum('billed')], [752, money(v.total)]] as const) s.text(x - 2, y + 16, text, { size: 9.5, bold: true, align: 'right' });
    s.text(660, y + 46, 'Amount Due This Invoice', { size: 11, bold: true, align: 'right' });
    s.text(750, y + 46, money(v.total, { sign: '$' }), { size: 11, bold: true, align: 'right' });
    s.text(40, 560, `Electronic payment: ${v.bank.name}   ABA ${v.bank.routing}   Acct ${v.bank.account}`, { size: 9 });
    s.text(40, 574, `Mail checks to ${v.supplier.name}, ${poBox(r)}, ${place(v.supplier)}. Questions: ${v.supplier.email}`, { size: 9 });
    return truth(v, ['dueDate', 'subtotal', 'tax', 'taxRate', 'freight', 'quantity', 'unitPrice']);
  }),

  layout('h19', { pools, goods: 'trucking', number: (r) => r.digits(8), order: (r) => `${r.int(45, 47)}${r.digits(5)}`, shatter: 'words' }, (s, v, r) => {
    const stock = pools.goods.trucking!;
    const miles = r.int(180, 1900);
    const good = (i: number, quantity: number, price: number) => ({ code: stock[i]![0], description: stock[i]![1], unit: stock[i]![2], quantity, price, amount: 0 });
    v.items = [good(0, miles, r.int(195, 310) / 100), good(1, miles, r.int(38, 64) / 100), ...r.shuffled([2, 3, 4, 5, 6]).slice(0, r.int(0, 3)).map((i) => good(i, i === 3 ? r.int(1, 4) : 1, stock[i]![3]))];
    relist(v, () => ({}));
    s.text(306, 50, v.supplier.name, { size: 20, bold: true, align: 'center' });
    s.text(306, 65, `${v.supplier.street}, ${place(v.supplier)}`, { size: 9, align: 'center' });
    s.text(306, 77, `MC ${r.digits(6)}   USDOT ${r.digits(7)}   Tax ID ${v.supplier.taxId}`, { size: 9, align: 'center' });
    s.box(36, 92, 540, 18, { fill: '#222222' });
    s.text(306, 105, 'FREIGHT INVOICE', { size: 11, bold: true, align: 'center', color: '#ffffff' });
    cells(s, 36, 116, [[108, 'PRO / INVOICE NO.', v.number], [108, 'INVOICE DATE', dateText(v.date, 'mm-dd-yyyy')], [108, 'PICKUP DATE', dateText(daysAfter(v.date, -6), 'mm-dd-yyyy')], [108, 'DELIVERY DATE', dateText(daysAfter(v.date, -3), 'mm-dd-yyyy')], [108, 'TERMS', v.terms]], { size: 9.5 });
    cells(s, 36, 147, [[135, 'BILL OF LADING', `BL${r.digits(7)}`], [135, 'CUSTOMER PO', v.order], [135, 'TRAILER', String(r.int(5100, 5999))], [135, 'WEIGHT', `${count(r.int(6000, 43000))} LB`]], { size: 9.5 });
    const shipper = r.pick(pools.buyers.filter((name) => name !== v.buyer.name));
    for (const [i, [title, lines]] of ([['SHIPPER', [shipper, ...address({ ...v.shipTo, street: `${r.int(100, 9900)} ${r.pick(pools.streets)}`, city: 'Joplin', state: 'MO', zip: '64801' })]], ['CONSIGNEE', [v.shipTo.name, ...address(v.shipTo)]], ['BILL TO', [v.buyer.name, ...address(v.buyer)]]] as [string, string[]][]).entries()) {
      s.box(36 + i * 180, 186, 180, 66, { stroke: '#444444' });
      s.text(41 + i * 180, 198, title, { size: 7.5, bold: true });
      stack(s, 41 + i * 180, 212, lines, { size: 8.5 });
    }
    const y = table(s, 262, [
      { head: 'DESCRIPTION', x: 36, w: 264, value: (item) => item.description },
      { head: 'UNITS', x: 300, w: 60, align: 'right', value: (item) => count(item.quantity) },
      { head: 'PER', x: 360, w: 46, align: 'center', value: (item) => item.unit },
      { head: 'RATE', x: 406, w: 70, align: 'right', value: (item) => priceText(item.price) },
      { head: 'CHARGES', x: 476, w: 100, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9.5, gap: 8, grid: true });
    s.text(470, y + 22, 'PLEASE PAY THIS AMOUNT', { size: 10.5, bold: true, align: 'right' });
    s.text(574, y + 22, money(v.total, { sign: '$' }), { size: 10.5, bold: true, align: 'right' });
    stack(s, 36, 640, ['REMIT TO', v.supplier.name, poBox(r), place(v.supplier)], { size: 9.5 });
    stack(s, 320, 640, ['ACH / WIRE', v.bank.name, `RTN ${v.bank.routing}`, `ACCT ${v.bank.account}`], { size: 9.5 });
    s.text(306, 730, `Billing questions: ${v.supplier.phone} or ${v.supplier.email}. Please reference the PRO number with your payment.`, { size: 8.5, align: 'center' });
    return truth(v, ['dueDate', 'subtotal', 'tax', 'taxRate', 'freight', 'itemNumber']);
  }),

  layout('h20', { pools, goods: 'uniform', items: [5, 11], taxRate: 6.5, number: (r) => `0${r.digits(7)}`, face: 'mono', shatter: 'words' }, (s, v, r) => {
    const our = shout(v);
    relist(v, (item) => ({ quantity: item.price < 2 ? r.int(2, 60) * 5 : r.int(1, 8) }));
    const service = 1495;
    totalUp(v, { fees: service, taxFees: true });
    s.text(36, 46, v.supplier.name, { size: 12, bold: true });
    stack(s, 36, 58, [v.supplier.street, place(v.supplier), v.supplier.phone], { size: 8 });
    const box: [string, string][] = [['INVOICE', v.number], ['INVOICE DATE', dateText(v.date, 'mm/dd/yyyy')], ['ACCOUNT', r.digits(6)], ['ROUTE/STOP', `${r.int(10, 88)}/${r.int(1, 40)}`], ['DELIVERY DAY', r.pick(['MON', 'TUE', 'WED', 'THU', 'FRI'])], ['TERMS', 'NET 10 EOM']];
    s.box(376, 32, 200, 78, { stroke: '#000000' });
    pairs(s, 382, 570, 44, box, { size: 8, leading: 12, valueAlign: 'right' });
    s.text(36, 128, 'BILL TO', { size: 7.5, bold: true });
    stack(s, 36, 139, [v.buyer.name, ...address(v.buyer)], { size: 8.5 });
    s.text(320, 128, 'SERVICE LOCATION', { size: 7.5, bold: true });
    stack(s, 320, 139, [v.shipTo.name, ...address(v.shipTo)], { size: 8.5 });
    const y = table(s, 184, [
      { head: 'ITEM', x: 36, w: 46, value: (item) => item.code },
      { head: 'DESCRIPTION', x: 82, w: 194, value: (item) => item.description },
      { head: 'FREQ', x: 276, w: 40, align: 'center', value: () => 'W1' },
      { head: 'QTY', x: 316, w: 50, align: 'right', value: (item) => String(item.quantity) },
      { head: 'RATE', x: 366, w: 70, align: 'right', value: (item) => priceText(item.price) },
      { head: 'AMOUNT', x: 436, w: 90, align: 'right', value: (item) => money(item.amount) },
      { head: 'TAX', x: 526, w: 50, align: 'center', value: () => 'Y' },
    ], v.items, { size: 8.5, gap: 6, grid: true, head: { fill: '#e5e5e5' } });
    totals(s, y + 24, 330, 524, [['MERCHANDISE', money(v.subtotal)], ['SERVICE CHARGE', money(service)], ['TAX', money(v.tax)], ['INVOICE TOTAL', money(v.total), true]], { size: 9, leading: 15 });
    s.text(36, y + 24, 'PRINT NAME ____________________', { size: 8 });
    s.text(36, y + 48, 'SIGNATURE  ____________________', { size: 8 });
    s.text(36, 740, 'PAY FROM THIS INVOICE. A STATEMENT IS SENT ONLY ON REQUEST. SHORTAGES MUST BE REPORTED TO THE ROUTE REPRESENTATIVE.', { size: 7 });
    return truth(v, [...noBank, 'orderNumber', 'dueDate', 'taxRate', 'freight', 'supplierTaxId', 'supplierEmail'], our);
  }),

  layout('h21', { pools, goods: 'chemical', items: [8, 10], taxRate: 0, freight: [120, 780], number: (r) => `90${r.digits(8)}`, order: (r) => `45${r.digits(8)}`, shatter: 'letters' }, (s, v, r) => {
    let page = 0;
    const foot = () => {
      s.rule(50, 722, 568, 722, 0.5, '#888888');
      stack(s, 50, 732, [v.supplier.name, v.supplier.street, place(v.supplier)], { size: 7 });
      stack(s, 230, 732, [`Phone ${v.supplier.phone}`, `Fax ${v.supplier.fax}`, v.supplier.email], { size: 7 });
      stack(s, 350, 732, [v.bank.name, `ABA ${v.bank.routing}`, `Account ${v.bank.account}`], { size: 7 });
      stack(s, 490, 732, ['Fed. Tax ID', v.supplier.taxId], { size: 7 });
    };
    const top = (sheet: Sheet) => {
      page++;
      sheet.text(50, 50, 'Invoice', { size: 16, bold: true });
      pairs(sheet, 350, 568, 46, [['Document number', v.number], ['Document date', dateText(v.date, 'mm/dd/yyyy')], ['Page', String(page)]], { size: 8.5, leading: 12, valueAlign: 'right' });
      foot();
      return 92;
    };
    top(s);
    s.text(50, 104, `${v.supplier.name}, ${v.supplier.street}, ${place(v.supplier)}`, { size: 6.5, color: '#555555' });
    stack(s, 50, 120, [v.buyer.name, 'Accounts Payable', ...address(v.buyer)], { size: 10 });
    pairs(s, 350, 568, 94, [['Customer number', r.digits(7)], ['Purchase order no.', v.order], ['Purchase order date', dateText(daysAfter(v.date, -16), 'mm/dd/yyyy')], ['Sales order', `1${r.digits(7)}`], ['Delivery note', `80${r.digits(6)}`], ['Shipping date', dateText(daysAfter(v.date, -4), 'mm/dd/yyyy')]], { size: 8.5, leading: 12, valueAlign: 'right' });
    s.text(50, 184, `Ship-to: ${v.shipTo.name}, ${v.shipTo.street}, ${place(v.shipTo)}`, { size: 8.5 });
    s.text(50, 197, `Terms of payment: ${v.terms} days from document date, due ${dateText(v.due, 'mm/dd/yyyy')}. Incoterms: FCA ${v.supplier.city}`, { size: 8.5 });
    const details = v.items.map((item) => [`Material ${item.code}`, `Batch ${letters(r, 2)}${r.digits(6)}`, `Gross weight ${count(r.int(200, 9000))} LB`]);
    let y = table(s, 210, [
      { head: 'Item', x: 50, w: 36, value: (_, i) => String((i + 1) * 10).padStart(6, '0') },
      { head: 'Description', x: 92, w: 246, value: (item) => item.description },
      { head: 'Quantity', x: 338, w: 54, align: 'right', value: (item) => count(item.quantity) },
      { head: 'Unit', x: 392, w: 32, align: 'center', value: (item) => item.unit },
      { head: 'Price', x: 424, w: 64, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Value', x: 488, w: 80, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 8.5, leading: 11, gap: 8, bottom: 700, onNextPage: top, head: { rules: true, bold: false }, below: (_, i) => details[i]! });
    if (y > 620) {
      s.nextPage();
      y = top(s);
    }
    s.rule(50, y + 2, 568, y + 2);
    totals(s, y + 18, 338, 566, [['Items total', money(v.subtotal)], ['Freight', money(v.freight)], ['Sales tax 0.00 %', money(v.tax)], ['Final amount USD', money(v.total), true]], { size: 9 });
    return truth(v, ['itemNumber']);
  }),

  layout('h22', { pools, goods: 'security', items: [2, 6], taxRate: 5.5, terms: 30, number: (r) => r.digits(6) }, (s, v, r) => {
    relist(v, (item) => ({ quantity: item.unit === 'MO' ? 3 * r.int(1, 8) : 1 }));
    const dark = '#333f48';
    const customer = r.digits(5);
    s.box(40, 34, 14, 40, { fill: '#c8102e' });
    s.text(62, 50, v.supplier.name, { size: 14, bold: true, color: dark });
    s.text(62, 66, `${v.supplier.street}, ${place(v.supplier)}`, { size: 9 });
    stack(s, 572, 46, [v.supplier.email, `24 hour service ${v.supplier.phone}`], { size: 9, align: 'right' });
    s.text(40, 110, 'Invoice', { size: 16, bold: true, color: dark });
    pairs(s, 40, 130, 130, [['Invoice number', v.number], ['Invoice date', dateText(v.date, 'm/d/yyyy')], ['Customer number', customer], ['Due date', dateText(v.due, 'm/d/yyyy')]], { size: 9.5 });
    stack(s, 330, 110, ['Bill to', v.buyer.name, ...address(v.buyer), `Attn: Accounts Payable, fax ${v.buyer.fax}`], { size: 9.5 });
    s.text(40, 200, `Site: ${v.shipTo.street}, ${place(v.shipTo)}`, { size: 9.5 });
    s.text(40, 214, `Billing period ${dateText(v.date, 'm/d/yyyy')} to ${dateText(daysAfter(v.date, 90), 'm/d/yyyy')}`, { size: 9.5 });
    const y = table(s, 228, [
      { head: 'Quantity', x: 40, w: 56, align: 'center', value: (item) => String(item.quantity) },
      { head: 'Description', x: 96, w: 296, value: (item) => item.description },
      { head: 'Rate', x: 392, w: 80, align: 'right', value: (item) => priceText(item.price, '$') },
      { head: 'Amount', x: 472, w: 100, align: 'right', value: (item) => money(item.amount, { sign: '$' }) },
    ], v.items, { size: 9.5, gap: 8, head: { fill: dark, color: '#ffffff' }, zebra: '#f2f2f2' });
    totals(s, y + 22, 400, 570, [['Subtotal', money(v.subtotal, { sign: '$' })], ['Tax', money(v.tax, { sign: '$' })], ['Total due', money(v.total, { sign: '$' }), true]], { size: 10 });
    s.rule(40, 598, 572, 598, 0.5, '#999999');
    s.text(306, 609, 'Detach and return with payment', { size: 7.5, align: 'center' });
    stack(s, 40, 640, [v.supplier.name, poBox(r), place(v.supplier)], { size: 10 });
    pairs(s, 380, 570, 634, [['Invoice number', v.number], ['Customer number', customer], ['Total due', money(v.total, { sign: '$' })], ['Amount paid', '______________']], { size: 9.5, leading: 17, valueAlign: 'right' });
    return truth(v, [...noBank, 'orderNumber', 'taxRate', 'freight', 'supplierTaxId', 'itemNumber']);
  }),

  layout('h23', { pools, goods: 'pest', items: [1, 4], taxRate: 6, terms: 15, number: (r) => String(r.int(100400, 389900)), face: 'serif', shatter: 'words' }, (s, v, r) => {
    relist(v, (item) => ({ quantity: item.price < 40 ? r.int(4, 30) : r.int(1, 3) }));
    const green = '#3d5a2a';
    s.text(560, 56, v.supplier.name, { size: 18, bold: true, align: 'right', color: green });
    stack(s, 560, 71, [`${v.supplier.street}, ${place(v.supplier)}`, `${v.supplier.phone}   ${v.supplier.email}`, `Lic. No. ${r.digits(5)}   TIN ${v.supplier.taxId}`], { size: 9.5, align: 'right' });
    s.text(52, 60, 'Service Invoice', { size: 15 });
    s.text(52, 78, `# ${v.number}`, { size: 12 });
    s.rule(52, 112, 560, 112, 1, green);
    stack(s, 52, 132, ['Customer', v.buyer.name, ...address(v.buyer)], { size: 11 });
    pairs(s, 340, 430, 132, [['Service date', dateText(daysAfter(v.date, -1), 'm/d/yyyy')], ['Invoice date', dateText(v.date, 'm/d/yyyy')], ['Pay by', dateText(v.due, 'm/d/yyyy')], ['Technician', r.pick(['A. Lowry', 'S. Medrano', 'J. Tibbs'])]], { size: 11, leading: 15 });
    const y = table(s, 204, [
      { head: 'Service', x: 52, w: 278, value: (item) => item.description },
      { head: 'Each', x: 330, w: 70, align: 'right', value: (item) => priceText(item.price) },
      { head: 'No.', x: 400, w: 50, align: 'right', value: (item) => String(item.quantity) },
      { head: 'Charge', x: 450, w: 110, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 11, gap: 10, head: { rules: true } });
    totals(s, y + 24, 400, 558, [['Services', money(v.subtotal)], ['Tax 6%', money(v.tax)], ['Total', money(v.total, { sign: '$' }), true]], { size: 11 });
    s.wrap(52, y + 24, `Areas treated: ${r.pick(['kitchen, dock doors, exterior perimeter', 'break room, warehouse, dumpster pad', 'guest corridors, laundry, trash room'])}. Conditions noted: door sweep worn at receiving.`, 300, { size: 10 });
    return truth(v, [...noBank, 'orderNumber', 'freight', 'itemNumber']);
  }),

  layout('h24', { pools, goods: 'waste', items: [25, 40], terms: 20, number: (r) => `${r.int(10, 99)}-${r.digits(6)}`, shatter: 'words' }, (s, v, r) => {
    const agreed = new Map(v.items.map((item) => [item.code, item.price]));
    relist(v, (item) => ({ price: agreed.get(item.code)!, quantity: item.code === 'DISP' ? r.int(150, 1100) / 100 : r.int(1, 4) }));
    const fee = Math.round(v.subtotal * 0.085);
    totalUp(v, { fees: fee });
    const owed = r.chance(0.6) ? r.int(20000, 150000) : 0;
    const green = '#1b7f4b';
    s.text(40, 54, v.supplier.name, { size: 15, bold: true, color: green });
    stack(s, 40, 68, [poBox(r), place(v.supplier), `Customer service: ${paren(v.supplier.phone)}`], { size: 9 });
    s.box(352, 36, 220, 84, { fill: '#eaf5ee' });
    pairs(s, 362, 562, 52, [['Customer ID', `${r.digits(2)}-${r.digits(5)}`], ['Invoice Number', v.number], ['Invoice Date', dateText(v.date, 'mm/dd/yyyy')], ['Service Period', dateText(daysAfter(v.date, -30), 'mm/dd/yyyy').slice(0, 2) + dateText(daysAfter(v.date, -30), 'mm/dd/yyyy').slice(5)], ['Due Date', dateText(v.due, 'mm/dd/yyyy')]], { size: 9.5, leading: 15, valueAlign: 'right' });
    stack(s, 40, 144, [v.buyer.name, ...address(v.buyer)], { size: 10.5 });
    s.text(40, 204, `Service address: ${v.shipTo.street}, ${place(v.shipTo)}`, { size: 9 });
    const days = v.items.map(() => r.int(2, 29)).sort((a, b) => b - a);
    const top = (sheet: Sheet) => {
      sheet.text(40, 48, `${v.supplier.name}     Invoice ${v.number}, continued`, { size: 9, color: green });
      return 60;
    };
    let y = table(s, 216, [
      { head: 'Date', x: 40, w: 62, value: (_, i) => dateText(daysAfter(v.date, -days[i]!), 'mm/dd/yyyy') },
      { head: 'Ticket', x: 102, w: 56, value: (_, i) => String(641000 - days[i]! * 409 + i) },
      { head: 'Description', x: 158, w: 206, value: (item) => item.description },
      { head: 'Quantity', x: 364, w: 60, align: 'right', value: (item) => count(item.quantity, 2) },
      { head: 'Unit Price', x: 424, w: 68, align: 'right', value: (item) => priceText(item.price) },
      { head: 'Amount', x: 492, w: 80, align: 'right', value: (item) => money(item.amount) },
    ], v.items, { size: 9, gap: 6, rules: true, bottom: 740, onNextPage: top, head: { fill: green, color: '#ffffff' } });
    if (y > 590) {
      s.nextPage();
      y = top(s);
    }
    totals(s, y + 20, 350, 570, [['Service charges', money(v.subtotal)], ['Energy and environmental fee', money(fee)], ['Current invoice total', money(v.total, { sign: '$' }), true], ['Previous balance', money(owed)], ['Account balance', money(v.total + owed, { sign: '$' })]], { size: 9.5 });
    s.text(40, 700, 'Pay online, by phone or by mail. Checks returned by the bank are subject to a $35 charge.', { size: 9 });
    s.text(40, 713, 'Container contents must not include liquids, tires, batteries or hazardous waste.', { size: 9 });
    return truth(v, [...noBank, 'orderNumber', 'tax', 'taxRate', 'freight', 'supplierTaxId', 'supplierEmail', 'itemNumber']);
  }),
];
