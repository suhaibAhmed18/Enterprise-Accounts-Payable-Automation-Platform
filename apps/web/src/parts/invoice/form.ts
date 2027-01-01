import type { Invoice } from './types';

/** The invoice as the server wants it back. Callers change single fields. */
export const formOf = (v: Invoice) => ({
  companyId: v.companyId,
  supplierId: v.supplierId,
  supplierName: v.supplierName,
  branchId: v.branchId,
  departmentId: v.departmentId,
  number: v.number,
  date: v.invoiceDate,
  dueDate: v.dueDate,
  orderNumber: v.orderNumber,
  currency: v.currency,
  subtotal: v.subtotal,
  freight: v.freight,
  tax: v.tax,
  taxRate: v.taxRate === null ? null : String(Number(v.taxRate)),
  total: v.total,
  version: v.version,
  lines: v.lines.map(({ id, itemNumber, description, quantity, unitPrice, amount, orderLineId, accountId, costCenterId }) => ({ id, itemNumber, description, quantity, unitPrice, amount, orderLineId, accountId, costCenterId })),
});
