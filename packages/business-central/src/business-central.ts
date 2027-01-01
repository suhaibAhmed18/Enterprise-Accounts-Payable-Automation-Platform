import type { z } from 'zod';
import { Connection } from './connection.js';
import { BcError } from './errors.js';
import { findInvoices } from './invoices.js';
import { asAmount } from './money.js';
import { OneAtATime } from './one-at-a-time.js';
import { realTiming, type Timing } from './patience.js';
import { isLeftoverNumber, isOurs, keyOf, makePlan, requireId } from './plan.js';
import { Posting } from './posting.js';
import * as schemas from './schemas.js';
import type {
  BcAccount,
  BcCompany,
  BcDimension,
  BcDimensionValue,
  BcOrder,
  BcSettings,
  BcVendor,
  FoundInvoice,
  OutgoingInvoice,
  Posted,
} from './types.js';

/** One environment of Business Central. Customers with several environments need one of these for each. */
export class BusinessCentral {
  readonly #connection: Connection;
  readonly #posting: Posting;
  readonly #oneAtATime = new OneAtATime();

  constructor(settings: BcSettings);
  /** @internal */
  constructor(settings: BcSettings, timing: Timing);
  constructor(settings: BcSettings, timing: Timing = realTiming) {
    this.#connection = new Connection(settings, timing);
    this.#posting = new Posting(this.#connection, timing);
  }

  /** Also the connection test: it needs the address, the sign-in and the setup in Business Central to be right. */
  async companies(): Promise<BcCompany[]> {
    return all(this.#connection.pages('companies', schemas.company));
  }

  vendors(companyId: string, changedSince?: Date): AsyncIterable<BcVendor> {
    return this.#list(companyId, 'vendors', schemas.vendor, { expand: 'paymentTerm', changedSince });
  }

  accounts(companyId: string, changedSince?: Date): AsyncIterable<BcAccount> {
    return this.#list(companyId, 'accounts', schemas.account, { changedSince });
  }

  async dimensions(companyId: string): Promise<BcDimension[]> {
    return all(this.#list(companyId, 'dimensions', schemas.dimension));
  }

  async *costCenters(companyId: string, dimensionCode: string): AsyncIterable<BcDimensionValue> {
    const code = dimensionCode.trim().toUpperCase();
    const dimension = (await this.dimensions(companyId)).find((one) => one.code.toUpperCase() === code);
    if (!dimension) {
      throw new BcError('not_found', `This company has no dimension "${dimensionCode}" in Business Central. Choose another dimension for the cost centers.`);
    }
    yield* this.#list(companyId, `dimensions(${dimension.id})/dimensionValues`, schemas.dimensionValue);
  }

  /** Orders that are invoiced completely disappear from Business Central, which `changedSince` can not show. */
  orders(companyId: string, changedSince?: Date): AsyncIterable<BcOrder> {
    return this.#list(companyId, 'purchaseOrders', schemas.order, { expand: 'purchaseOrderLines', changedSince });
  }

  /**
   * Posts an approved invoice exactly once. Safe to call again after any error and at any time.
   * After an error with `retry: false`, no draft of it is left in Business Central, unless `details.draft` names one.
   */
  async post(companyId: string, invoice: OutgoingInvoice): Promise<Posted> {
    const plan = makePlan(companyId, invoice);
    return this.#oneAtATime.run(plan.key, () => this.#posting.post(plan));
  }

  /** A posted invoice wins over a draft, and our own draft over somebody else's. */
  async find(companyId: string, vendorId: string, vendorInvoiceNumber: string): Promise<FoundInvoice | null> {
    const company = requireId(companyId, 'company');
    const vendor = requireId(vendorId, 'vendor');
    const key = keyOf(company, vendor, vendorInvoiceNumber);
    const invoices = (await findInvoices(this.#connection, company, vendor, vendorInvoiceNumber))
      .filter((invoice) => !isLeftoverNumber(invoice))
      .map((invoice): FoundInvoice => ({
        id: invoice.id,
        number: invoice.number,
        state: invoice.isDraft ? 'draft' : invoice.status === 'Canceled' ? 'canceled' : 'posted',
        ours: isOurs(invoice, key),
        total: asAmount(invoice.total),
        currencyCode: invoice.currencyCode,
        postingDate: invoice.postingDate,
      }));
    const rank = ({ state, ours }: FoundInvoice) => (state === 'posted' ? 0 : state === 'canceled' ? 1 : ours ? 2 : 3);
    return invoices.sort((a, b) => rank(a) - rank(b))[0] ?? null;
  }

  async *#list<T>(
    companyId: string,
    path: string,
    schema: z.ZodType<T>,
    options: { expand?: string; changedSince?: Date | undefined } = {},
  ): AsyncGenerator<T> {
    const { expand, changedSince } = options;
    const query = [
      ...(changedSince ? [`$filter=${encodeURIComponent(`lastModifiedDateTime gt ${changedSince.toISOString()}`)}`] : []),
      ...(expand ? [`$expand=${expand}`] : []),
    ].join('&');
    yield* this.#connection.pages<T>(`companies(${requireId(companyId, 'company')})/${path}${query ? `?${query}` : ''}`, schema);
  }
}

async function all<T>(items: AsyncIterable<T>): Promise<T[]> {
  const list: T[] = [];
  for await (const item of items) list.push(item);
  return list;
}
