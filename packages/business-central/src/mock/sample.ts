import { createHash } from 'node:crypto';
import type { MockAccount, MockCompanyData, MockDimension, MockOrder, MockVendor } from './company.js';

const START = '2026-01-05T08:00:00Z';
const NO_ID = '00000000-0000-0000-0000-000000000000';

/** The same name always gives the same ID, so that tests and demos can rely on it. */
export function sampleId(...names: string[]): string {
  const hex = createHash('sha256').update(names.join('/')).digest('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), `4${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`, hex.slice(20, 32)].join('-');
}

/** Two invented companies in the United States with everything that an invoice needs. */
export function sampleCompanies(): MockCompanyData[] {
  return [company('Harbor Supply', 'Harbor Supply, Inc.'), company('Harbor Logistics', 'Harbor Logistics LLC')];
}

function company(name: string, displayName: string): MockCompanyData {
  const id = (...names: string[]) => sampleId(name, ...names);
  const terms = [
    { id: id('terms', '30'), code: '30 DAYS', name: 'Net 30 days', dueDateCalculation: '30D', days: 30 },
    { id: id('terms', '10'), code: '10 DAYS', name: 'Net 10 days', dueDateCalculation: '10D', days: 10 },
  ];

  const vendor = (number: string, vendorName: string, city: string, state: string, postalCode: string, more: Partial<MockVendor> = {}): MockVendor => ({
    id: id('vendor', number),
    number,
    name: vendorName,
    addressLine1: `${number.slice(0, 3)} Market Street`,
    city,
    state,
    country: 'US',
    postalCode,
    phoneNumber: '',
    email: `billing@${vendorName.toLowerCase().replace(/[^a-z]+/g, '-').replace(/-$/, '')}.example`,
    taxRegistrationNumber: '',
    currencyCode: '',
    paymentTermsId: terms[0]!.id,
    blocked: ' ',
    taxLiable: false,
    modifiedAt: START,
    ...more,
  });

  const account = (number: string, accountName: string, category: string, more: Partial<MockAccount> = {}): MockAccount => ({
    id: id('account', number),
    number,
    name: accountName,
    category,
    subCategory: '',
    accountType: 'Posting',
    blocked: false,
    directPosting: true,
    taxGroup: 'NONTAXABLE',
    modifiedAt: START,
    ...more,
  });

  const dimension = (code: string, dimensionName: string, values: [string, string][]): MockDimension => ({
    id: id('dimension', code),
    code,
    name: dimensionName,
    values: values.map(([value, valueName]) => ({ id: id('dimension', code, value), code: value, name: valueName, modifiedAt: START })),
    modifiedAt: START,
  });

  const order = (number: string, vendorNumber: string, lines: [string, string, string, string, string][]): MockOrder => ({
    id: id('order', number),
    number,
    orderDate: '2026-11-16',
    vendorId: id('vendor', vendorNumber),
    currencyCode: '',
    fullyReceived: false,
    status: 'Open',
    modifiedAt: START,
    lines: lines.map(([description, quantity, unitCost, amount, received], index) => ({
      id: id('order', number, String(index)),
      sequence: (index + 1) * 10_000,
      lineType: 'Item',
      itemId: id('item', description),
      accountId: NO_ID,
      number: `10${index}0`,
      description,
      unit: 'PCS',
      quantity,
      unitCost,
      amount,
      tax: '0',
      received,
      invoiced: '0',
    })),
  });

  return {
    id: id('company'),
    name,
    displayName,
    currencyCode: 'USD',
    currencies: ['CAD', 'EUR'],
    taxArea: 'CHICAGO, IL',
    taxRates: { 'CHICAGO, IL': { MATERIALS: '10.25', NONTAXABLE: '0' } },
    taxGroups: [
      { id: id('tax', 'MATERIALS'), code: 'MATERIALS', name: 'Taxable raw materials' },
      { id: id('tax', 'NONTAXABLE'), code: 'NONTAXABLE', name: 'Nontaxable' },
    ],
    allowPostingFrom: '2026-12-01',
    allowPostingTo: '2099-12-31',
    allowDeletionBefore: '',
    vendors: [
      vendor('10000', 'Lakeside Packaging', 'Chicago', 'IL', '60607', { taxRegistrationNumber: '36-5550101' }),
      vendor('20000', 'Bluestem Office Supply', 'Omaha', 'NE', '68102', { paymentTermsId: terms[1]!.id }),
      vendor('30000', 'Ridgeline Freight', 'Denver', 'CO', '80202', { taxLiable: true }),
      vendor('40000', 'Maple Cold Storage', 'Toronto', 'ON', 'M5V 2T6', { country: 'CA', currencyCode: 'CAD' }),
      vendor('50000', 'Old Mill Printing', 'Gary', 'IN', '46402', { blocked: 'All' }),
      vendor('60000', 'Prairie Cleaning', 'Joliet', 'IL', '60432', { blocked: 'Payment' }),
    ],
    accounts: [
      account('20000', 'Accounts Payable', 'Liabilities', { directPosting: false }),
      account('60000', 'Operating Expenses', 'Expense', { accountType: 'Heading' }),
      account('60100', 'Packaging Materials', 'Expense', { taxGroup: 'MATERIALS' }),
      account('60200', 'Office Supplies', 'Expense', { taxGroup: 'MATERIALS' }),
      account('60300', 'Freight In', 'Cost of Goods Sold'),
      account('60400', 'Cleaning', 'Expense', { requiredDimension: 'DEPARTMENT' }),
      account('60500', 'Repairs', 'Expense', { defaultValueId: id('dimension', 'DEPARTMENT', 'ADM') }),
      account('60900', 'Sales Tax on Purchases', 'Expense'),
      account('61000', 'Travel until 2024', 'Expense', { blocked: true }),
    ],
    dimensions: [
      dimension('DEPARTMENT', 'Department', [['ADM', 'Administration'], ['OPS', 'Operations'], ['WHS', 'Warehouse']]),
      dimension('PROJECT', 'Project', [['DOCK', 'Dock extension']]),
    ],
    paymentTerms: terms,
    orders: [
      order('106001', '10000', [['Corrugated box 12 x 12 x 8', '500', '1.18', '590', '500'], ['Packing tape', '24', '3.45', '82.8', '0']]),
      order('106002', '20000', [['Copy paper, case', '10', '41.9', '419', '10']]),
    ],
  };
}
