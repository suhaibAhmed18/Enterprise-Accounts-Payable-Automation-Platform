import type { Connection } from './connection.js';
import { BcError } from './errors.js';
import { findInvoices, invoicePath, readInvoice } from './invoices.js';
import { exactNumber } from './json.js';
import { asAmount } from './money.js';
import { backoff, waitsTooLong, type Timing } from './patience.js';
import { isComplete, isLeftoverNumber, MARKER_SEQUENCE, whose, type Plan, type PlannedLine } from './plan.js';
import { attachment, dimensionLine, invoiceLine, page, withId, type Invoice } from './schemas.js';
import type { Posted } from './types.js';

/** How often to look again after an unclear answer, and after somebody else was faster. */
const UNCLEAR_ROUNDS = 5;
const OVERTAKEN_ROUNDS = 25;

/** What this call has done so far. */
interface Progress {
  /** Business Central confirmed that it posted for us, or did not answer when we asked it to. */
  mayBeOurs: boolean;
  /** Drafts that this call created. */
  created: Set<string>;
}

interface Found {
  posted?: Invoice;
  ours: Invoice[];
  outdated: Invoice[];
  /** A draft that we must not touch. */
  blocking?: { invoice: Invoice; changed: boolean };
}

/**
 * Posts an invoice exactly once. There is no separate way to recover: every round starts by looking at what is in
 * Business Central and does only what is missing. A retry after a timeout, a second call after a crash, and two
 * servers at the same time all go through the same steps.
 *
 * Three rules of Business Central make this safe. An invoice and its first line are created together or not at all,
 * so a draft of ours always carries our marker. A line number can only be used once per draft. And a vendor's invoice
 * number can only be posted once.
 */
export class Posting {
  readonly #connection: Connection;
  readonly #timing: Timing;

  constructor(connection: Connection, timing: Timing) {
    this.#connection = connection;
    this.#timing = timing;
  }

  async post(plan: Plan): Promise<Posted> {
    const progress: Progress = { mayBeOurs: false, created: new Set() };
    let unclear = 0;
    let overtaken = 0;
    for (;;) {
      try {
        return await this.#round(plan, progress);
      } catch (error) {
        if (!(error instanceof BcError)) throw error;
        const [tries, limit] = error.lookAgain === 'unclear' ? [++unclear, UNCLEAR_ROUNDS] : [++overtaken, OVERTAKEN_ROUNDS];
        if (!error.lookAgain || waitsTooLong(error) || tries >= limit) {
          throw progress.mayBeOurs && error.retry ? stillUnknown(plan, error) : error;
        }
        await this.#timing.wait(error.waitMs ?? backoff(Math.min(tries, 4)));
      }
    }
  }

