import { exactNumber } from '../json.js';
import { Decimal } from '../money.js';
import { netAmount, type MockAttachment, type MockCompany, type MockInvoice, type MockLine } from './company.js';
import { etag, option, type Row } from './odata.js';

const NO_ID = '00000000-0000-0000-0000-000000000000';
const decimal = (value: Decimal | string) => exactNumber(new Decimal(value).toFixed());

export const companyRow = ({ data }: MockCompany): Row => ({
  id: data.id,
  systemVersion: '28.0.0.0',
  timestamp: 1234,
  name: data.name,
  displayName: data.displayName,
  businessProfileId: '',
});

export function vendorRows({ data }: MockCompany, expanded: boolean): Row[] {
  return data.vendors.map(({ name, modifiedAt, ...vendor }) => {
    const terms = data.paymentTerms.find(({ id }) => id === vendor.paymentTermsId);
    return {
      '@odata.etag': etag(vendor.id, modifiedAt),
      ...vendor,
      displayName: name,
      addressLine2: '',
      website: '',
      currencyCode: vendor.currencyCode || data.currencyCode,
      blocked: option(vendor.blocked),
      balance: exactNumber('0'),
      lastModifiedDateTime: modifiedAt,
      ...(expanded
        ? { paymentTerm: terms ? { id: terms.id, code: terms.code, displayName: terms.name, dueDateCalculation: terms.dueDateCalculation } : null }
        : {}),
    };
  });
}

export const accountRows = ({ data }: MockCompany): Row[] =>
  data.accounts.map((account) => ({
    '@odata.etag': etag(account.id, account.modifiedAt),
    id: account.id,
    number: account.number,
    displayName: account.name,
    category: option(account.category || ' '),
    subCategory: account.subCategory,
    blocked: account.blocked,
    accountType: option(account.accountType),
    directPosting: account.directPosting,
    netChange: exactNumber('0'),
    lastModifiedDateTime: account.modifiedAt,
  }));

export const dimensionRows = ({ data }: MockCompany): Row[] =>
  data.dimensions.map(({ id, code, name, modifiedAt }) => ({
    '@odata.etag': etag(id, modifiedAt),
    id,
    code,
    displayName: name,
    consolidationCode: '',
    lastModifiedDateTime: modifiedAt,
  }));

export const dimensionValueRows = ({ data }: MockCompany): Row[] =>
  data.dimensions.flatMap((dimension) =>
    dimension.values.map(({ id, code, name, modifiedAt }) => ({
      '@odata.etag': etag(id, modifiedAt),
      id,
      code,
      dimensionId: dimension.id,
      displayName: name,
      consolidationCode: '',
      lastModifiedDateTime: modifiedAt,
    })),
  );

export const taxGroupRows = ({ data }: MockCompany): Row[] =>
  data.taxGroups.map(({ id, code, name }) => ({ id, code, displayName: name, taxType: option('Sales Tax'), lastModifiedDateTime: '2026-01-01T00:00:00Z' }));

export const paymentTermRows = ({ data }: MockCompany): Row[] =>
  data.paymentTerms.map(({ id, code, name, dueDateCalculation }) => ({ id, code, displayName: name, dueDateCalculation, lastModifiedDateTime: '2026-01-01T00:00:00Z' }));

export function orderRows({ data }: MockCompany, expanded: boolean): Row[] {
  return data.orders.map((order) => {
    const vendor = data.vendors.find(({ id }) => id === order.vendorId);
    const add = (field: 'amount' | 'tax') => order.lines.reduce((total, line) => total.plus(line[field]), new Decimal(0));
    return {
      '@odata.etag': etag(order.id, order.modifiedAt),
      id: order.id,
      number: order.number,
      orderDate: order.orderDate,
      vendorId: order.vendorId,
      vendorNumber: vendor?.number ?? '',
      vendorName: vendor?.name ?? '',
      currencyCode: order.currencyCode || data.currencyCode,
      totalAmountExcludingTax: decimal(add('amount')),
      totalTaxAmount: decimal(add('tax')),
      totalAmountIncludingTax: decimal(add('amount').plus(add('tax'))),
      fullyReceived: order.fullyReceived,
      status: option(order.status),
      lastModifiedDateTime: order.modifiedAt,
      ...(expanded
        ? {
            purchaseOrderLines: order.lines.map((line) => ({
              id: line.id,
              documentId: order.id,
              sequence: line.sequence,
              itemId: line.itemId,
              accountId: line.accountId,
              lineType: option(line.lineType),
              lineObjectNumber: line.number,
              description: line.description,
              unitOfMeasureCode: line.unit,
              quantity: decimal(line.quantity),
              directUnitCost: decimal(line.unitCost),
              netAmount: decimal(line.amount),
              netTaxAmount: decimal(line.tax),
              receivedQuantity: decimal(line.received),
              invoicedQuantity: decimal(line.invoiced),
            })),
          }
        : {}),
    };
  });
}

