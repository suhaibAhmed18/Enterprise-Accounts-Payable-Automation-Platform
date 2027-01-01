import { z } from 'zod';
import { asAmount, Decimal, isDecimal } from './money.js';
import type { BcAccount, BcCompany, BcDimension, BcDimensionValue, BcOrder, BcPaymentTerms, BcVendor } from './types.js';

/*
 * What Business Central sends, checked field by field. Numbers arrive as text, see json.ts.
 */

const NO_ID = '00000000-0000-0000-0000-000000000000';

const decimal = z
  .string()
  .refine((text) => isDecimal(text) || /^-?\d+(\.\d+)?e[+-]?\d+$/i.test(text), 'not a number')
  .transform((text) => new Decimal(text));
const amount = decimal.transform(asAmount);
const quantity = decimal.transform((value) => value.toFixed());
const whole = z.string().regex(/^-?\d+$/).transform(Number);

const id = z.guid().transform((value) => value.toLowerCase());
const optionalId = id.nullish().transform((value) => (!value || value === NO_ID ? null : value));
const text = z.string().nullish().transform((value) => value ?? '');
/** 0001-01-01 is how Business Central writes an empty date. */
const date = z.iso.date().nullish().transform((value) => (!value || value === '0001-01-01' ? null : value));
const moment = z.iso.datetime({ offset: true });

/** Options arrive as XML names: "Cost_x0020_of_x0020_Goods_x0020_Sold", and "_x0020_" for an empty one. */
const option = z
  .string()
  .transform((value) => value.replace(/_x([0-9A-F]{4})_/gi, (_all, hex: string) => String.fromCharCode(parseInt(hex, 16))).trim());

export const page = <T>(item: z.ZodType<T>) =>
  z.object({ value: z.array(item), '@odata.nextLink': z.string().optional() });

export const company: z.ZodType<BcCompany> = z
  .object({ id, name: z.string(), displayName: text })
  .transform((row) => ({ ...row, displayName: row.displayName || row.name }));

const paymentTerms: z.ZodType<BcPaymentTerms> = z
  .object({ id, code: z.string(), displayName: text, dueDateCalculation: text })
  .transform(({ displayName, ...row }) => ({ ...row, name: displayName }));

const blocks: Record<string, BcVendor['blocked']> = { '': 'no', Payment: 'payment' };

export const vendor: z.ZodType<BcVendor> = z
  .object({
    id,
    number: z.string(),
    displayName: text,
    addressLine1: text,
    addressLine2: text,
    city: text,
    state: text,
    country: text,
    postalCode: text,
    phoneNumber: text,
    email: text,
    taxRegistrationNumber: text,
    currencyCode: text,
    paymentTerm: paymentTerms.nullish(),
    blocked: option,
    taxLiable: z.boolean().default(false),
    lastModifiedDateTime: moment,
  })
  .transform((row) => ({
    id: row.id,
    number: row.number,
    name: row.displayName,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    state: row.state,
    country: row.country,
    postalCode: row.postalCode,
    phone: row.phoneNumber,
    email: row.email,
    taxId: row.taxRegistrationNumber,
    currencyCode: row.currencyCode,
    paymentTerms: row.paymentTerm ?? null,
    // A kind of block that we do not know counts as a full block.
    blocked: blocks[row.blocked] ?? 'all',
    taxLiable: row.taxLiable,
    changedAt: row.lastModifiedDateTime,
  }));

export const account: z.ZodType<BcAccount> = z
  .object({
    id,
    number: z.string(),
    displayName: text,
    category: option,
    subCategory: text,
    blocked: z.boolean(),
    accountType: option,
    directPosting: z.boolean(),
    lastModifiedDateTime: moment,
  })
  .transform((row) => ({
    id: row.id,
    number: row.number,
    name: row.displayName,
    category: row.category,
    subCategory: row.subCategory,
    type: row.accountType,
    blocked: row.blocked,
    postable: row.accountType === 'Posting' && !row.blocked && row.directPosting,
    changedAt: row.lastModifiedDateTime,
  }));

