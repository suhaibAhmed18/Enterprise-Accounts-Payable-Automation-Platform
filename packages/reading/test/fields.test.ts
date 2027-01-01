import { describe, expect, it } from 'vitest';
import { findFields, type FindOptions } from '../src/fields/find.js';
import { lengthOf, type PageTokens, type Token } from '../src/layout/tokens.js';

type Text = [x: number, y: number, text: string, size?: number];

/** A page from pieces of text at some places, in points. */
function page(texts: Text[], number = 1): PageTokens {
  const tokens: Token[] = texts.flatMap(([x, y, text, size = 9]) => {
    let at = x;
    return text.split(' ').map((word) => {
      const wide = lengthOf(word) * size;
      const token: Token = { text: word, page: number, x: at, right: at + wide, base: y, size, confidence: 1, box: { page: number, x: at / 612, y: (y - size * 0.8) / 792, w: wide / 612, h: size / 792 } };
      at += wide + size * 0.28;
      return token;
    });
  });
  return { page: number, width: 612, height: 792, tokens };
}
const find = (texts: Text[], options: Partial<FindOptions> = {}) => findFields([page(texts)], { recognized: false, ...options });

const HEAD: Text[] = [[40, 50, 'Acme Supply Co.', 15], [40, 64, '12 Mill Street'], [40, 76, 'Dayton, OH 45402']];
const GOODS: Text[] = [
  [40, 300, 'Item'], [120, 300, 'Description'], [360, 300, 'Qty'], [420, 300, 'Price'], [500, 300, 'Amount'],
  [40, 316, 'A-100'], [120, 316, 'Blue pump'], [360, 316, '2'], [420, 316, '100.00'], [500, 316, '200.00'],
  [40, 332, 'B-200'], [120, 332, 'Steel valve'], [360, 332, '10'], [420, 332, '5.50'], [500, 332, '55.00'],
];

describe('labels and values', () => {
  it.each([
    ['to the right', [[400, 50, 'Invoice #'], [500, 50, 'AB-1044']]],
    ['in the same text', [[400, 50, 'Invoice No.: AB-1044']]],
    ['below', [[400, 50, 'Bill number'], [400, 63, 'AB-1044']]],
    ['under a label of two rows', [[400, 50, 'Invoice'], [400, 60, 'Number'], [480, 50, 'Customer'], [480, 60, 'Number'], [400, 74, 'AB-1044'], [480, 74, '77120']]],
    ['behind the title', [[400, 50, 'INVOICE AB-1044', 16]]],
  ] as [string, Text[]][])('finds the invoice number %s', (_, texts) => expect(find(texts).fields.number).toMatchObject({ value: 'AB-1044' }));

  it('leaves other numbers alone', () => {
    const { fields } = find([[400, 50, 'Customer No.'], [500, 50, '88123'], [400, 63, 'Order date'], [500, 63, '3/1/2026'], [40, 700, 'PO Box 4471, Dayton, OH 45402']]);
    expect(fields.number).toBeUndefined();
    expect(fields.orderNumber).toBeUndefined();
    expect(fields.date).toBeUndefined();
  });

  it('does not take the original invoice of a credit memo for its number', () => {
    const { fields } = find([[400, 50, 'Credit memo no.'], [500, 50, 'CM-77'], [400, 63, 'Original invoice'], [500, 63, 'INV-500']]);
    expect(fields.number?.value).toBe('CM-77');
  });

  it('is unsure when two numbers have an equal claim', () => {
    const { fields } = find([[400, 50, 'Invoice number'], [500, 50, '5001'], [400, 90, 'Invoice number'], [500, 90, '5002']]);
    expect(fields.number!.confidence).toBeLessThan(0.8);
  });

  it('reads the order number of the buyer under many names', () => {
    for (const label of ['P.O. #', 'Customer PO', 'Purchase Order No.', 'Your order no.', 'PO Number:']) expect(find([[400, 50, label], [500, 50, '4500-77']]).fields.orderNumber?.value).toBe('4500-77');
  });

  it('doubts a due date before the invoice date', () => {
    const { fields, problems } = find([[400, 50, 'Invoice date'], [500, 50, '3/10/2026'], [400, 63, 'Due date'], [500, 63, '2/10/2026']]);
    expect(fields.dueDate!.confidence).toBeLessThan(0.8);
    expect(problems).toContain('The due date is before the invoice date.');
  });
});

describe('sender and buyer', () => {
  const buyer: Text[] = [[40, 120, 'Bill to'], [40, 133, 'Hartwell Foods Inc.'], [40, 145, '900 Oak Avenue'], [40, 157, 'Boise, ID 83702']];

  it('takes the sender for the supplier, not the buyer', () => {
    const { fields } = find([...HEAD, ...buyer]);
    expect(fields.supplierName).toMatchObject({ value: 'Acme Supply Co.' });
    expect(fields.billTo?.value).toBe('Hartwell Foods Inc.');
  });

  it('never takes one of our own names, even when it stands on top in large letters', () => {
    const { fields } = find([[40, 50, 'Hartwell Foods, Inc.', 18], [40, 64, '900 Oak Avenue'], [40, 76, 'Boise, ID 83702'], [40, 700, 'Remit to: Acme Supply Co.']], { ourNames: ['HARTWELL FOODS'] });
    expect(fields.supplierName?.value).toBe('Acme Supply Co.');
  });

  it('takes mail and phone of the supplier', () => {
    const { fields } = find([...HEAD, [40, 88, 'Phone 937-555-0199 Fax 937-555-0100'], [40, 100, 'ar@acmesupply.com'], ...buyer, [40, 169, 'ap@hartwellfoods.com'], [40, 181, '208-555-0111']]);
    expect(fields.supplierPhone?.value).toBe('937-555-0199');
    expect(fields.supplierEmail?.value).toBe('ar@acmesupply.com');
  });
});

