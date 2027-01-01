import { describe, expect, it } from 'vitest';
import type { OutgoingInvoice } from '../src/types.js';
import { accountId, approved, COMPANY, connect, department, expectBookedOnce, expectCode, isWrite, mockServer, OTHER_COMPANY, vendorId } from './setup.js';

describe('posting an approved invoice', () => {
  it('books the lines, the tax, the cost centers and the document', async () => {
    const mock = await mockServer();
    const posted = await connect(mock).post(COMPANY, approved());

    expectBookedOnce(mock);
    const [invoice] = mock.company(COMPANY).posted;
    expect(posted).toEqual({ id: invoice!.id, number: invoice!.number, alreadyThere: false });
    expect(invoice).toMatchObject({
      vendorId: vendorId('10000'),
      vendorInvoiceNumber: 'LP-2201',
      invoiceDate: '2026-12-18',
      postingDate: '2026-12-31',
      dueDate: '2027-01-17',
      currencyCode: 'USD',
    });
    expect(invoice!.lines.slice(1).map((line) => [line.accountId, line.description, line.quantity.toFixed(), line.unitCost.toFixed()])).toEqual([
      [accountId('60100'), 'Corrugated boxes', '10', '10.01'],
      [accountId('60200'), 'Labels', '1', '59.9'],
      [accountId('60300'), 'Delivery', '1', '40'],
      [accountId('60900'), 'Sales tax', '1', '16.4'],
    ]);
    expect(invoice!.lines[1]!.dimensions).toEqual([department('WHS')]);
  });

  it('looks for the invoice in the original database, never in a copy that lags behind', async () => {
    const mock = await mockServer();
    await connect(mock).post(COMPANY, approved());
    const looks = mock.requests.filter(({ method, path }) => method === 'GET' && /purchaseInvoices.*expand/.test(path));
    expect(looks.length).toBeGreaterThan(2);
    for (const { headers } of looks) expect(headers['data-access-intent']).toBe('ReadWrite');
  });

  it('says that it was already there when it is sent again days later by another server', async () => {
    const mock = await mockServer();
    const first = await connect(mock).post(COMPANY, approved());
    const writes = mock.requests.filter(isWrite).length;
    const second = await connect(mock).post(COMPANY, approved({ vendorInvoiceNumber: ' lp-2201 ' }));
    expect(second).toEqual({ ...first, alreadyThere: true });
    expect(mock.requests.filter(isWrite)).toHaveLength(writes);
  });

  it('keeps companies and vendors apart', async () => {
    const mock = await mockServer();
    const bc = connect(mock);
    await bc.post(COMPANY, approved());
    await bc.post(COMPANY, approved({ vendorId: vendorId('20000') }));
    const other: OutgoingInvoice = {
      ...approved({ vendorId: vendorId('10000', 'Harbor Logistics'), tax: '0', total: '40' }),
      lines: [{ accountId: accountId('60300', 'Harbor Logistics'), description: 'Delivery', quantity: '1', unitPrice: '40', amount: '40', taxed: false }],
      salesTax: {},
    };
    await bc.post(OTHER_COMPANY, other);
    expect(mock.company(COMPANY).posted).toHaveLength(2);
    expect(mock.company(OTHER_COMPANY).posted).toHaveLength(1);
  });

  it('replaces the default cost center of an account', async () => {
    const mock = await mockServer();
    const line = { accountId: accountId('60500'), description: 'Door repair', quantity: '1', unitPrice: '80', amount: '80', taxed: false };
    await connect(mock).post(COMPANY, approved({ tax: '0', total: '160', lines: [{ ...line, costCenter: department('OPS') }, { ...line, costCenter: department('ADM') }] }));
    const [invoice] = mock.company(COMPANY).posted;
    expect(invoice!.lines.slice(1).map(({ dimensions }) => dimensions)).toEqual([[department('OPS')], [department('ADM')]]);
  });

  it('sends the approved amount when quantity times price rounds to something else', async () => {
    const mock = await mockServer();
    const line = { accountId: accountId('60300'), description: 'Fuel', taxed: false };
    await connect(mock).post(COMPANY, {
      ...approved({ tax: '0', total: '109.99' }),
      lines: [
        { ...line, quantity: '3', unitPrice: '33.333333', amount: '100.00' },
        { ...line, quantity: '4', unitPrice: '5.00', amount: '9.99' },
      ],
    });
    const [invoice] = mock.company(COMPANY).posted;
    expect(invoice!.lines.slice(1).map(({ quantity, unitCost }) => `${quantity} x ${unitCost}`)).toEqual(['3 x 33.33333', '1 x 9.99']);
    expect(mock.company(COMPANY).ledger[0]!.amount).toBe('109.99');
  });
});