export const dimension: z.ZodType<BcDimension> = z
  .object({ id, code: z.string(), displayName: text })
  .transform(({ displayName, ...row }) => ({ ...row, name: displayName }));

export const dimensionValue: z.ZodType<BcDimensionValue> = z
  .object({ id, dimensionId: id, code: z.string(), displayName: text, lastModifiedDateTime: moment })
  .transform(({ displayName, lastModifiedDateTime, ...row }) => ({ ...row, name: displayName, changedAt: lastModifiedDateTime }));

const orderLine = z
  .object({
    id,
    sequence: whole,
    lineType: option,
    itemId: optionalId,
    accountId: optionalId,
    lineObjectNumber: text,
    description: text,
    unitOfMeasureCode: text,
    quantity,
    directUnitCost: amount,
    netAmount: amount,
    netTaxAmount: amount,
    receivedQuantity: quantity,
    invoicedQuantity: quantity,
  })
  .transform((row) => ({
    id: row.id,
    sequence: row.sequence,
    type: row.lineType,
    itemId: row.itemId,
    accountId: row.accountId,
    number: row.lineObjectNumber,
    description: row.description,
    unit: row.unitOfMeasureCode,
    quantity: row.quantity,
    unitPrice: row.directUnitCost,
    amount: row.netAmount,
    tax: row.netTaxAmount,
    received: row.receivedQuantity,
    invoiced: row.invoicedQuantity,
  }));

export const order: z.ZodType<BcOrder> = z
  .object({
    id,
    number: z.string(),
    orderDate: date,
    vendorId: id,
    vendorNumber: text,
    vendorName: text,
    currencyCode: text,
    totalAmountExcludingTax: amount,
    totalTaxAmount: amount,
    totalAmountIncludingTax: amount,
    fullyReceived: z.boolean().default(false),
    status: option,
    lastModifiedDateTime: moment,
    purchaseOrderLines: z.array(orderLine).default([]),
  })
  .transform((row) => ({
    id: row.id,
    number: row.number,
    orderDate: row.orderDate,
    vendorId: row.vendorId,
    vendorNumber: row.vendorNumber,
    vendorName: row.vendorName,
    currencyCode: row.currencyCode,
    amount: row.totalAmountExcludingTax,
    tax: row.totalTaxAmount,
    total: row.totalAmountIncludingTax,
    status: row.status,
    fullyReceived: row.fullyReceived,
    changedAt: row.lastModifiedDateTime,
    lines: row.purchaseOrderLines,
  }));

export const invoiceLine = z.object({
  id,
  sequence: whole,
  lineType: option,
  accountId: optionalId,
  description: text,
  quantity: decimal,
  unitCost: decimal,
});
export type InvoiceLine = z.infer<typeof invoiceLine>;

export const invoice = z
  .object({
    '@odata.etag': z.string().min(1),
    id,
    number: z.string(),
    postingDate: date,
    invoiceDate: date,
    dueDate: date,
    vendorInvoiceNumber: text,
    vendorId: id,
    currencyCode: text,
    totalTaxAmount: decimal,
    totalAmountIncludingTax: decimal,
    status: option,
    purchaseInvoiceLines: z.array(invoiceLine),
  })
  .transform(({ '@odata.etag': etag, totalTaxAmount, totalAmountIncludingTax, purchaseInvoiceLines, ...row }) => ({
    ...row,
    etag,
    tax: totalTaxAmount,
    total: totalAmountIncludingTax,
    lines: purchaseInvoiceLines.toSorted((a, b) => a.sequence - b.sequence),
    isDraft: ['', 'Draft', 'In Review'].includes(row.status),
  }));
export type Invoice = z.infer<typeof invoice>;

export const dimensionLine = z.object({ '@odata.etag': z.string().min(1), id, valueId: id });

export const attachment = z.object({ id, fileName: text, byteSize: whole.nullish() });

export const withId = z.object({ id });
