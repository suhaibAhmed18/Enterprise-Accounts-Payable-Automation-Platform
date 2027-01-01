import type { Connection } from './connection.js';
import { asNumber } from './plan.js';
import { invoice, type Invoice } from './schemas.js';

const WITH_LINES = '$expand=purchaseInvoiceLines';
/**
 * Business Central can answer a GET from a copy of its database that lags behind. A draft that we made a moment ago
 * would be missing there, and we would make a second one.
 */
const FROM_THE_ORIGINAL = { headers: { 'Data-Access-Intent': 'ReadWrite' } };

export const invoicePath = (companyId: string, id: string): string => `companies(${companyId})/purchaseInvoices(${id})`;

/** All invoices of this vendor with this number: drafts and posted ones. */
export async function findInvoices(connection: Connection, companyId: string, vendorId: string, vendorInvoiceNumber: string): Promise<Invoice[]> {
  const number = asNumber(vendorInvoiceNumber);
  const filter = encodeURIComponent(`vendorId eq ${vendorId} and vendorInvoiceNumber eq '${number.replaceAll("'", "''")}'`);
  const path = `companies(${companyId})/purchaseInvoices?$filter=${filter}&${WITH_LINES}`;
  const found: Invoice[] = [];
  for await (const row of connection.pages(path, invoice, FROM_THE_ORIGINAL)) {
    // A number can contain characters that mean something in a filter, such as *. So compare once more.
    if (row.vendorId === vendorId && asNumber(row.vendorInvoiceNumber) === number) found.push(row);
  }
  return found;
}

export const readInvoice = (connection: Connection, companyId: string, id: string): Promise<Invoice> =>
  connection.read(`${invoicePath(companyId, id)}?${WITH_LINES}`, invoice, FROM_THE_ORIGINAL);