describe('the approved total', () => {
  // 10.25 percent of 100.10 + 59.90 is 16.40, which this supplier rounded per line to 16.41.
  const perLine = { total: '216.41', tax: '16.41' };

  it('carries the tax of the supplier to the cent when it goes to its own account', async () => {
    const mock = await mockServer();
    mock.company(COMPANY).vendor(vendorId('10000')).taxLiable = true;
    await connect(mock).post(COMPANY, approved(perLine));
    expectBookedOnce(mock, '216.41');
  });

  it('accepts what Business Central calculates when it is the same', async () => {
    const mock = await mockServer();
    mock.company(COMPANY).vendor(vendorId('10000')).taxLiable = true;
    await connect(mock).post(COMPANY, approved({ salesTax: { taxableGroup: 'MATERIALS', exemptGroup: 'NONTAXABLE' } }));
    const [invoice] = mock.company(COMPANY).posted;
    expect(invoice!.lines.map(({ taxCode }) => taxCode)).toEqual(['', 'MATERIALS', 'MATERIALS', 'NONTAXABLE']);
    expect(mock.company(COMPANY).ledger[0]!.amount).toBe('216.40');
  });

  it.each([
    ['the tax is a cent off', { ...perLine, salesTax: {} }, true, '216.41', '216.40'],
    ['Business Central adds no tax', { salesTax: {} }, false, '216.40', '200.00'],
    ['Business Central adds tax on top of the tax line', { salesTax: { accountId: accountId('60900') } }, true, '216.40', '232.80'],
  ])('removes the draft and posts nothing when %s', async (_why, changes, taxLiable, ours, theirs) => {
    const mock = await mockServer();
    mock.company(COMPANY).vendor(vendorId('10000')).taxLiable = taxLiable;
    const error = await expectCode(connect(mock).post(COMPANY, approved(changes)), 'total_differs');
    expect(error.details).toMatchObject({ approved: ours, calculated: theirs });
    expect(error.message).toContain(ours);
    expect(error.message).toContain(theirs);
    expect(error.retry).toBe(false);
    expect(mock.company(COMPANY).invoices).toEqual([]);
  });

  it('sends nothing when the lines do not add up in the first place', async () => {
    const mock = await mockServer();
    const error = await expectCode(connect(mock).post(COMPANY, approved({ total: '216.39' })), 'total_differs');
    expect(error.details).toEqual({ approved: '216.39', calculated: '216.40' });
    expect(mock.requests).toEqual([]);
  });

  it('does not post when Business Central changes a date or the currency', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    const create = company.create.bind(company);
    company.create = (body) => Object.assign(create(body), { postingDate: '2026-12-18' });
    const error = await expectCode(connect(mock).post(COMPANY, approved()), 'rejected');
    expect(error.message).toContain('posting date from 2026-12-31 to 2026-12-18');
    expect(company.invoices).toEqual([]);
  });
});

describe('invoices that somebody else entered', () => {
  const byHand = { vendorId: vendorId('10000'), vendorInvoiceNumber: 'LP-2201', invoiceDate: '2026-12-18', postingDate: '2026-12-31' };
  const line = (amount: string) => ({ accountId: accountId('60300'), quantity: '1', unitCost: amount });

  it('reports a draft with its number and does not touch it', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    const draft = company.create(byHand);
    const before = structuredClone({ ...draft, lines: [] });
    const error = await expectCode(connect(mock).post(COMPANY, approved()), 'duplicate');
    expect(error.details).toEqual({ number: draft.number, total: '0.00' });
    expect(error.message).toContain(draft.number);
    expect({ ...draft, lines: [] }).toEqual(before);
    expect(company.invoices).toEqual([draft]);
    expect(mock.requests.filter(isWrite)).toEqual([]);
  });

  it('does not take a copy of our invoice for our own draft', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    const bc = connect(mock);
    await bc.post(COMPANY, approved({ vendorInvoiceNumber: 'LP-2200' }));
    const marker = company.posted[0]!.lines[0]!.description;
    const copy = company.create({ ...byHand, purchaseInvoiceLines: [{ lineType: 'Comment', description: marker }] });
    await expectCode(bc.post(COMPANY, approved()), 'duplicate');
    expect(company.drafts).toEqual([copy]);
  });

  it('accepts a posted invoice with the same total', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    const invoice = company.create({ ...byHand, purchaseInvoiceLines: [line('216.40')] });
    company.post(invoice);
    expect(await connect(mock).post(COMPANY, approved())).toEqual({ id: invoice.id, number: invoice.number, alreadyThere: true });
  });

  it('reports a posted invoice with another total, and a canceled one', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    const invoice = company.create({ ...byHand, purchaseInvoiceLines: [line('200')] });
    company.post(invoice);
    const other = await expectCode(connect(mock).post(COMPANY, approved()), 'duplicate');
    expect(other.details).toEqual({ number: invoice.number, total: '200.00', approved: '216.40' });

    invoice.status = 'Canceled';
    const canceled = await expectCode(connect(mock).post(COMPANY, approved()), 'duplicate');
    expect(canceled.message).toContain('canceled');
    expect(company.invoices).toEqual([invoice]);
  });

  it('reports a number that was booked without an invoice, for example in a journal', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    company.ledger.push({ documentNumber: 'J-1', vendorId: vendorId('10000'), externalNumber: 'LP-2201', amount: '5.00' });
    await expectCode(connect(mock).post(COMPANY, approved()), 'duplicate');
    expect(company.drafts).toEqual([]);
    expect(company.ledger).toHaveLength(1);
  });
});

