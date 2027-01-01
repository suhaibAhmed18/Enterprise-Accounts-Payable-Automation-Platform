import { dateText, money, priceText } from '../kit/invoice.js';
import { address, stack, table, totals } from '../kit/blocks.js';
import { layout } from '../kit/layout.js';
import { cityLine, later, pairs, parens, reprice, retally, row, sumOf, truth, whole } from './parts.js';
import { pools } from './pools.js';

/** Monthly bills with an account balance around them. */
export const bills = [
  // Electric cooperative: meter reading, earlier balance, payment slip
  layout('h22', { pools, goods: 'power', items: [1, 1], taxRate: 6, terms: 20, number: (r) => String(r.int(880000000, 889999999)) }, (sheet, inv, random) => {
    const { supplier: s, buyer: b, shipTo } = inv;
    const day = (d: Date) => dateText(d, 'mm/dd/yyyy');
    const [before, used, demand] = [random.int(20000, 88000), random.int(140, 620), random.int(38, 190)];
    const energy = used * 40;
    inv.items = [
      row('Basic service charge', '', 1, random.pick([45, 62.5, 85])), row('Energy charge', 'kWh', energy, random.int(682, 948) / 10000), row('Demand charge', 'kW', demand, random.int(780, 1240) / 100),
      row('Power cost adjustment', 'kWh', energy, random.int(21, 89) / 10000), ...(random.chance(0.6) ? [row('Security light, 2 fixtures', '', 1, 23.9)] : []),
    ];
    retally(inv);
    const earlier = random.int(60000, 240000);
    const open = random.chance(0.7) ? random.int(4000, 30000) : 0;
    const account = `${random.int(100, 999)}-${random.int(1000, 9999)}-${random.int(10, 99)}`;
    sheet.text(40, 54, s.name, { size: 16, bold: true, color: '#0f6e3c' });
    stack(sheet, 40, 67, [`${s.street}, ${cityLine(s)}`, `Office and outages: ${parens(s.phone)}`, s.web], { size: 8.5 });
    pairs(sheet, 54, 400, 572, [['Account Number', account], ['Invoice Number', inv.number], ['Bill Date', day(inv.date)], ['Due Date', day(inv.due)]], { valueAlign: 'right', valueStyle: { bold: true } });
    sheet.rule(40, 108, 572, 108, 2, '#0f6e3c');
    sheet.text(40, 126, 'Service for', { size: 8, color: '#555555' });
    stack(sheet, 40, 138, [b.name, shipTo.street, cityLine(shipTo)], { size: 9.5 });
    sheet.text(320, 126, 'ACCOUNT SUMMARY', { bold: true });
    totals(sheet, 140, 320, 572, [
      ['Previous Balance', money(earlier, { sign: '$' })], [`Payment Received ${day(later(inv.date, -12))}`, money(open - earlier, { sign: '$' })], ['Balance Forward', money(open, { sign: '$' })],
      ['Current Charges', money(inv.total, { sign: '$' })], ['Total Account Balance', money(open + inv.total, { sign: '$' }), true],
    ], { leading: 13 });
    sheet.text(40, 222, 'METER READING', { bold: true });
    const heads = ['Meter', 'Service From', 'Service To', 'Days', 'Previous', 'Present', 'Multiplier', 'kWh Used'];
    const values = [`E${random.int(40000, 49999)}`, day(later(inv.date, -34)), day(later(inv.date, -4)), '30', whole(before), whole(before + used), '40', whole(energy)];
    sheet.box(40, 228, 532, 15, { fill: '#e2efe7' });
    heads.forEach((head, n) => {
      const x = 102 + n * 67;
      sheet.text(x, 239, head, { size: 8.5, align: 'right' });
      sheet.text(x, 254, values[n]!, { size: 9, align: 'right' });
    });
    sheet.text(40, 282, 'CURRENT CHARGES', { bold: true });
    const flat = (unit: string) => unit === '';
    const y = table(sheet, 288, [
      { head: 'Description', x: 40, w: 252, value: (i) => i.description },
      { head: 'Usage', x: 292, w: 70, align: 'right', value: (i) => (flat(i.unit) ? '' : whole(i.quantity)) },
      { head: 'Unit', x: 370, w: 40, value: (i) => i.unit },
      { head: 'Rate', x: 410, w: 70, align: 'right', value: (i) => (flat(i.unit) ? '' : i.price < 1 ? i.price.toFixed(4) : priceText(i.price)) },
      { head: 'Amount', x: 480, w: 92, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { size: 9, gap: 5, head: { fill: '#e2efe7', bold: false, size: 8.5 } });
    totals(sheet, y + 16, 292, 570, [['Electric Service Subtotal', money(inv.subtotal)], [`State Sales Tax ${inv.taxRate}%`, money(inv.tax)], ['Total Current Charges', money(inv.total, { sign: '$' }), true]], { leading: 14 });
    sheet.wrap(40, 500, 'Report an outage at any hour by calling the number above. A late charge of 1.5% is added to balances not paid by the due date.', 532, { size: 8.5 });
    for (let x = 40; x < 570; x += 8) sheet.rule(x, 590, x + 4, 590, 0.7);
    sheet.text(306, 602, 'Detach and return this part with your payment', { size: 7.5, align: 'center' });
    stack(sheet, 40, 634, [b.name, ...address(b)], { size: 9.5 });
    pairs(sheet, 634, 380, 572, [['Account Number', account], ['Due Date', day(inv.due)], ['Amount Enclosed', '$ ____________']], { valueAlign: 'right' });
    stack(sheet, 380, 700, [s.name, `PO Box ${random.int(1000, 9899)}`, cityLine(s)], { size: 9.5 });
    const all = truth(inv, ['orderNumber', 'freight', 'itemNumber', 'supplierEmail', 'supplierTaxId', 'routingNumber', 'accountNumber']);
    inv.items.forEach((item, n) => flat(item.unit) && Object.assign(all.lines[n]!, { quantity: null, unitPrice: null }));
    return all;
  }),

  // Phone and internet bill: summary on the first page, services on the following pages
  layout('h23', { pools, goods: 'telecom', items: [34, 42], shatter: 'letters', terms: 25, number: (r) => `${r.digits(3)}${r.int(1000000, 9999999)}`.replace(/^0/, '4') }, (sheet, inv, random) => {
    const { supplier: s, buyer: b } = inv;
    const day = (d: Date) => dateText(d, 'Mon d, yyyy');
    const price = new Map(pools.goods['telecom']!.map(([, name, , base]) => [name, base]));
    const sites = random.shuffled(['Main office', 'Warehouse', 'North branch', 'Plant 2']).slice(0, 3);
    const each = Math.ceil(inv.items.length / sites.length);
    reprice(inv, (i) => price.get(i.description)!, (i) => (i.description.includes('seat') || i.description.includes('Voicemail') ? random.int(2, 36) : random.int(1, 4)));
    inv.subtotal = sumOf(inv.items);
    const taxes: [string, number][] = [['State sales tax', 0.0575], ['County sales tax', 0.0125], ['City utility tax', 0.02]].map(([name, rate]) => [name as string, Math.round(inv.subtotal * (rate as number))]);
    inv.tax = taxes.reduce((sum, [, amount]) => sum + amount, 0);
    inv.total = inv.subtotal + inv.tax;
    const earlier = random.int(200000, 560000);
    const account = `${random.int(8000, 8999)} ${random.digits(4)} ${random.digits(4)}`;
    const head = (on: typeof sheet) => {
      on.text(40, 52, s.name, { size: 13, bold: true, color: '#5b2a86' });
      pairs(on, 44, 420, 572, [['Invoice number', inv.number], ['Account number', account], ['Invoice date', day(inv.date)], ['Page', String(on.pages)]], { valueAlign: 'right', size: 8.5, leading: 11.5 });
      on.rule(40, 88, 572, 88, 1, '#5b2a86');
      return 104;
    };
    head(sheet);
    stack(sheet, 40, 124, [b.name, 'Attn: Accounts Payable', ...address(b)], { size: 10 });
    sheet.text(40, 204, 'Your bill at a glance', { size: 14, color: '#5b2a86' });
    totals(sheet, 226, 40, 320, [
      ['Previous balance', money(earlier, { sign: '$' })], [`Payment received ${day(later(inv.date, -9))}, thank you`, money(-earlier, { sign: '$' })], ['Remaining balance', '$0.00'],
      ['Monthly services', money(inv.subtotal, { sign: '$' })], ['Taxes', money(inv.tax, { sign: '$' })], ['Total new charges', money(inv.total, { sign: '$' }), true],
    ], { size: 10 });
    sheet.box(360, 190, 212, 78, { fill: '#efe8f5' });
    sheet.text(372, 210, 'Amount due', { size: 10 });
    sheet.text(560, 212, money(inv.total, { sign: '$' }), { size: 16, bold: true, align: 'right' });
    sheet.text(372, 236, 'Payment due date', { size: 10 });
    sheet.text(560, 236, day(inv.due), { size: 10, bold: true, align: 'right' });
    sheet.text(372, 256, 'AutoPay is off for this account.', { size: 8.5 });
    sheet.text(40, 372, 'News about your service', { size: 11, bold: true });
    sheet.wrap(40, 387, 'Maintenance on our fiber network is planned for the second Sunday of next month between 1 am and 4 am. Service may be interrupted for up to 15 minutes. Your rates do not change this month.', 420, { size: 9 });
    stack(sheet, 40, 440, [`Billing questions: ${s.phone}`, `Email: ${s.email}`], { size: 9 });
    sheet.rule(40, 610, 572, 610, 0.5, '#999999');
    sheet.text(40, 626, 'Return this slip with your check.', { size: 8 });
    stack(sheet, 40, 650, [s.name, `P.O. Box ${random.int(1000, 9899)}`, cityLine(s)], { size: 10 });
    pairs(sheet, 650, 400, 572, [['Account number', account], ['Pay by', day(inv.due)], ['Amount due', money(inv.total, { sign: '$' })]], { valueAlign: 'right' });
    sheet.nextPage();
    let y = head(sheet);
    sheet.text(40, y, `Monthly services, ${day(inv.date)} to ${day(later(inv.date, 29))}`, { size: 11, bold: true });
    y = table(sheet, y + 10, [
      { head: 'Service', x: 40, w: 226, value: (i) => i.description },
      { head: 'Location', x: 266, w: 104, value: (_, n) => sites[Math.floor(n / each)]! },
      { head: 'Qty', x: 370, w: 40, align: 'right', value: (i) => String(i.quantity) },
      { head: 'Monthly rate', x: 410, w: 76, align: 'right', value: (i) => priceText(i.price) },
      { head: 'Charge', x: 486, w: 86, align: 'right', value: (i) => money(i.amount) },
    ], inv.items, { rules: true, gap: 9, bottom: 740, head: { bold: true }, onNextPage: (on) => head(on) });
    if (y > 620) {
      sheet.nextPage();
      y = head(sheet);
    }
    totals(sheet, y + 20, 340, 570, [['Total monthly services', money(inv.subtotal), true], ...taxes.map(([name, amount]): [string, string] => [name, money(amount)]), ['Total taxes', money(inv.tax), true]]);
    return ['orderNumber', 'freight', 'taxRate', 'itemNumber', 'supplierTaxId', 'routingNumber', 'accountNumber'];
  }),
];
