// What other systems send. Companies are named by their code and everything else by its number in the ERP, never by our ids.
import { amount, currency, day, email, InvoiceLineBody, INVOICE_STATES, optional, percent, price, quantity, text, usState } from '@apex/shared';
import { z } from 'zod';

const company = text('the code of the company', 20);
const some = <T extends z.ZodType>(t: T) => t.nullish().transform((v) => v ?? null);

export const Suppliers = z.object({
  company,
  suppliers: z.array(z.object({
    number: text('the number of the supplier', 50), name: text('the name'), email: some(email), phone: optional(40), street: optional(), city: optional(100), state: some(usState), zip: some(z.string().trim().regex(/^\d{5}(-\d{4})?$/, 'Enter a ZIP code like 49512.')),
    taxId: some(z.string().trim().regex(/^\d{2}-?\d{7}$/, 'A tax ID has nine digits, like 12-3456789.')), blocked: z.boolean().default(false),
  })).min(1).max(500),
});
export const Accounts = z.object({ company, accounts: z.array(z.object({ number: text('the number of the account', 50), name: text('the name'), active: z.boolean().default(true) })).min(1).max(1000) });
export const CostCenters = z.object({ company, costCenters: z.array(z.object({ code: text('the code', 50), name: text('the name'), active: z.boolean().default(true) })).min(1).max(1000) });
export const Orders = z.object({
  company,
  orders: z.array(z.object({
    number: text('the order number', 50), supplier: text('the number of the supplier', 50), date: some(day), currency: currency.default('USD'), state: z.enum(['open', 'closed', 'canceled']).default('open'),
    lines: z.array(z.object({ line: z.number().int().min(1).max(100_000), item: optional(60), description: text('a description', 500), quantity, unitPrice: price, account: optional(50), invoiced: quantity.default('0') })).min(1).max(2000).refine((l) => new Set(l.map((x) => x.line)).size === l.length, 'Two lines have the same number.'),
  })).min(1).max(200),
});
const Line = InvoiceLineBody.pick({ description: true, quantity: true, unitPrice: true, amount: true }).extend({ item: optional(60), account: optional(50), costCenter: optional(50) });
export const NewInvoice = z.object({
  company,
  /** The number in the ERP, or the name as it stands on the invoice. */
  supplier: z.object({ number: optional(50), name: optional(200) }).refine((s) => s.number || s.name, 'Send the number or the name of the supplier.'),
  number: text('the invoice number', 60), date: day, dueDate: some(day), order: optional(50), currency: currency.default('USD'),
  subtotal: some(amount), freight: some(amount), tax: some(amount), taxRate: some(percent), total: amount,
  lines: z.array(Line).min(1, 'Send at least one line.').max(1000),
});
export const Since = z.object({
  company: company.optional(),
  state: z.enum(Object.keys(INVOICE_STATES) as [keyof typeof INVOICE_STATES, ...(keyof typeof INVOICE_STATES)[]]).optional(),
  /** The `next` of the answer before. */
  after: z.uuid().optional(),
  size: z.coerce.number().int().min(1).max(200).default(50),
});
export const Posted = z.object({ erpNumber: text('the number in the ERP', 60) });
export const Refused = z.object({ message: text('what went wrong', 1000) });
