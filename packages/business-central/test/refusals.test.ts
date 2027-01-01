import { describe, expect, it } from 'vitest';
import type { BcErrorCode } from '../src/errors.js';
import { refusal } from '../src/refusals.js';
import type { MockCompany } from '../src/mock/index.js';
import type { OutgoingInvoice } from '../src/types.js';
import { accountId, approved, COMPANY, connect, expectCode, mockServer, vendorId } from './setup.js';

const answer = (code: string, message: string) => JSON.stringify({ error: { code, message: `${message}  CorrelationId:  1f0c2d3e-4f50-4a61-8b72-9c83ad94be05.` } });
const DIALOG = 'Application_DialogException';
const FIELD = 'Application_FieldValidationException';

/** Texts as they stand in Microsoft's published source of the base application. */
const texts: [BcErrorCode, number, string, string][] = [
  ['closed_period', 400, DIALOG, 'Posting Date is not within your range of allowed posting dates.'],
  ['closed_period', 400, DIALOG, 'Posting Date is not within your range of allowed posting dates in Gen. Journal Line Journal Template Name=\'\'.'],
  ['duplicate', 400, DIALOG, 'Purchase Invoice LP-2201 already exists for this vendor.'],
  ['vendor_blocked', 400, DIALOG, 'You cannot create this type of document when Vendor 50000 is blocked with type All'],
  ['vendor_blocked', 400, DIALOG, 'You cannot post this type of document when Vendor 50000 is blocked for privacy.'],
  ['account', 400, FIELD, "Direct Posting must be equal to 'Yes'  in G/L Account: No.=20000. Current value is 'No'."],
  ['account', 400, DIALOG, 'Account does not exist.'],
  ['account', 400, DIALOG, 'Select a Dimension Value Code for the Dimension Code DEPARTMENT for G/L Account 60400.'],
  ['account', 400, DIALOG, 'The "valueId" does not match to a Dimension Value.'],
  ['not_found', 400, DIALOG, 'The vendor cannot be found.'],
  ['not_found', 404, 'NoEnvironment', "Environment 'Test' does not exist."],
  ['not_found', 400, 'Internal_CompanyNotFound', 'Cannot find the company.'],
  ['no_access', 403, 'Authorization_RequestDenied', 'Forbidden'],
  ['no_access', 400, 'Internal_ServerError', 'Sorry, the current permissions prevented the action. (TableData 38 Purchase Header Insert: Base Application)'],
  ['sign_in', 401, 'Authentication_InvalidCredentials', 'The server has rejected the client credentials.'],
  ['busy', 400, 'Internal_ServerError', 'The operation could not complete because a record in the Purchase Header table was locked by another user. Please retry the activity.'],
  ['busy', 409, 'Request_EntityChanged', 'Another user has already changed the record.'],
  ['busy', 500, 'Internal_ServerError', 'Cannot establish a connection to the SQL Server/Database.'],
  ['rejected', 400, FIELD, 'Tax Group Code must have a value in Purchase Line: Document Type=Invoice, Document No.=107201, Line No.=20000. It cannot be zero or empty.'],
  ['rejected', 500, DIALOG, 'Purchase document must be approved and released before you can perform this action.'],
  ['rejected', 400, 'BadRequest', 'Invalid Request Body'],
];

describe('what Business Central refuses', () => {
  it.each(texts)('%s (%i %s): %s', (code, status, bcCode, message) => {
    const error = refusal(status, answer(bcCode, message), true);
    expect(error.code).toBe(code);
    expect(error.retry).toBe(code === 'busy');
    expect(error.details).toMatchObject({ status: String(status), code: bcCode, said: message, correlationId: '1f0c2d3e-4f50-4a61-8b72-9c83ad94be05' });
    expect(error.message).not.toMatch(/CorrelationId|[\u2013\u2014]/);
  });

  it('keeps the own words of Business Central when it does not know them', () => {
    const error = refusal(400, answer(DIALOG, 'The moon is in the wrong phase.'), true);
    expect(error.message).toBe('Business Central did not accept this. It said: The moon is in the wrong phase.');
  });

  it.each(['', '<html>Bad gateway</html>', '{"error":"text"}'])('copes with an answer without the usual form: %s', (text) => {
    expect(refusal(400, text, true)).toMatchObject({ code: 'rejected', message: expect.stringContaining('status 400') as string });
    expect(refusal(502, text, true)).toMatchObject({ code: 'busy' });
  });
});