describe('a draft of ours that was left behind', () => {
  async function leftBehind() {
    const mock = await mockServer();
    mock.fail({ method: 'POST', path: /NAV\.post/, times: 99, fault: { kind: 'refuse', status: 503 } });
    await expectCode(connect(mock).post(COMPANY, approved()), 'busy');
    mock.clearFaults();
    const company = mock.company(COMPANY);
    expect(company.drafts).toHaveLength(1);
    return { mock, company, draft: company.drafts[0]! };
  }

  it('is finished, not made again', async () => {
    const { mock, draft } = await leftBehind();
    const creations = () => mock.requests.filter(({ method, path }) => method === 'POST' && path.endsWith('/purchaseInvoices')).length;
    const before = creations();
    const posted = await connect(mock).post(COMPANY, approved());
    expect(posted).toEqual({ id: draft.id, number: draft.number, alreadyThere: false });
    expect(creations()).toBe(before);
    expectBookedOnce(mock);
  });

  it('is the oldest one when crashes left several, and the others are removed', async () => {
    const { mock, company, draft } = await leftBehind();
    const marker = draft.lines[0]!.description;
    for (let count = 0; count < 5; count++) {
      company.create({ vendorId: draft.vendorId, vendorInvoiceNumber: 'LP-2201', postingDate: draft.postingDate, purchaseInvoiceLines: [{ lineType: 'Comment', description: marker }] });
    }
    // Business Central promises no order, so every server has to find the same one by itself.
    company.invoices.reverse();
    expect(await connect(mock).post(COMPANY, approved())).toMatchObject({ id: draft.id });
    expectBookedOnce(mock);
  });

  it('is replaced when the invoice was approved with other content meanwhile', async () => {
    const { mock, draft } = await leftBehind();
    const lines = approved().lines.map((line, index) => (index === 2 ? { ...line, unitPrice: '45', amount: '45' } : line));
    const posted = await connect(mock).post(COMPANY, approved({ lines, total: '221.40' }));
    expect(posted.id).not.toBe(draft.id);
    expectBookedOnce(mock, '221.40');
  });

  it('is left alone when a person has changed its lines', async () => {
    const { mock, company, draft } = await leftBehind();
    company.addLine(draft, { accountId: accountId('60300'), quantity: '1', unitCost: '12' });
    const error = await expectCode(connect(mock).post(COMPANY, approved()), 'duplicate');
    expect(error.message).toContain('has been changed');
    expect(company.drafts).toEqual([draft]);
    expect(company.ledger).toEqual([]);
  });

  it('goes away when somebody else has posted the invoice meanwhile', async () => {
    const { mock, company } = await leftBehind();
    const other = company.create({ vendorId: vendorId('10000'), vendorInvoiceNumber: 'LP-2201', postingDate: '2026-12-31', purchaseInvoiceLines: [{ accountId: accountId('60300'), quantity: '1', unitCost: '216.40' }] });
    company.post(other);
    expect(await connect(mock).post(COMPANY, approved())).toMatchObject({ id: other.id, alreadyThere: true });
    expect(company.drafts).toEqual([]);
  });
});

describe('find', () => {
  it('finds drafts, posted and canceled invoices, and knows our own', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    const bc = connect(mock);
    const find = () => bc.find(COMPANY, vendorId('10000'), 'lp-2201');
    expect(await find()).toBeNull();

    const draft = company.create({ vendorId: vendorId('10000'), vendorInvoiceNumber: 'LP-2201', postingDate: '2026-12-31' });
    expect(await find()).toEqual({ id: draft.id, number: draft.number, state: 'draft', ours: false, total: '0.00', currencyCode: 'USD', postingDate: '2026-12-31' });
    company.delete(draft);

    const { id, number } = await bc.post(COMPANY, approved());
    expect(await find()).toMatchObject({ id, number, state: 'posted', ours: true, total: '216.40' });
    company.posted[0]!.status = 'Canceled';
    expect(await find()).toMatchObject({ state: 'canceled' });
  });

  it('handles quotes and filter signs in an invoice number', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    for (const vendorInvoiceNumber of ["O'NEIL & CO #7", 'A*', 'AB', '50% (2)']) company.create({ vendorId: vendorId('10000'), vendorInvoiceNumber, postingDate: '2026-12-31' });
    const bc = connect(mock);
    for (const draft of company.drafts) {
      expect(await bc.find(COMPANY, vendorId('10000'), draft.vendorInvoiceNumber)).toMatchObject({ id: draft.id });
    }
  });
});
