import { randomUUID } from 'node:crypto';
import { Decimal, sum } from '../money.js';
import { badRequest, dialog, notFound, Refusal, testField } from './refuse.js';

export interface MockVendor {
  id: string;
  number: string;
  name: string;
  addressLine1: string;
  city: string;
  state: string;
  country: string;
  postalCode: string;
  phoneNumber: string;
  email: string;
  taxRegistrationNumber: string;
  currencyCode: string;
  paymentTermsId: string;
  blocked: ' ' | 'Payment' | 'All';
  taxLiable: boolean;
  modifiedAt: string;
}

export interface MockAccount {
  id: string;
  number: string;
  name: string;
  category: string;
  subCategory: string;
  accountType: 'Posting' | 'Heading' | 'Total' | 'Begin Total' | 'End Total';
  blocked: boolean;
  directPosting: boolean;
  /** Tax group that lines with this account start with. */
  taxGroup: string;
  /** A line with this account can only be posted with a value for this dimension. */
  requiredDimension?: string;
  /** Value that new lines with this account start with. */
  defaultValueId?: string;
  modifiedAt: string;
}

export interface MockDimension {
  id: string;
  code: string;
  name: string;
  values: { id: string; code: string; name: string; modifiedAt: string }[];
  modifiedAt: string;
}

export interface MockTerms {
  id: string;
  code: string;
  name: string;
  dueDateCalculation: string;
  days: number;
}

export interface MockOrderLine {
  id: string;
  sequence: number;
  lineType: string;
  itemId: string;
  accountId: string;
  number: string;
  description: string;
  unit: string;
  quantity: string;
  unitCost: string;
  amount: string;
  tax: string;
  received: string;
  invoiced: string;
}

export interface MockOrder {
  id: string;
  number: string;
  orderDate: string;
  vendorId: string;
  currencyCode: string;
  fullyReceived: boolean;
  status: string;
  modifiedAt: string;
  lines: MockOrderLine[];
}

export interface MockLine {
  id: string;
  sequence: number;
  lineType: 'Comment' | 'Account';
  accountId: string;
  description: string;
  quantity: Decimal;
  unitCost: Decimal;
  taxCode: string;
  dimensions: { dimensionId: string; valueId: string }[];
}

export interface MockAttachment {
  id: string;
  fileName: string;
  content: Uint8Array;
}

export interface MockInvoice {
  id: string;
  number: string;
  status: 'Draft' | 'In Review' | 'Open' | 'Paid' | 'Canceled' | 'Corrective';
  vendorId: string;
  vendorInvoiceNumber: string;
  postingDate: string;
  invoiceDate: string;
  dueDate: string;
  currencyCode: string;
  lines: MockLine[];
  attachments: MockAttachment[];
  /** Reserved by a first attempt to post, as in Business Central. */
  postingNumber?: string;
  /** Goes up with every change and makes the etag. */
  version: number;
  modifiedAt: string;
}

export interface MockCompanyData {
  id: string;
  name: string;
  displayName: string;
  currencyCode: string;
  currencies: string[];
  /** Tax area of the company. Purchases are taxed by the place where the goods arrive. */
  taxArea: string;
  /** Percent for each tax area and tax group. */
  taxRates: Record<string, Record<string, string>>;
  taxGroups: { id: string; code: string; name: string }[];
  allowPostingFrom: string;
  allowPostingTo: string;
  /** Posted invoices before this date can be deleted. Empty means never, as in a new company. */
  allowDeletionBefore: string;
  vendors: MockVendor[];
  accounts: MockAccount[];
  dimensions: MockDimension[];
  paymentTerms: MockTerms[];
  orders: MockOrder[];
}

export interface LedgerEntry {
  documentNumber: string;
  vendorId: string;
  externalNumber: string;
  amount: string;
}

export interface Totals {
  net: Decimal;
  tax: Decimal;
  total: Decimal;
}

const CODE_LENGTH = 35;
const DESCRIPTION_LENGTH = 100;
const NO_ID = '00000000-0000-0000-0000-000000000000';

/** One company with its books. Tests can read and change everything here directly. */
export class MockCompany {
  readonly data: MockCompanyData;
  readonly invoices: MockInvoice[] = [];
  /** What was really booked. */
  readonly ledger: LedgerEntry[] = [];
  #draftNumber = 107_200;
  #postedNumber = 108_200;

  constructor(data: MockCompanyData) {
    this.data = data;
  }

