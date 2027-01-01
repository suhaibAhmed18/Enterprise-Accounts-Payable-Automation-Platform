import { describe, expect, it } from 'vitest';
import { findFields } from '../src/fields/find.js';
import type { FieldName } from '../src/types.js';
import { page, type Text } from './page.js';

/** Wordings found on invoices of many kinds, each with the value in the three usual places. */
const places = (label: string, value: string): [string, Text[]][] => [
  ['beside it', [[330, 60, label], [480, 60, value]]],
  ['in one text', [[330, 60, /[:#]$/.test(label) ? `${label} ${value}` : `${label}: ${value}`]]],
  ['under it', [[330, 60, label], [330, 74, value]]],
  ['in a grid', [[330, 60, label], [480, 60, 'Terms'], [330, 74, value], [480, 74, 'Net 30']]],
];

const WORDINGS: Partial<Record<FieldName, { value: string; text: string; labels: string[] }>> = {
  number: {
    value: 'K-20418', text: 'K-20418',
    labels: ['Invoice #', 'Invoice No.', 'Invoice No', 'INVOICE NO:', 'Invoice Number', 'Inv #', 'Inv. #', 'Inv No.', 'Inv. No.', 'INV#', 'Invoice Nbr', 'Invoice Num.', 'Invoice ID', 'Invoice Nr.', 'Our Invoice No.', 'Tax Invoice No.', 'Bill No.', 'Bill #', 'Bill number', 'Billing number', 'Document No.', 'Document #', 'Document number', 'Doc. No.', 'Statement No.', 'Invoice Ref', 'Invoice reference', 'Invoice/Bill No.', 'Freight bill no.', 'Invoice', 'INVOICE:', 'Invoice & Ref No.', 'Sales Invoice #', 'Service Invoice #', 'Invoice code', 'Invoice doc no.'],
  },
  date: {
    value: '2026-03-04', text: '03/04/2026',
    labels: ['Invoice date', 'Inv. date', 'Inv date', 'INVOICE DATE:', 'Date', 'Date:', 'Bill date', 'Billing date', 'Date of invoice', 'Invoiced', 'Invoiced on', 'Issued', 'Issued on', 'Issue date', 'Date issued', 'Date of issue', 'Billed on', 'Date billed', 'Document date', 'Doc. date', 'Invoice dated', 'Dated', 'Statement date', 'Date invoiced', 'Inv. Dt.'],
  },
  dueDate: {
    value: '2026-04-03', text: '04/03/2026',
    labels: ['Due date', 'Due', 'Due:', 'Payment due', 'Pay by', 'Please pay by', 'Date due', 'Due by', 'Due on', 'Payment due by', 'Payment due date', 'Net due date', 'Net due', 'Invoice due', 'Invoice due date', 'Payable by', 'Pmt due', 'Pay on or before', 'Due no later than', 'Remit by'],
  },
  orderNumber: {
    value: '4500-7731', text: '4500-7731',
    labels: ['PO #', 'P.O. #', 'PO Number', 'P.O. Number', 'P.O. No.', 'PO No', 'PO:', 'P.O.', 'Customer PO', 'Customer P.O. #', 'Cust PO', 'Cust. PO #', 'Cust P.O. No.', 'Purchase order', 'Purchase Order #', 'Purchase order no.', 'Purchase Order Number', 'Your PO', 'Your PO number', 'Your order no.', 'Your order', 'Customer order no.', 'Cust order #', 'Buyer PO', 'Client PO #', 'PO/Ref', 'PO ref', 'Purch. order', 'Purch. Ord. No.', 'Your P.O.', 'Customer purchase order', 'PO # / Release', 'P/O No.'],
  },
  supplierTaxId: { value: '12-3456789', text: '12-3456789', labels: ['EIN', 'EIN:', 'FEIN', 'Fed ID', 'Federal ID', 'Federal ID #', 'Federal Tax ID', 'Tax ID', 'Tax ID #', 'Tax ID No.', 'TIN', 'Federal EIN', 'Fed. I.D. No.', 'Employer ID', 'Employer identification number', 'Taxpayer ID', 'F.E.I.N.', 'Fed Tax ID', 'Federal Tax Identification Number', 'IRS No.', 'Tax I.D. No.', 'Tax identification number'] },
  supplierPhone: { value: '937-555-0199', text: '(937) 555-0199', labels: ['Phone', 'Phone:', 'Tel', 'Tel.', 'Tel:', 'Telephone', 'Ph', 'Ph:', 'Ph.', 'P:', 'T:', 'Call', 'Office', 'Toll free', 'Main', 'Phone no.', 'Phone #', 'Customer service', 'Questions?', 'Questions? Call', 'Billing inquiries'] },
};

describe.each(Object.entries(WORDINGS))('%s', (name, { value, text, labels }) => {
  it.each(labels)('"%s"', (label) => {
    const missed = places(label, text).filter(([, texts]) => {
      const { fields } = findFields([page(texts)], { recognized: false });
      const found = fields[name as FieldName];
      return found?.value !== value;
    });
    expect(missed.map(([place]) => place)).toEqual([]);
  });
});

describe('ways to write a value', () => {
  const read = (label: string, text: string, name: FieldName) => places(label, text).map(([, texts]) => findFields([page(texts)], { recognized: false }).fields[name]?.value);

  it.each(['INV/2026/00123', '10-24-0017', '0001-A', 'INV 2026 0012', '100-234-5678', '7', '00012', 'SI-000123/A', 'F2026.00123', '2026-03-118', 'INV_2026_77', '12345R1', '000-1182-06', '26-0118', 'B&G-1182', '1182*', '48.1182', 'WEB#1182', '2026118-IN', '2602-1182', '03-1182', '7606708626', '30-303550', '1/1182'])('invoice number %s', (text) => {
    expect(read('Invoice #', text, 'number')).toEqual(Array(4).fill(text.replace('*', '')));
  });
  it.each(['(937) 555-0199', '937-555-0199', '937.555.0199', '(937)555-0199', '937/555-0199', '937 555 0199', '1-937-555-0199', '1 (937) 555-0199', '+1 937 555 0199', '1.937.555.0199', '937-555-0199 ext. 4', '937-555-0199 x4'])('phone number %s', (text) => {
    for (const value of read('Phone', text, 'supplierPhone')) expect(value).toMatch(/^937-555-0199(?: ext\. 4)?$/);
  });
  it.each(['03/04/2026', '3/4/26', '3-4-2026', '03.04.2026', 'March 4, 2026', 'Mar 4, 2026', 'Mar. 4, 2026', '4 Mar 2026', '04-Mar-26', '2026-03-04', 'MAR-04-2026', 'Wed, Mar 4, 2026', '3/4/2026 10:22 AM', '03 / 04 / 2026', "4-Mar-'26", '04MAR2026'])('date %s', (text) => {
    expect(read('Invoice date', text, 'date')).toEqual(Array(4).fill('2026-03-04'));
  });
  it.each(['$270.30', '$ 270.30', 'USD 270.30', '270.30 USD', 'US$270.30', '$270.30 USD', '$270.30*', '270.30', '$ 270.30 USD', 'USD $270.30'])('total %s', (text) => {
    expect(read('Invoice total', text, 'total')).toEqual(Array(4).fill('270.30'));
  });
});

describe('sums', () => {
  const goods: Text[] = [[40, 300, 'Description'], [360, 300, 'Qty'], [420, 300, 'Price'], [500, 300, 'Amount'], [40, 316, 'Blue pump'], [360, 316, '2'], [420, 316, '100.00'], [500, 316, '200.00'], [40, 332, 'Valve'], [360, 332, '10'], [420, 332, '5.50'], [500, 332, '55.00']];
  const read = (rows: [string, string][]) => findFields([page([...goods, ...rows.flatMap(([label, amount], i): Text[] => [[400, 380 + i * 14, label], [500, 380 + i * 14, amount]])])], { recognized: false }).fields;

  it.each(['Subtotal', 'Sub-total', 'Sub Total:', 'Invoice subtotal', 'Merchandise', 'Merchandise total', 'Total merchandise', 'Net amount', 'Net sales', 'Goods total', 'Product total', 'Total products', 'Material', 'Total materials', 'Total labor', 'Sale amount', 'Gross amount', 'Net invoice', 'Total before tax', 'Pre-tax total', 'Total charges', 'Taxable amount', 'Taxable subtotal', 'Amount', 'Total net', 'Services', 'Fees', 'Total for services', 'Order subtotal', 'Items', 'Sum', 'Total excl. tax', 'Parts', 'Current charges', 'Line item total', 'Net total'])('"%s" before tax and total', (label) => {
    expect(read([[label, '255.00'], ['Sales tax', '15.30'], ['Total', '270.30']])).toMatchObject({ subtotal: { value: '255.00' }, tax: { value: '15.30' }, total: { value: '270.30' } });
  });
  it.each(['Total', 'TOTAL:', 'Invoice total', 'Grand total', 'Total due', 'Amount due', 'Balance due', 'Total amount', 'Total amount due', 'Please pay', 'Please pay this amount', 'Pay this amount', 'Total invoice', 'Invoice amount', 'Total USD', 'Total (USD)', 'Net due', 'Amount payable', 'Total payable', 'Balance', 'Amount owed', 'TOTAL DUE USD', 'Total incl. tax', 'Total including tax', 'Invoice Total Due', 'Total this invoice', 'Amount to pay', 'Total to pay', 'Net amount due', 'Total owing', 'You owe'])('"%s" after subtotal and tax', (label) => {
    expect(read([['Subtotal', '255.00'], ['Sales tax', '15.30'], [label, '270.30']])).toMatchObject({ subtotal: { value: '255.00' }, total: { value: '270.30' } });
  });
  it.each(['Freight', 'Shipping', 'Shipping & handling', 'Shipping and handling', 'S&H', 'S & H', 'Delivery', 'Delivery charge', 'Delivery fee', 'Freight charge', 'Freight out', 'Shipping charges', 'Postage', 'Estimated freight', 'Freight (prepaid)', 'Ship & handle', 'Shpg & hdlg', 'Freight/Delivery', 'Courier', 'UPS Ground', 'FedEx', 'Truck delivery', 'Shipping cost', 'Transportation', 'Frt', 'Outbound freight', 'Shipping/Handling', 'Freight & handling', 'Cartage'])('"%s" between them', (label) => {
    expect(read([['Subtotal', '255.00'], [label, '20.00'], ['Sales tax', '15.30'], ['Total', '290.30']])).toMatchObject({ freight: { value: '20.00' }, total: { value: '290.30' } });
  });
  it.each(['Tax', 'Sales tax', 'Sales Tax (6%)', 'Tax 6%', 'Tax @ 6.0%', 'State tax', 'State sales tax', 'OH sales tax', 'Ohio Sales Tax 6%', 'Sales/Use tax', 'Tax (6.000%)', 'TX tax', 'Taxes', 'Total tax', '6% tax', '6.0% Sales Tax', 'Local tax', 'Est. tax', 'Tax amount', 'Sales tax - Cuyahoga County', 'Use tax', 'Plus tax', 'State & local tax', 'Franklin County tax', 'Sales tax on materials', 'Tax: OH 6%'])('"%s" between them', (label) => {
    expect(read([['Subtotal', '255.00'], [label, '15.30'], ['Total', '270.30']])).toMatchObject({ tax: { value: '15.30' }, total: { value: '270.30' } });
  });
});
