export interface BcSettings {
  /** Directory (tenant) ID of the customer in Microsoft Entra. */
  tenantId: string;
  /** Name of the Business Central environment, such as "Production". */
  environment: string;
  clientId: string;
  clientSecret: string;
  /** Only for a server of your own or a test: the server, or the full address that ends in /api/v2.0. */
  apiUrl?: string;
  loginUrl?: string;
  fetch?: typeof fetch;
  /** Limit for each request. Default 60 seconds. */
  timeoutMs?: number;
}

export interface BcCompany {
  id: string;
  name: string;
  displayName: string;
}

export interface BcPaymentTerms {
  id: string;
  code: string;
  name: string;
  /** Date formula of Business Central, such as "30D". */
  dueDateCalculation: string;
}

export interface BcVendor {
  id: string;
  number: string;
  name: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  phone: string;
  email: string;
  taxId: string;
  currencyCode: string;
  paymentTerms: BcPaymentTerms | null;
  /** "all" stops invoices and payments, "payment" stops payments only. */
  blocked: 'no' | 'payment' | 'all';
  /** Business Central adds sales tax by itself to what this vendor sends. */
  taxLiable: boolean;
  changedAt: string;
}

export interface BcAccount {
  id: string;
  number: string;
  name: string;
  category: string;
  subCategory: string;
  type: string;
  blocked: boolean;
  /** An invoice line can go to this account. */
  postable: boolean;
  changedAt: string;
}

export interface BcDimension {
  id: string;
  code: string;
  name: string;
}

export interface BcDimensionValue {
  id: string;
  dimensionId: string;
  code: string;
  name: string;
  changedAt: string;
}

export interface BcOrderLine {
  id: string;
  sequence: number;
  type: string;
  itemId: string | null;
  accountId: string | null;
  number: string;
  description: string;
  unit: string;
  quantity: string;
  unitPrice: string;
  /** Without tax. */
  amount: string;
  tax: string;
  received: string;
  invoiced: string;
}

export interface BcOrder {
  id: string;
  number: string;
  orderDate: string | null;
  vendorId: string;
  vendorNumber: string;
  vendorName: string;
  currencyCode: string;
  /** Without tax. */
  amount: string;
  tax: string;
  total: string;
  status: string;
  fullyReceived: boolean;
  changedAt: string;
  lines: BcOrderLine[];
}

export interface OutgoingLine {
  accountId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  /** Without tax. This is what gets posted, also when quantity times price rounds to something else. */
  amount: string;
  /** The supplier charged sales tax on this line. */
  taxed: boolean;
  costCenter?: { dimensionId: string; valueId: string };
}

/** How the supplier's sales tax reaches the books. See "Sales tax" in the README. */
export interface SalesTax {
  /** Account that takes the tax as a line of its own. Without it, Business Central calculates the tax and it must match. */
  accountId?: string;
  /** Tax group that never adds tax, such as "NONTAXABLE". */
  exemptGroup?: string;
  /** Tax group for taxed lines. Only used when Business Central calculates the tax. */
  taxableGroup?: string;
}

export interface OutgoingInvoice {
  vendorId: string;
  vendorInvoiceNumber: string;
  invoiceDate: string;
  postingDate: string;
  dueDate?: string;
  /** Always send it: without it, Business Central takes the currency of the vendor. */
  currencyCode?: string;
  total: string;
  tax: string;
  salesTax?: SalesTax;
  lines: OutgoingLine[];
  document?: { name: string; type: string; content: Uint8Array };
}

export interface Posted {
  id: string;
  number: string;
  /** It was in Business Central before this call. */
  alreadyThere: boolean;
}

export interface FoundInvoice {
  id: string;
  number: string;
  state: 'draft' | 'posted' | 'canceled';
  /** Made by Apex AP. */
  ours: boolean;
  total: string;
  currencyCode: string;
  postingDate: string | null;
}