  get drafts(): MockInvoice[] {
    return this.invoices.filter((invoice) => isDraft(invoice));
  }

  /** Posted invoices, without the empty ones that deleted drafts leave behind. */
  get posted(): MockInvoice[] {
    return this.invoices.filter((invoice) => !isDraft(invoice) && invoice.lines.some(({ lineType }) => lineType !== 'Comment'));
  }

  invoice(id: string): MockInvoice {
    const found = this.invoices.find((invoice) => invoice.id === id);
    if (!found) throw notFound('The invoice cannot be found.');
    return found;
  }

  vendor(id: string): MockVendor {
    const found = this.data.vendors.find((vendor) => vendor.id === id.toLowerCase());
    if (!found) throw dialog('The vendor cannot be found.');
    return found;
  }

  account(id: string): MockAccount {
    const found = this.data.accounts.find((account) => account.id === id.toLowerCase());
    if (!found) throw dialog('Account does not exist.');
    return found;
  }

  totals(invoice: MockInvoice): Totals {
    const vendor = this.vendor(invoice.vendorId);
    const rates = (vendor.taxLiable && this.data.taxRates[this.data.taxArea]) || {};
    const net = sum(invoice.lines.map(netAmount));
    // The tax is rounded once for each tax group, not for each line. This is where cents come from.
    const groups = new Set(invoice.lines.map(({ taxCode }) => taxCode));
    const tax = sum(
      [...groups].map((group) =>
        sum(invoice.lines.filter(({ taxCode }) => taxCode === group).map(netAmount))
          .times(rates[group] ?? 0)
          .dividedBy(100)
          .toDecimalPlaces(2),
      ),
    );
    return { net, tax, total: net.plus(tax) };
  }

  create(body: Record<string, unknown>): MockInvoice {
    const number = text(body['vendorInvoiceNumber']).trim().toUpperCase();
    if (number.length > CODE_LENGTH) throw tooLong(number, CODE_LENGTH);
    if (!body['vendorId']) throw dialog('A "vendorNumber" or a "vendorID" must be provided.');
    const vendor = this.vendor(text(body['vendorId']));
    requireUnblocked(vendor, 'create');
    const postingDate = text(body['postingDate']) || text(body['invoiceDate']);
    const invoiceDate = text(body['invoiceDate']) || postingDate;
    const terms = this.data.paymentTerms.find(({ id }) => id === vendor.paymentTermsId);
    const invoice: MockInvoice = {
      id: randomUUID(),
      number: String(++this.#draftNumber),
      status: 'Draft',
      vendorId: vendor.id,
      vendorInvoiceNumber: number,
      postingDate,
      invoiceDate,
      dueDate: text(body['dueDate']) || addDays(invoiceDate, terms?.days ?? 0),
      currencyCode: this.#currency(text(body['currencyCode']) || vendor.currencyCode),
      lines: [],
      attachments: [],
      version: 0,
      modifiedAt: '',
    };
    const lines = (body['purchaseInvoiceLines'] as Record<string, unknown>[] | undefined) ?? [];
    for (const line of lines) this.#insertLine(invoice, line);
    // Only now does it exist: an invoice and its first line are created together or not at all.
    this.invoices.push(invoice);
    touch(invoice);
    return invoice;
  }

  addLine(invoice: MockInvoice, body: Record<string, unknown>): MockLine {
    requireDraftForChange(invoice);
    const line = this.#insertLine(invoice, body);
    touch(invoice);
    return line;
  }

  #insertLine(invoice: MockInvoice, body: Record<string, unknown>): MockLine {
    const sequence = body['sequence'] === undefined ? Math.max(0, ...invoice.lines.map((line) => line.sequence)) + 10_000 : Number(body['sequence']);
    if (invoice.lines.some((line) => line.sequence === sequence)) throw dialog('You cannot insert a line with a duplicate sequence number.');
    const description = text(body['description']);
    if (description.length > DESCRIPTION_LENGTH) throw tooLong(description, DESCRIPTION_LENGTH);

    const base = { id: randomUUID(), sequence, dimensions: [] };
    let line: MockLine;
    if (body['accountId'] === undefined) {
      if (body['lineType'] !== 'Comment') throw badRequest('This mock only knows comment lines and account lines.');
      line = { ...base, lineType: 'Comment', accountId: NO_ID, description, quantity: new Decimal(0), unitCost: new Decimal(0), taxCode: '' };
    } else {
      const account = this.account(text(body['accountId']));
      requireUsable(account);
      const taxCode = body['taxCode'] === undefined ? account.taxGroup : this.#taxGroup(text(body['taxCode']));
      const preset = this.data.dimensions.find(({ values }) => values.some(({ id }) => id === account.defaultValueId));
      line = {
        ...base,
        lineType: 'Account',
        accountId: account.id,
        description: description || account.name,
        quantity: number(body['quantity']),
        unitCost: number(body['unitCost']),
        taxCode,
        dimensions: preset && account.defaultValueId ? [{ dimensionId: preset.id, valueId: account.defaultValueId }] : [],
      };
    }
    invoice.lines.push(line);
    return line;
  }