describe('a refused invoice', () => {
  const account = (number: string, company: MockCompany) => company.data.accounts.find((one) => one.number === number)!;
  const cases: [string, BcErrorCode, RegExp, Partial<OutgoingInvoice>, (company: MockCompany) => void][] = [
    ['in a closed period', 'closed_period', /another posting date/, { postingDate: '2026-11-30' }, () => undefined],
    ['from a blocked vendor', 'vendor_blocked', /Remove the block/, { vendorId: vendorId('50000') }, () => undefined],
    ['from a vendor that was deleted', 'not_found', /Refresh the vendor list/, { vendorId: vendorId('99999') }, () => undefined],
    ['from a vendor that is blocked at the last moment', 'vendor_blocked', /Remove the block/, {}, (company) => {
      const add = company.addLine.bind(company);
      company.addLine = (...line) => ((company.vendor(vendorId('10000')).blocked = 'All'), add(...line));
    }],
    ['with a blocked account', 'account', /^Line 2: .*Blocked must be equal/, {}, (company) => (account('60200', company).blocked = true)],
    ['with an account that no longer exists', 'account', /^Line 1: /, {}, (company) => company.data.accounts.splice(company.data.accounts.indexOf(account('60100', company)), 1)],
    ['with a blocked tax account', 'account', /^The sales tax: /, {}, (company) => (account('60900', company).blocked = true)],
    ['without a cost center that the account needs', 'account', /DEPARTMENT/, {}, (company) => (account('60300', company).requiredDimension = 'DEPARTMENT')],
    ['with a tax group that does not exist', 'rejected', /EXEMPT/, { salesTax: { accountId: accountId('60900'), exemptGroup: 'EXEMPT' } }, () => undefined],
    ['in a currency that is not set up', 'rejected', /currencyCode/, { currencyCode: 'CHF' }, () => undefined],
  ];

  it.each(cases)('%s leaves nothing behind and says what to do', async (_what, code, words, changes, prepare) => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    prepare(company);
    const error = await expectCode(connect(mock).post(COMPANY, approved(changes)), code);
    expect(error.message).toMatch(words);
    expect(error.retry).toBe(false);
    expect(company.invoices).toEqual([]);
    expect(company.ledger).toEqual([]);
  });

  it('can be posted later, although the refused draft left an empty number behind', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    account('60300', company).taxGroup = '';
    const withoutGroup = approved({ salesTax: { accountId: accountId('60900') } });
    const error = await expectCode(connect(mock).post(COMPANY, withoutGroup), 'rejected');
    expect(error.message).toContain('Tax Group Code must have a value');
    expect(company.invoices.map(({ status, lines }) => [status, lines[0]!.description])).toEqual([['Open', 'Deleted Document']]);

    const bc = connect(mock);
    expect(await bc.find(COMPANY, vendorId('10000'), 'LP-2201')).toBeNull();
    account('60300', company).taxGroup = 'NONTAXABLE';
    expect(await bc.post(COMPANY, withoutGroup)).toMatchObject({ alreadyThere: false });
    expect(company.ledger).toHaveLength(1);
  });

  it('names the draft when the sign-in stops working halfway', async () => {
    const mock = await mockServer();
    mock.fail({ path: /purchaseInvoices\(/, times: 99, fault: { kind: 'refuse', status: 401, code: 'Authentication_InvalidCredentials' } });
    const error = await expectCode(connect(mock).post(COMPANY, approved()), 'sign_in');
    expect(error.details).toMatchObject({ draft: mock.company(COMPANY).drafts[0]!.number });
    mock.clearFaults();
    expect(await connect(mock).post(COMPANY, approved())).toMatchObject({ alreadyThere: false });
    expect(mock.company(COMPANY).ledger).toHaveLength(1);
  });

  it('names the draft when it could not be removed, and removes it the next time', async () => {
    const mock = await mockServer();
    const company = mock.company(COMPANY);
    mock.fail({ method: 'DELETE', times: 9, fault: { kind: 'refuse', status: 400, code: DIALOG, message: 'Deleting is switched off.' } });
    const late = approved({ postingDate: '2026-11-30' });
    const error = await expectCode(connect(mock).post(COMPANY, late), 'closed_period');
    expect(error.details).toMatchObject({ draft: company.drafts[0]!.number });
    mock.clearFaults();
    await connect(mock).post(COMPANY, approved());
    expect(company.drafts).toEqual([]);
    expect(company.ledger).toHaveLength(1);
  });
});