describe('bank details', () => {
  it('reads a valid routing number with its account', () => {
    const { fields } = find([[40, 700, 'Routing number: 021000021'], [40, 712, 'Account number: 445566778']]);
    expect(fields.routingNumber).toMatchObject({ value: '021000021', confidence: 0.97 });
    expect(fields.accountNumber?.value).toBe('445566778');
  });

  it('is not sure about a routing number with a wrong check digit', () => expect(find([[40, 700, 'ABA # 021000022']]).fields.routingNumber!.confidence).toBeLessThan(0.5));
  it('does not take the customer account for a bank account', () => expect(find([[400, 50, 'Account number'], [500, 50, '445566778']]).fields.accountNumber).toBeUndefined());
});

describe('amounts', () => {
  const totals = (rows: [string, string][]): Text[] => rows.flatMap(([label, amount], i): Text[] => [[400, 380 + i * 14, label], [500, 380 + i * 14, amount]]);

  it('is sure when everything adds up', () => {
    const { fields, lines, problems } = find([...GOODS, ...totals([['Subtotal', '255.00'], ['Freight', '20.00'], ['Sales tax 6%', '15.30'], ['Total', '$290.30']])]);
    expect(fields).toMatchObject({ subtotal: { value: '255.00' }, freight: { value: '20.00' }, tax: { value: '15.30' }, taxRate: { value: '6' }, total: { value: '290.30' } });
    expect(fields.total!.confidence).toBeGreaterThan(0.95);
    expect(lines).toMatchObject([{ description: 'Blue pump', itemNumber: 'A-100', quantity: '2', unitPrice: '100.00', amount: '200.00' }, { description: 'Steel valve', amount: '55.00' }]);
    expect(problems).toEqual([]);
  });

  it('says so when they do not, and changes nothing to make them fit', () => {
    const { fields, problems } = find([...GOODS, ...totals([['Subtotal', '255.00'], ['Sales tax', '15.30'], ['Total', '$299.30']])]);
    expect(fields.total!.value).toBe('299.30');
    expect(fields.total!.confidence).toBeLessThan(0.8);
    expect(problems).toContain('The amounts on this invoice do not add up to its total.');
  });

  it('takes the total and not what is left after a deposit', () => {
    const { fields } = find([...GOODS, ...totals([['Subtotal', '255.00'], ['Tax', '15.30'], ['Total', '270.30'], ['Less deposit', '-100.00'], ['Balance due', '170.30']])]);
    expect(fields.total!.value).toBe('270.30');
  });

  it('knows a discount and adds up two taxes', () => {
    const { fields } = find([...GOODS, ...totals([['Subtotal', '255.00'], ['Less 10% discount', '(25.50)'], ['State tax 5%', '11.48'], ['County tax 1%', '2.30'], ['Invoice total', '243.28']])]);
    expect(fields).toMatchObject({ subtotal: { value: '255.00' }, tax: { value: '13.78' }, taxRate: { value: '6' }, total: { value: '243.28' } });
  });

  it('marks a line whose multiplication is wrong', () => {
    const broken = GOODS.map((t): Text => (t[2] === '200.00' ? [t[0], t[1], '210.00'] : t));
    const { lines, problems } = find([...broken, ...totals([['Subtotal', '255.00'], ['Total', '255.00']])]);
    expect(lines[0]!.confidence).toBeLessThan(0.8);
    expect(problems.join(' ')).toMatch(/quantity times the price/);
  });

  it('turns the plain amounts of a credit memo negative', () => {
    const { fields, lines, problems } = find([[400, 50, 'CREDIT MEMO', 16], ...GOODS, ...totals([['Subtotal', '255.00'], ['Total', '255.00']])]);
    expect(fields.total!.value).toBe('-255.00');
    expect(lines[0]).toMatchObject({ amount: '-200.00', quantity: '-2', unitPrice: '100.00' });
    expect(problems).toContain('This is a credit memo, so its amounts are shown as negative.');
  });

  it('joins descriptions over several rows', () => {
    const { lines } = find([...GOODS, [120, 343, 'with brass fittings'], [120, 354, 'and a long handle'], ...totals([['Total', '255.00']])]);
    expect(lines[1]!.description).toBe('Steel valve with brass fittings and a long handle');
  });

  it('finds nothing where there is nothing', () => {
    const { fields, lines, problems } = find([[40, 50, 'Meeting notes from Tuesday']]);
    expect(Object.keys(fields).filter((name) => fields[name as keyof typeof fields]!.confidence >= 0.8)).toEqual([]);
    expect(lines).toEqual([]);
    expect(problems).toContain('No total was found.');
  });
});
