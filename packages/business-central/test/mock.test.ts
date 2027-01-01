import { beforeEach, describe, expect, it } from 'vitest';
import type { MockBusinessCentral, MockOptions } from '../src/mock/index.js';
import { accountId, COMPANY, mockServer, vendorId } from './setup.js';

/** Talks to the mock without the client, so that a shared mistake would show. */
let mock: MockBusinessCentral;
let token: string;

async function signIn(options?: MockOptions): Promise<void> {
  mock = await mockServer(options);
  const { tenantId, clientId, clientSecret } = mock.settings;
  const answer = await fetch(`${mock.url}/${tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret, scope: 'https://api.businesscentral.dynamics.com/.default' }),
  });
  token = ((await answer.json()) as { access_token: string }).access_token;
}

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const { tenantId, environment } = mock.settings;
  const url = path.startsWith('http') ? path : `${mock.url}/v2.0/${tenantId}/${environment}/api/v2.0/companies(${COMPANY})/${path}`;
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: response.status, body: (text ? JSON.parse(text) : undefined) as any };
}

const header = { vendorId: vendorId('10000'), vendorInvoiceNumber: 'm-1', invoiceDate: '2026-12-18', postingDate: '2026-12-31' };
const line = { accountId: accountId('60300'), quantity: 2, unitCost: 10.5 };
const POST = 'Microsoft.NAV.post';

beforeEach(() => signIn());

describe('the mock behaves like the documented API', () => {
  it('answers with errors in the documented form', async () => {
    const { status, body } = await call('POST', 'purchaseInvoices', {});
    expect(status).toBe(400);
    expect(body.error).toEqual({
      code: 'Application_DialogException',
      message: expect.stringMatching(/^A "vendorNumber" or a "vendorID" must be provided\. {2}CorrelationId: {2}[0-9a-f-]{36}\.$/) as string,
    });
    token = 'unknown';
    expect((await call('GET', 'vendors')).status).toBe(401);
  });

  it('pages, filters and writes options as XML names', async () => {
    const first = await call('GET', "vendors?$filter=state eq 'IL'", undefined, { Prefer: 'odata.maxpagesize=1' });
    expect(first.body.value).toMatchObject([{ number: '10000', blocked: '_x0020_' }]);
    const second = await call('GET', first.body['@odata.nextLink'] as string, undefined, { Prefer: 'odata.maxpagesize=1' });
    expect(second.body.value).toMatchObject([{ number: '60000' }]);
    expect(second.body['@odata.nextLink']).toBeUndefined();
    expect((await call('GET', 'vendors?$filter=number')).status).toBe(400);
    expect((await call('GET', "vendors?$filter=color eq 'red'")).status).toBe(400);
  });

  it('wants the current etag for a change', async () => {
    const { body: draft } = await call('POST', 'purchaseInvoices', header);
    const path = `purchaseInvoices(${draft.id})`;
    expect(await call('DELETE', path)).toMatchObject({ status: 400, body: { error: { code: 'BadRequest_InvalidToken' } } });
    await call('POST', `${path}/purchaseInvoiceLines`, line);
    expect(await call('DELETE', path, undefined, { 'If-Match': draft['@odata.etag'] })).toMatchObject({ status: 409, body: { error: { code: 'Request_EntityChanged' } } });
    const { body: now } = await call('GET', path);
    expect((await call('DELETE', path, undefined, { 'If-Match': now['@odata.etag'] })).status).toBe(204);
    expect((await call('GET', path)).status).toBe(404);
  });

  it('creates an invoice with its first line, or neither', async () => {
    const wrong = await call('POST', 'purchaseInvoices', { ...header, purchaseInvoiceLines: [{ ...line, accountId: accountId('61000') }] });
    expect(wrong.status).toBe(400);
    expect(mock.company().invoices).toEqual([]);
    const right = await call('POST', 'purchaseInvoices', { ...header, purchaseInvoiceLines: [line] });
    expect(right).toMatchObject({ status: 201, body: { vendorInvoiceNumber: 'M-1', status: 'Draft', totalAmountIncludingTax: 21, dueDate: '2027-01-17' } });
  });

  it('takes a line number only once per draft', async () => {
    const { body } = await call('POST', 'purchaseInvoices', header);
    const lines = `purchaseInvoices(${body.id})/purchaseInvoiceLines`;
    expect((await call('POST', lines, { ...line, sequence: 20000 })).status).toBe(201);
    expect((await call('POST', lines, { ...line, sequence: 20000 })).body.error.message).toContain('duplicate sequence number');
    expect((await call('POST', lines, line)).body.sequence).toBe(30000);
  });

  it('keeps the ID and changes the number when it posts, and takes a supplier number only once', async () => {
    const make = async () => (await call('POST', 'purchaseInvoices', { ...header, purchaseInvoiceLines: [line] })).body;
    const first = await make();
    const second = await make();
    expect(await call('POST', `purchaseInvoices(${first.id})/${POST}`)).toEqual({ status: 204, body: undefined });
    const { body: posted } = await call('GET', `purchaseInvoices(${first.id})`);
    expect(posted).toMatchObject({ id: first.id, status: 'Open' });
    expect(posted.number).not.toBe(first.number);
    expect((await call('POST', `purchaseInvoices(${first.id})/${POST}`)).body.error.message).toContain('draft invoice only');
    expect((await call('POST', `purchaseInvoices(${second.id})/${POST}`)).body.error.message).toContain('Purchase Invoice M-1 already exists for this vendor.');
    expect((await call('DELETE', `purchaseInvoices(${first.id})`, undefined, { 'If-Match': posted['@odata.etag'] })).status).toBe(400);
  });

  it('deletes even a posted invoice when the setup allows it, as Business Central does', async () => {
    mock.company().data.allowDeletionBefore = '2027-06-01';
    const { body } = await call('POST', 'purchaseInvoices', { ...header, purchaseInvoiceLines: [line] });
    await call('POST', `purchaseInvoices(${body.id})/${POST}`);
    expect((await call('DELETE', `purchaseInvoices(${body.id})`, undefined, { 'If-Match': '*' })).status).toBe(204);
  });

  it('rounds the tax once for each tax group', async () => {
    mock.company().vendor(vendorId('10000')).taxLiable = true;
    const taxed = { accountId: accountId('60100'), quantity: 1, unitCost: 0.33 };
    const { body } = await call('POST', 'purchaseInvoices', { ...header, purchaseInvoiceLines: [taxed] });
    for (let count = 0; count < 2; count++) await call('POST', `purchaseInvoices(${body.id})/purchaseInvoiceLines`, taxed);
    // 0.99 x 10.25 percent = 0.10, while three times 0.03 would be 0.09.
    expect((await call('GET', `purchaseInvoices(${body.id})`)).body).toMatchObject({ totalAmountExcludingTax: 0.99, totalTaxAmount: 0.1, totalAmountIncludingTax: 1.09 });
  });
});