  findLine(id: string): { invoice: MockInvoice; line: MockLine } {
    for (const invoice of this.invoices) {
      const line = invoice.lines.find((one) => one.id === id);
      if (line) return { invoice, line };
    }
    throw notFound();
  }

  addDimension(lineId: string, body: Record<string, unknown>): { dimensionId: string; valueId: string } {
    const { invoice, line } = this.findLine(lineId);
    requireDraftForChange(invoice);
    const dimension = this.data.dimensions.find(({ id }) => id === text(body['id']));
    if (!dimension) throw dialog('The "id" does not match to a Dimension.');
    if (line.dimensions.some(({ dimensionId }) => dimensionId === dimension.id)) {
      throw dialog('The dimension set line already exists. Check existing dimension set lines and the default dimension set lines on the parent.');
    }
    const added = { dimensionId: dimension.id, valueId: requireValue(dimension, text(body['valueId'])) };
    line.dimensions.push(added);
    touch(invoice);
    return added;
  }

  changeDimension(lineId: string, dimensionId: string, body: Record<string, unknown>): { dimensionId: string; valueId: string } {
    const { invoice, line } = this.findLine(lineId);
    requireDraftForChange(invoice);
    const current = line.dimensions.find((one) => one.dimensionId === dimensionId);
    const dimension = this.data.dimensions.find(({ id }) => id === dimensionId);
    if (!current || !dimension) throw notFound();
    current.valueId = requireValue(dimension, text(body['valueId']));
    touch(invoice);
    return current;
  }

  attach(body: Record<string, unknown>): MockAttachment {
    if (text(body['parentType']) !== 'Purchase Invoice') throw badRequest('This mock only keeps attachments of purchase invoices.');
    const invoice = this.invoice(text(body['parentId']));
    // Content that comes with this first request is not stored, see "Attachments" in the README.
    const attachment = { id: randomUUID(), fileName: text(body['fileName']), content: new Uint8Array() };
    invoice.attachments.push(attachment);
    return attachment;
  }

  fillAttachment(id: string, content: Uint8Array): void {
    const attachment = this.invoices.flatMap(({ attachments }) => attachments).find((one) => one.id === id);
    if (!attachment) throw notFound();
    attachment.content = content;
  }

