import { z } from 'zod';
import { currency, day, email, id, limit, optional, percent, text, usState } from './fields.js';
import { type Grant, type Permission, ROLE_KEYS } from './people.js';

export const MIN_PASSWORD = 12;
export const password = z
  .string()
  .min(MIN_PASSWORD, `Use at least ${MIN_PASSWORD} characters. A short sentence works well.`)
  .max(200, 'Use at most 200 characters.');
const code = z.string().trim().transform((t) => t.replace(/[\s-]/g, '')).pipe(z.string().min(6, 'Enter the code.').max(20));

// ------------------------------------------------ signing in
export const SignIn = z.object({ email, password: z.string().min(1, 'Enter your password.').max(200) });
export const SecondStep = z.object({ code });
export const ForgotPassword = z.object({ email });
export const NewPassword = z.object({ token: z.string().min(20).max(200), password });
export const ChangePassword = z.object({ current: z.string().min(1, 'Enter your password.').max(200), password });
export const ConfirmIdentity = z.object({ password: z.string().max(200).optional(), code: code.optional() });
export const TurnOnCodes = z.object({ code });

export interface Me {
  id: string;
  name: string;
  email: string;
  grants: Grant[];
  /** What they may do in at least one company, for showing menus. */
  can: Permission[];
  codesOn: boolean;
  codesRequired: boolean;
  signedInWith: 'password' | 'oidc' | 'saml';
  /** The name of the company account they came through. */
  provider: string | null;
  /** Where the organization works. Times are shown there, wherever the reader sits. */
  timeZone: string;
  companies: { id: string; name: string }[];
}
/** What the sign-in page has to show next. */
export type SignInStep = { next: 'done' } | { next: 'code' } | { next: 'set-up-codes' };

/** The version that was on the screen. */
const version = z.number().int().optional();

// ------------------------------------------------ companies
export const CompanyBody = z.object({
  name: text('the name'),
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{1,12}$/, 'Use up to 12 letters, digits or dashes.'),
  legalName: optional(),
  street: optional(),
  city: optional(100),
  state: usState.nullish().transform((v) => v ?? null),
  zip: z.string().trim().regex(/^\d{5}(-\d{4})?$/, 'Enter a ZIP code like 49512.').nullish().transform((v) => v ?? null),
  currency: currency.default('USD'),
  /** The sales tax rate where goods arrive. */
  taxRate: percent.nullish().transform((v) => v ?? null),
  /** How much a price may be above the order before somebody has to look. */
  priceTolerance: percent.default('2'),
  /** Invoices above this amount need an order number. Empty means never. */
  orderNeededAbove: limit.nullish().transform((v) => v ?? null),
  active: z.boolean().default(true),
  version,
});
export type CompanyInput = z.input<typeof CompanyBody>;
export const BranchBody = z.object({ companyId: id, name: text('the name'), city: optional(100), state: usState.nullish().transform((v) => v ?? null), taxRate: percent.nullish().transform((v) => v ?? null), active: z.boolean().default(true), version });
export const DepartmentBody = z.object({ companyId: id, branchId: id.nullish().transform((v) => v ?? null), name: text('the name'), code: optional(20), managerId: id.nullish().transform((v) => v ?? null), active: z.boolean().default(true), version });

// ------------------------------------------------ people
const GrantBody = z.object({ role: z.enum(ROLE_KEYS), companyId: id.nullable() });
const grants = z
  .array(GrantBody)
  .min(1, 'Choose at least one role.')
  .max(100)
  .refine((all) => new Set(all.map((g) => `${g.role} ${g.companyId}`)).size === all.length, 'The same role is listed twice.');
export const PersonBody = z.object({
  name: text('the name', 120),
  email,
  title: optional(120),
  grants,
  /** The largest invoice they may approve. Empty means no limit of their own. */
  approvalLimit: limit.nullish().transform((v) => v ?? null),
  managerId: id.nullish().transform((v) => v ?? null),
  /** Needed when two roles do not go together. Auditors see it. */
  conflictReason: optional(500),
});
export const AbsenceBody = z
  .object({ from: day, to: day, standInId: id.nullable() })
  .refine((v) => v.from <= v.to, { path: ['to'], message: 'The last day is before the first one.' });