  async #round(plan: Plan, progress: Progress): Promise<Posted> {
    for (let created = false; ; created = true) {
      const found = await this.#look(plan);
      if (found.posted) {
        await this.#removeAll(plan, [...found.ours, ...found.outdated]);
        return conclude(plan, found.posted, progress);
      }
      if (found.blocking) {
        await this.#removeAll(plan, [...found.ours, ...found.outdated]);
        throw notOurs(plan, found.blocking.invoice, found.blocking.changed);
      }
      await this.#removeAll(plan, found.outdated);

      const [draft, ...surplus] = found.ours;
      if (draft) {
        // Each server takes away its own. What a crashed one left is removed after posting.
        await this.#removeAll(plan, surplus.filter(({ id }) => progress.created.has(id)));
        return this.#finish(plan, draft, progress);
      }
      if (created) {
        throw new BcError('busy', 'Business Central does not show the invoice that was just created there. Try again in a moment.', { lookAgain: 'overtaken' });
      }
      // Then look again: another server can have created one in the same moment, and all have to go on with the same.
      await this.#create(plan, progress);
    }
  }

  async #look(plan: Plan): Promise<Found> {
    const invoices = await findInvoices(this.#connection, plan.companyId, plan.vendorId, plan.number);
    const posted = invoices.filter((invoice) => !invoice.isDraft && !isLeftoverNumber(invoice));
    const drafts = invoices.filter((invoice) => invoice.isDraft).map((invoice) => ({ invoice, owner: whose(invoice, plan) }));
    const ownedAs = (owner: string) => drafts.filter((draft) => draft.owner === owner).map(({ invoice }) => invoice);
    const blocking = drafts.find(({ owner }) => owner === 'foreign' || owner === 'changed');
    const first = posted.find(({ status }) => status !== 'Canceled') ?? posted[0];
    return {
      ...(first ? { posted: first } : {}),
      ...(blocking ? { blocking: { invoice: blocking.invoice, changed: blocking.owner === 'changed' } } : {}),
      // Every server has to pick the same one, so the order must not depend on who asks.
      ours: ownedAs('ours').sort((a, b) => a.number.localeCompare(b.number, 'en', { numeric: true })),
      outdated: ownedAs('outdated'),
    };
  }

  async #create(plan: Plan, progress: Progress): Promise<void> {
    const answer = await this.#connection.write('POST', `companies(${plan.companyId})/purchaseInvoices`, {
      body: {
        // The vendor comes first, because it brings its own dates and currency along.
        vendorId: plan.vendorId,
        vendorInvoiceNumber: plan.number,
        postingDate: plan.postingDate,
        invoiceDate: plan.invoiceDate,
        ...(plan.dueDate ? { dueDate: plan.dueDate } : {}),
        ...(plan.currencyCode ? { currencyCode: plan.currencyCode } : {}),
        purchaseInvoiceLines: [{ sequence: MARKER_SEQUENCE, lineType: 'Comment', description: plan.marker }],
      },
    });
    const made = withId.safeParse(answer);
    if (made.success) progress.created.add(made.data.id);
  }

  async #finish(plan: Plan, draft: Invoice, progress: Progress): Promise<Posted> {
    let asking = false;
    try {
      const ready = await this.#complete(plan, draft);
      requireApproved(plan, ready);
      asking = true;
      await this.#connection.write('POST', `${invoicePath(plan.companyId, draft.id)}/Microsoft.NAV.post`);
      progress.mayBeOurs = true;
    } catch (error) {
      if (!(error instanceof BcError)) throw error;
      if (asking && error.lookAgain === 'unclear') progress.mayBeOurs = true;
      if (error.retry) throw error;
      // The draft is gone: somebody deleted it, or another server that goes on with its own. Look again.
      if (error.code === 'not_found') throw overtaken();
      return this.#refused(plan, draft, error, progress);
    }
    const { posted = await readInvoice(this.#connection, plan.companyId, draft.id), ours } = await this.#look(plan);
    await this.#removeAll(plan, ours);
    return conclude(plan, posted, progress);
  }

  /** Refused for good. Our draft goes away, so that an error always means that nothing of it is left behind. */
  async #refused(plan: Plan, draft: Invoice, error: BcError, progress: Progress): Promise<Posted> {
    const removed = await this.#remove(plan, draft);
    const { posted } = error.code === 'duplicate' || removed === 'posted' ? await this.#look(plan) : {};
    if (posted) return conclude(plan, posted, progress);
    if (removed === 'left') {
      throw new BcError(error.code, error.message, { details: { ...error.details, draft: draft.number } });
    }
    throw error;
  }

  /** Adds what is missing and returns the draft as it is now. */
  async #complete(plan: Plan, draft: Invoice): Promise<Invoice> {
    let now = draft;
    for (const line of plan.lines) {
      try {
        now = await this.#completeLine(plan, now, line);
      } catch (error) {
        if (!(error instanceof BcError) || error.lookAgain) throw error;
        throw new BcError(error.code, `${line.label}: ${error.message}`, { retry: error.retry, details: { ...error.details, line: line.label } });
      }
    }
    await this.#attach(plan, draft);
    return readInvoice(this.#connection, plan.companyId, draft.id);
  }

  async #completeLine(plan: Plan, draft: Invoice, line: PlannedLine): Promise<Invoice> {
    const has = (invoice: Invoice) => invoice.lines.find(({ sequence }) => sequence === line.sequence);
    const now = has(draft) ? draft : await this.#addLine(plan, draft, line);
    const row = has(now);
    if (!row || whose(now, plan) !== 'ours' || !now.isDraft) throw overtaken();
    if (line.costCenter) await this.#setCostCenter(plan, row.id, line.costCenter);
    return now;
  }

  async #addLine(plan: Plan, draft: Invoice, line: PlannedLine): Promise<Invoice> {
    const body = {
      sequence: line.sequence,
      // The account comes first, because it brings its own description and tax group along.
      accountId: line.accountId,
      ...(line.description ? { description: line.description } : {}),
      unitCost: exactNumber(line.unitCost.toFixed()),
      quantity: exactNumber(line.quantity.toFixed()),
      ...(line.taxCode ? { taxCode: line.taxCode } : {}),
    };
    try {
      const row = await this.#connection.write('POST', `${invoicePath(plan.companyId, draft.id)}/purchaseInvoiceLines`, { body });
      const added = invoiceLine.safeParse(row);
      if (added.success) return { ...draft, lines: [...draft.lines, added.data] };
    } catch (error) {
      // Most likely another server added the line a moment ago. If not, the next round finds out.
      if (!(error instanceof BcError) || error.lookAgain !== 'overtaken') throw error;
    }
    return readInvoice(this.#connection, plan.companyId, draft.id);
  }

  /** The line can already have a value for this dimension, as a default of the account or the vendor. */
  async #setCostCenter(plan: Plan, lineId: string, { dimensionId, valueId }: { dimensionId: string; valueId: string }): Promise<void> {
    const path = `companies(${plan.companyId})/purchaseInvoiceLines(${lineId})/dimensionSetLines`;
    const { value } = await this.#connection.read(path, page(dimensionLine));
    const current = value.find(({ id }) => id === dimensionId);
    if (current?.valueId === valueId) return;
    if (current) await this.#connection.write('PATCH', `${path}(${dimensionId})`, { body: { valueId }, etag: current['@odata.etag'] });
    else await this.#connection.write('POST', path, { body: { id: dimensionId, valueId } });
  }

  /**
   * An attachment is made in two steps: first its name, then its content. The reference shows both in one request,
   * but the published source of the API only stores the content that comes with the second.
   */
  async #attach(plan: Plan, draft: Invoice): Promise<void> {
    if (!plan.document) return;
    const { name, content } = plan.document;
    const { value } = await this.#connection.read(`${invoicePath(plan.companyId, draft.id)}/documentAttachments`, page(attachment));
    let existing = value.find(({ fileName }) => fileName === name);
    if (existing?.byteSize === content.byteLength) return;
    const all = `companies(${plan.companyId})/documentAttachments`;
    if (!existing) {
      const body = { fileName: name, parentType: 'Purchase Invoice', parentId: draft.id };
      const made = attachment.safeParse(await this.#connection.write('POST', all, { body }));
      if (!made.success) throw overtaken();
      existing = made.data;
    }
    // Writing the same content twice does no harm, so this may replace whatever is there.
    await this.#connection.write('PATCH', `${all}(${existing.id})/attachmentContent`, { body: content, etag: '*' });
  }

  async #removeAll(plan: Plan, drafts: Invoice[]): Promise<void> {
    for (const draft of drafts) await this.#remove(plan, draft);
  }

  /**
   * Deletes one of our drafts. The etag is essential: Business Central would also delete a posted invoice through
   * this address, and with the etag it refuses as soon as the draft has changed.
   */
  async #remove(plan: Plan, draft: Invoice): Promise<'gone' | 'posted' | 'left'> {
    let now = draft;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        now = await readInvoice(this.#connection, plan.companyId, draft.id);
        if (!now.isDraft) return 'posted';
        if (whose(now, plan) === 'changed') return 'left';
        await this.#connection.write('DELETE', invoicePath(plan.companyId, now.id), { etag: now.etag });
        return 'gone';
      } catch (error) {
        if (!(error instanceof BcError)) throw error;
        if (error.code === 'not_found') return 'gone';
        // Not being able to clean up must not hide the reason for it. The next call for this invoice cleans up.
        if (!error.lookAgain) return 'left';
      }
    }
    return 'left';
  }
}