  /** The checks come in the order of Business Central, because the later ones leave a reserved number behind. */
  post(invoice: MockInvoice): void {
    if (!isDraft(invoice)) throw dialog('The action can be applied to a draft invoice only.');
    const lines = invoice.lines.filter(({ lineType }) => lineType === 'Account');
    if (lines.length === 0) throw dialog('There is nothing to post.');
    if (lines.some(({ quantity }) => quantity.isZero())) {
      throw dialog('One or more document lines with a value in the No. field do not have a quantity specified.');
    }
    const { allowPostingFrom, allowPostingTo, taxArea } = this.data;
    if (invoice.postingDate < allowPostingFrom || invoice.postingDate > allowPostingTo) {
      throw dialog('Posting Date is not within your range of allowed posting dates.');
    }
    requireUnblocked(this.vendor(invoice.vendorId), 'post');
    for (const line of lines) {
      const account = this.account(line.accountId);
      requireUsable(account);
      const required = this.data.dimensions.find(({ code }) => code === account.requiredDimension);
      if (required && !line.dimensions.some(({ dimensionId }) => dimensionId === required.id)) {
        throw dialog(`Select a Dimension Value Code for the Dimension Code ${required.code} for G/L Account ${account.number}.`);
      }
    }

    invoice.postingNumber ??= String(++this.#postedNumber);
    const ungrouped = taxArea && lines.find(({ taxCode }) => taxCode === '');
    if (ungrouped) {
      throw testField(
        `Tax Group Code must have a value in Purchase Line: Document Type=Invoice, Document No.=${invoice.number}, Line No.=${ungrouped.sequence}. It cannot be zero or empty.`,
      );
    }
    const { vendorId, vendorInvoiceNumber } = invoice;
    if (this.ledger.some((entry) => entry.vendorId === vendorId && entry.externalNumber === vendorInvoiceNumber)) {
      throw dialog(`Purchase Invoice ${vendorInvoiceNumber} already exists for this vendor.`);
    }

    // The ID stays the same, the number changes.
    invoice.number = invoice.postingNumber;
    invoice.status = 'Open';
    touch(invoice);
    this.ledger.push({
      documentNumber: invoice.number,
      vendorId,
      externalNumber: vendorInvoiceNumber,
      amount: this.totals(invoice).total.toFixed(2),
    });
  }

  delete(invoice: MockInvoice): void {
    if (!isDraft(invoice)) {
      const { allowDeletionBefore } = this.data;
      if (!allowDeletionBefore || invoice.postingDate >= allowDeletionBefore) {
        throw dialog('You cannot delete posted purchase documents that are posted after the date in Allow Document Deletion Before.');
      }
    }
    this.invoices.splice(this.invoices.indexOf(invoice), 1);
    if (!isDraft(invoice) || !invoice.postingNumber) return;
    const leftover: MockInvoice = {
      ...invoice,
      id: randomUUID(),
      number: invoice.postingNumber,
      status: 'Open',
      attachments: [],
      lines: [{ id: randomUUID(), sequence: 10_000, lineType: 'Comment', accountId: NO_ID, description: 'Deleted Document', quantity: new Decimal(0), unitCost: new Decimal(0), taxCode: '', dimensions: [] }],
    };
    touch(leftover);
    this.invoices.push(leftover);
  }

  #taxGroup(code: string): string {
    if (code && !this.data.taxGroups.some((group) => group.code === code)) {
      throw new Refusal(
        'Internal_InvalidTableRelation',
        `The field Tax Group Code of table Purchase Line contains a value (${code}) that cannot be found in the related table (Tax Group).`,
      );
    }
    return code;
  }

  #currency(code: string): string {
    if (!code) return this.data.currencyCode;
    if (code !== this.data.currencyCode && !this.data.currencies.includes(code)) throw dialog('The "currencyCode" does not match to a Currency.');
    return code;
  }
}

export const isDraft = ({ status }: MockInvoice): boolean => status === 'Draft' || status === 'In Review';

/** Quantity times cost, rounded for each line. */
export const netAmount = ({ quantity, unitCost }: MockLine): Decimal => quantity.times(unitCost).toDecimalPlaces(2);

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
/** The mock reads numbers as text too, see json.ts. */
const number = (value: unknown): Decimal => new Decimal(text(value) || 0).toDecimalPlaces(5);

const addDays = (date: string, days: number): string => {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
};

function touch(invoice: MockInvoice): void {
  invoice.version++;
  invoice.modifiedAt = new Date().toISOString();
}

const tooLong = (value: string, most: number) =>
  new Refusal(
    'Application_StringExceededLength',
    `The length of the string is ${value.length}, but it must be less than or equal to ${most} characters. Value: ${value}`,
  );

function requireDraftForChange(invoice: MockInvoice): void {
  if (!isDraft(invoice)) throw dialog('The invoice has been posted and can no longer be modified.');
}

function requireUnblocked({ blocked, number: vendorNumber }: MockVendor, action: string): void {
  if (blocked === 'All') throw dialog(`You cannot ${action} this type of document when Vendor ${vendorNumber} is blocked with type All`);
}

function requireUsable(account: MockAccount): void {
  const wrong = (field: string, should: string, is: string) =>
    testField(`${field} must be equal to '${should}'  in G/L Account: No.=${account.number}. Current value is '${is}'.`);
  if (account.accountType !== 'Posting') throw wrong('Account Type', 'Posting', account.accountType);
  if (account.blocked) throw wrong('Blocked', 'No', 'Yes');
  if (!account.directPosting) throw wrong('Direct Posting', 'Yes', 'No');
}

function requireValue(dimension: MockDimension, valueId: string): string {
  if (!dimension.values.some(({ id }) => id === valueId)) throw dialog('The "valueId" does not match to a Dimension Value.');
  return valueId;
}