export const lineRow = (company: MockCompany, invoice: MockInvoice, line: MockLine): Row => {
  const net = netAmount(line);
  return {
    '@odata.etag': etag(line.id, invoice.version),
    id: line.id,
    documentId: invoice.id,
    sequence: line.sequence,
    itemId: NO_ID,
    accountId: line.accountId,
    lineType: line.lineType,
    lineObjectNumber: company.data.accounts.find(({ id }) => id === line.accountId)?.number ?? '',
    description: line.description,
    description2: '',
    unitCost: decimal(line.unitCost),
    quantity: decimal(line.quantity),
    discountAmount: exactNumber('0'),
    amountExcludingTax: decimal(net),
    taxCode: line.taxCode,
    netAmount: decimal(net),
  };
};

export function invoiceRow(company: MockCompany, invoice: MockInvoice, expanded: boolean): Row {
  const vendor = company.data.vendors.find(({ id }) => id === invoice.vendorId);
  const { net, tax, total } = company.totals(invoice);
  return {
    '@odata.etag': etag(invoice.id, invoice.version),
    id: invoice.id,
    number: invoice.number,
    postingDate: invoice.postingDate || '0001-01-01',
    invoiceDate: invoice.invoiceDate || '0001-01-01',
    dueDate: invoice.dueDate || '0001-01-01',
    vendorInvoiceNumber: invoice.vendorInvoiceNumber,
    vendorId: invoice.vendorId,
    vendorNumber: vendor?.number ?? '',
    vendorName: vendor?.name ?? '',
    currencyId: NO_ID,
    currencyCode: invoice.currencyCode,
    orderId: NO_ID,
    orderNumber: '',
    pricesIncludeTax: false,
    discountAmount: exactNumber('0'),
    totalAmountExcludingTax: decimal(net),
    totalTaxAmount: decimal(tax),
    totalAmountIncludingTax: decimal(total),
    status: option(invoice.status),
    lastModifiedDateTime: invoice.modifiedAt,
    ...(expanded ? { purchaseInvoiceLines: invoice.lines.map((line) => lineRow(company, invoice, line)) } : {}),
  };
}

export const dimensionLineRow = (company: MockCompany, lineId: string, { dimensionId, valueId }: { dimensionId: string; valueId: string }): Row => {
  const dimension = company.data.dimensions.find(({ id }) => id === dimensionId);
  const value = dimension?.values.find(({ id }) => id === valueId);
  return {
    '@odata.etag': etag(dimensionId, valueId),
    id: dimensionId,
    code: dimension?.code ?? '',
    parentId: lineId,
    parentType: option('Purchase Invoice Line'),
    displayName: dimension?.name ?? '',
    valueId,
    valueCode: value?.code ?? '',
    valueDisplayName: value?.name ?? '',
  };
};

/** The published source leaves the size out when it lists a single attachment, and so does the mock. */
export const attachmentRow = (invoiceId: string, { id, fileName, content }: MockAttachment, isOnlyOne: boolean): Row => ({
  '@odata.etag': etag(id, content.byteLength),
  id,
  fileName,
  byteSize: isOnlyOne ? 0 : content.byteLength,
  parentType: option('Purchase Invoice'),
  parentId: invoiceId,
  lineNumber: 0,
  documentFlowSales: false,
  documentFlowPurchase: false,
  lastModifiedDateTime: '2026-01-01T00:00:00Z',
});
