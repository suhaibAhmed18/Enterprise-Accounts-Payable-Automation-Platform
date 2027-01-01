// What is sent about suppliers, orders and invoices.
import { z } from 'zod';
import { amount, currency, day, email, flag, id, optional, page, percent, price, quantity, text, usState } from './fields.js';

const empty = <T extends z.ZodType>(t: T) => t.nullish().transform((v) => v ?? null);
const zip = z.string().trim().regex(/^\d{5}(-\d{4})?$/, 'Enter a ZIP code like 49512.');
/** The checksum that every American routing number has. */
export const isRouting = (t: string): boolean => /^\d{9}$/.test(t) && [3, 7, 1, 3, 7, 1, 3, 7, 1].reduce((s, w, i) => s + w * Number(t[i]), 0) % 10 === 0;
const routing = z.string().trim().transform((t) => t.replace(/[\s-]/g, '')).refine(isRouting, 'This is not a valid routing number. Check the nine digits.');
const account = z.string().trim().transform((t) => t.replace(/[\s-]/g, '')).pipe(z.string().regex(/^[A-Z0-9]{4,17}$/i, 'Enter the account number, 4 to 17 digits.'));
export const taxId = z.string().trim().transform((t) => t.replace(/\D/g, '')).pipe(z.string().regex(/^\d{9}$/, 'A tax ID has nine digits, like 12-3456789.')).transform((t) => `${t.slice(0, 2)}-${t.slice(2)}`);

export const SupplierBody = z.object({
  name: text('the name'),
  email: empty(email),
  phone: optional(40),
  street: optional(),
  city: optional(100),
  state: empty(usState),
  zip: empty(zip),
  /** Left out when it does not change, because it is never sent back in full. */
  taxId: taxId.nullish(),
  termsDays: empty(z.number().int().min(0).max(365)),
  ordersNotNeeded: z.boolean().default(false),
  blockedReason: optional(300),
  companies: z.array(z.object({ companyId: id, accountId: empty(id), costCenterId: empty(id) })).max(200).default([]),
  version: z.number().int().optional(),
});
export const SupplierQuery = page.extend({ search: z.string().trim().max(100).optional(), blocked: flag.optional(), bankChange: flag.optional() });
export const BankBody = z.object({ bankName: optional(100), routing, account });
export const CallBody = z.object({ number: text('the number you called', 40), person: text('who you spoke to', 120), note: optional(1000) });
export const DecideBody = z.object({ note: optional(1000) });

export const OrderBody = z.object({
  companyId: id,
  supplierId: id,
  number: text('the order number', 50),
  orderDate: empty(day),
  currency: currency.default('USD'),
  state: z.enum(['open', 'closed', 'canceled']).default('open'),
  buyerId: empty(id),
  lines: z.array(z.object({ lineNo: z.number().int().min(1).max(100_000), itemNumber: optional(60), description: text('a description', 500), quantity, unitPrice: price, accountId: empty(id) })).min(1, 'Add at least one line.').max(2000)
    .refine((l) => new Set(l.map((x) => x.lineNo)).size === l.length, 'Two lines have the same number.'),
});
export const OrderQuery = page.extend({ search: z.string().trim().max(100).optional(), companyId: id.optional(), supplierId: id.optional(), state: z.enum(['open', 'closed', 'canceled']).optional() });

// ------------------------------------------------ invoices
export const INVOICE_STATES = {
  reading: 'Being read',
  checks: 'Being checked',
  approval: 'Waiting for approval',
  posting: 'On its way to the ERP',
  posted: 'Posted',
  rejected: 'Rejected',
} as const;
export type InvoiceState = keyof typeof INVOICE_STATES;

export const InvoiceLineBody = z.object({
  id: id.optional(),
  itemNumber: optional(60),
  description: text('a description', 500),
  quantity,
  unitPrice: price,
  amount,
  orderLineId: empty(id),
  accountId: empty(id),
  costCenterId: empty(id),
});
export const InvoiceBody = z.object({
  companyId: id,
  supplierId: empty(id),
  supplierName: optional(200),
  branchId: empty(id),
  departmentId: empty(id),
  number: optional(60),
  date: empty(day),
  dueDate: empty(day),
  orderNumber: optional(50),
  currency: currency.default('USD'),
  subtotal: empty(amount),
  freight: empty(amount),
  tax: empty(amount),
  taxRate: empty(percent),
  total: empty(amount),
  /** Only when it changes. Null takes the bank details off. */
  bank: z.object({ routing, account }).nullish(),
  lines: z.array(InvoiceLineBody).max(1000),
  /** The person compared the marked fields with the page. */
  confirmed: z.boolean().default(false),
  /** The version that was on the screen, so that nobody overwrites somebody else. */
  version: z.number().int(),
});
export const InvoiceQuery = page.extend({
  search: z.string().trim().max(100).optional(),
  state: z.enum(['reading', 'checks', 'approval', 'posting', 'posted', 'rejected', 'open']).optional(),
  companyId: id.optional(),
  supplierId: id.optional(),
  from: day.optional(),
  to: day.optional(),
  sort: z.enum(['received', 'due', 'total']).default('received'),
});
export const ProblemQuery = page.extend({ group: z.enum(['missing', 'amount', 'fraud', 'waiting']).optional(), companyId: id.optional(), mine: flag.optional(), olderThanDays: z.coerce.number().int().min(0).max(365).optional() });
export const ReasonBody = z.object({ reason: text('a reason. Auditors will ask for it', 1000) });
export const PassBody = z.object({ userId: id, note: optional(500) });
export const CommentBody = z.object({ text: text('a comment', 2000) });
export const AskBody = z.object({ to: email, subject: text('a subject'), text: text('a text', 5000) });
export const ApproveBody = z.object({ comment: optional(1000), version: z.number().int() });
export const RejectBody = z.object({ reason: text('a reason', 1000), version: z.number().int() });