const overtaken = () =>
  new BcError('busy', 'Somebody else is working on this invoice in Business Central. Try again in a moment.', { lookAgain: 'overtaken' });

const stillUnknown = (plan: Plan, error: BcError) =>
  new BcError(error.code, `Business Central stopped answering while invoice ${plan.number} was being posted, so it is not known yet whether it is posted. Post it again: Apex AP checks first and never posts it twice.`, {
    ...(error.details ? { details: error.details } : {}),
  });

function notOurs(plan: Plan, { number, total }: Invoice, changed: boolean): BcError {
  const details = { number, total: asAmount(total) };
  return new BcError(
    'duplicate',
    changed
      ? `Draft ${number} for invoice ${plan.number} was made by Apex AP and has been changed in Business Central since. Post it or delete it there, then try again.`
      : `Somebody has already entered invoice ${plan.number} of this vendor in Business Central as draft ${number}. Post it or delete it there, then try again.`,
    { details },
  );
}

/** Nothing may be posted that differs from what was approved. */
function requireApproved(plan: Plan, draft: Invoice): void {
  if (!draft.isDraft || whose(draft, plan) !== 'ours' || !isComplete(draft, plan)) throw overtaken();

  if (!draft.total.equals(plan.total)) {
    const details = {
      approved: asAmount(plan.total),
      calculated: asAmount(draft.total),
      approvedTax: asAmount(plan.tax),
      calculatedTax: asAmount(draft.tax),
    };
    throw new BcError(
      'total_differs',
      `Business Central calculates a total of ${details.calculated}, but ${details.approved} was approved. Nothing was posted. Check the sales tax setup of the vendor and the accounts in Business Central, or set a sales tax account in Apex AP.`,
      { details },
    );
  }
  for (const [what, approved, current] of [
    ['posting date', plan.postingDate, draft.postingDate],
    ['invoice date', plan.invoiceDate, draft.invoiceDate],
    ['due date', plan.dueDate, draft.dueDate],
    ['currency', plan.currencyCode, draft.currencyCode],
  ] as const) {
    if (approved !== undefined && approved !== current) {
      throw new BcError('rejected', `Business Central changed the ${what} from ${approved} to ${current ?? 'nothing'}. Nothing was posted. Check the setup of the vendor there.`, {
        details: { approved, calculated: current ?? '' },
      });
    }
  }
}

function conclude(plan: Plan, invoice: Invoice, progress: Progress): Posted {
  const { id, number, status, total, isDraft } = invoice;
  if (isDraft) throw overtaken();
  if (status === 'Canceled') {
    throw new BcError('duplicate', `Invoice ${plan.number} of this vendor was posted in Business Central as ${number} and canceled there. Business Central does not take the same number twice. Ask the supplier for a new invoice number, or correct it in Business Central.`, {
      details: { number, total: asAmount(total) },
    });
  }
  if (!total.equals(plan.total)) {
    throw new BcError('duplicate', `Invoice ${plan.number} of this vendor is already posted in Business Central as ${number} with a total of ${asAmount(total)}, but ${asAmount(plan.total)} was approved. Compare the two and correct it in Business Central.`, {
      details: { number, total: asAmount(total), approved: asAmount(plan.total) },
    });
  }
  return { id, number, alreadyThere: !progress.mayBeOurs };
}
