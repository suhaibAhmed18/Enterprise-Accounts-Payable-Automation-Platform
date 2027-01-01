import { describe, expect, it } from 'vitest';
import { accountId, collect, COMPANY, connect, expectCode, mockServer, vendorId } from './setup.js';

describe('reading master data', () => {
  it('lists the companies, which also tests the connection', async () => {
    const mock = await mockServer();
    expect(await connect(mock).companies()).toEqual([
      { id: COMPANY, name: 'Harbor Supply', displayName: 'Harbor Supply, Inc.' },
      { id: expect.any(String), name: 'Harbor Logistics', displayName: 'Harbor Logistics LLC' },
    ]);
  });

  it('reads vendors with their payment terms and blocks, page by page', async () => {
    const mock = await mockServer({ pageSize: 2 });
    const vendors = await collect(connect(mock).vendors(COMPANY));
    expect(mock.requests).toHaveLength(3);
    expect(vendors.map(({ number, blocked, taxLiable, currencyCode }) => [number, blocked, taxLiable, currencyCode])).toEqual([
      ['10000', 'no', false, 'USD'],
      ['20000', 'no', false, 'USD'],
      ['30000', 'no', true, 'USD'],
      ['40000', 'no', false, 'CAD'],
      ['50000', 'all', false, 'USD'],
      ['60000', 'payment', false, 'USD'],
    ]);
    expect(vendors[0]).toMatchObject({
      id: vendorId('10000'),
      name: 'Lakeside Packaging',
      taxId: '36-5550101',
      paymentTerms: { code: '30 DAYS', dueDateCalculation: '30D' },
    });
  });

  it('only asks for what has changed since a moment', async () => {
    const mock = await mockServer();
    const { vendors, accounts, orders } = mock.company(COMPANY).data;
    vendors[1]!.modifiedAt = accounts[2]!.modifiedAt = orders[0]!.modifiedAt = '2026-12-20T10:00:00.5Z';
    const bc = connect(mock);
    const since = new Date('2026-12-20T10:00:00Z');
    expect((await collect(bc.vendors(COMPANY, since))).map(({ number }) => number)).toEqual(['20000']);
    expect((await collect(bc.accounts(COMPANY, since))).map(({ number }) => number)).toEqual(['60100']);
    expect((await collect(bc.orders(COMPANY, since))).map(({ number }) => number)).toEqual(['106001']);
    expect(await collect(bc.vendors(COMPANY, new Date('2026-12-20T10:00:00.5Z')))).toEqual([]);
  });

  it('knows which accounts an invoice line can go to', async () => {
    const mock = await mockServer();
    const accounts = await collect(connect(mock).accounts(COMPANY));
    expect(accounts.filter(({ postable }) => !postable).map(({ number }) => number)).toEqual(['20000', '60000', '61000']);
    expect(accounts.find(({ number }) => number === '60300')).toMatchObject({ id: accountId('60300'), category: 'Cost of Goods Sold', type: 'Posting' });
  });

  it('reads the values of a dimension as cost centers', async () => {
    const mock = await mockServer({ pageSize: 2 });
    const bc = connect(mock);
    expect((await bc.dimensions(COMPANY)).map(({ code }) => code)).toEqual(['DEPARTMENT', 'PROJECT']);
    expect((await collect(bc.costCenters(COMPANY, 'department'))).map(({ code, name }) => `${code} ${name}`)).toEqual(['ADM Administration', 'OPS Operations', 'WHS Warehouse']);
    const error = await expectCode(collect(bc.costCenters(COMPANY, 'REGION')), 'not_found');
    expect(error.message).toContain('"REGION"');
  });

  it('reads orders with their lines', async () => {
    const mock = await mockServer();
    const [order] = await collect(connect(mock).orders(COMPANY));
    expect(order).toMatchObject({ number: '106001', vendorNumber: '10000', amount: '672.80', tax: '0.00', total: '672.80', status: 'Open', fullyReceived: false });
    expect(order!.lines[0]).toMatchObject({ type: 'Item', accountId: null, quantity: '500', unitPrice: '1.18', amount: '590.00', received: '500', invoiced: '0' });
  });

  it('keeps every digit of an amount', async () => {
    const mock = await mockServer();
    const line = mock.company(COMPANY).data.orders[0]!.lines[0]!;
    line.amount = '9007199254740993.07';
    line.unitCost = '0.12345';
    const [order] = await collect(connect(mock).orders(COMPANY));
    expect(order!.lines[0]).toMatchObject({ amount: '9007199254740993.07', unitPrice: '0.12345' });
    expect(order!.amount).toBe('9007199254741075.87');
  });

  it('stops asking when the reader stops', async () => {
    const mock = await mockServer({ pageSize: 1 });
    for await (const vendor of connect(mock).vendors(COMPANY)) if (vendor.number === '20000') break;
    expect(mock.requests).toHaveLength(2);
  });
});

describe('answers that can not be trusted', () => {
  const rewriting = (change: (text: string) => string): typeof fetch => async (url, request) => {
    const response = await fetch(url, request);
    if (String(url).includes('/oauth2/')) return response;
    return new Response(change(await response.text()), { status: response.status });
  };

  it('does not send the token to another server for the next page', async () => {
    const mock = await mockServer({ pageSize: 2 });
    const asked: string[] = [];
    const change = rewriting((text) => text.replaceAll(mock.url, 'https://elsewhere.example'));
    const bc = connect(mock, { fetch: (url, request) => (asked.push(new URL(String(url)).host), change(url, request)) });
    const error = await expectCode(collect(bc.vendors(COMPANY)), 'rejected');
    expect(error.message).toContain('another server');
    expect(new Set(asked)).toEqual(new Set([new URL(mock.url).host]));
  });

  it('does not read the same page forever', async () => {
    const mock = await mockServer({ pageSize: 2 });
    const bc = connect(mock, { fetch: rewriting((text) => text.replace(/skiptoken=\d+/, 'skiptoken=2')) });
    await expectCode(collect(bc.vendors(COMPANY)), 'rejected');
    expect(mock.requests).toHaveLength(2);
  });

  it.each([
    ['a field of the wrong kind', (text: string) => text.replace('"taxLiable":false', '"taxLiable":"perhaps"'), 'value.0.taxLiable'],
    ['a missing field', (text: string) => text.replace('"number":"10000",', ''), 'value.0.number'],
    ['a page that is not JSON', () => '<html>Maintenance</html>', ''],
  ])('refuses %s and says where', async (_what, change, where) => {
    const mock = await mockServer();
    const error = await expectCode(collect(connect(mock, { fetch: rewriting(change) }).vendors(COMPANY)), 'rejected');
    expect(error.details).toMatchObject({ where });
  });

  it('refuses an ID that would change the address', async () => {
    const mock = await mockServer();
    const error = await expectCode(collect(connect(mock).vendors('x)/purchaseInvoices(')), 'rejected');
    expect(error.message).toContain('no valid Business Central ID');
    expect(mock.requests).toEqual([]);
  });
});
