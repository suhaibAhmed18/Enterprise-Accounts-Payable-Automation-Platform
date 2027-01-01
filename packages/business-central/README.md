# Business Central

Connects Apex AP to Microsoft Dynamics 365 Business Central. It reads companies, vendors, accounts, cost centers and orders, and posts approved purchase invoices exactly once. It uses the standard API v2.0, so nothing has to be installed in Business Central. Paying is not part of it.

```ts
const bc = new BusinessCentral({ tenantId, environment: 'Production', clientId, clientSecret });
const [company] = await bc.companies(); // also the connection test
const { number, alreadyThere } = await bc.post(company.id, invoice);
```

Use one `BusinessCentral` for each environment. Companies in the same environment share it.

## Connect it

You need an administrator of Microsoft Entra and one of Business Central.

**1. Register an application in Microsoft Entra** ([entra.microsoft.com](https://entra.microsoft.com))

1. Go to App registrations and choose New registration. Name it "Apex AP", for accounts in this directory only. No redirect address is needed.
2. Copy the application (client) ID and the directory (tenant) ID.
3. Under Certificates & secrets, create a client secret and copy its value. It is only shown once. Note the day it ends, because posting stops on that day.
4. Under API permissions, add Dynamics 365 Business Central, Application permissions, `API.ReadWrite.All`. Leave out `Automation.ReadWrite.All`.
5. Choose Grant admin consent.

**2. Let it into Business Central**, once for each environment

1. Open the page "Microsoft Entra applications" and choose New.
2. Enter the client ID, a description, and set State to Enabled.
3. Add the permission sets `D365 BASIC` and `D365 PURCH DOC, POST`, for the companies that Apex AP works with. Business Central does not allow `SUPER` here.

**3. Check the setup of each company**

| Where | What |
| :--- | :--- |
| Purchases & Payables Setup | Keep "Ext. Doc. No. Mandatory" on. |
| Purchases & Payables Setup | Keep "Allow Document Deletion Before" empty, so that nobody can delete posted invoices. |
| General Ledger Setup, and User Setup for the application | The posting dates that are allowed. |
| Workflows | No approval workflow for purchase invoices that catches the ones from Apex AP. They are approved already, and Business Central would refuse to post them. |
| Database Access Intent List (page 9880) | Purchase invoices are not set to read only. A copy of the database that lags behind could hide a draft that was just made. |

## Sales tax

The API shows the tax that Business Central calculates, but takes no tax amount. Business Central rounds once for each tax group, and suppliers often round for each line. A cent of difference is normal, and then the invoice can not be posted as approved.

**Recommended: a sales tax account.** Sales tax paid to a supplier is a cost in the United States, not something to claim back like VAT. Give `salesTax.accountId`, and the supplier's tax goes in as its own line to that account, to the cent. Set up in each company:

1. A posting account for it, such as "Sales tax on purchases", with "Direct Posting" on. Do not make a dimension mandatory there: the tax line only gets a cost center when all taxed lines have the same one.
2. A tax group that never adds tax, such as `NONTAXABLE`, with a rate of zero in Tax Details. Send its code as `salesTax.exemptGroup`. It is needed as soon as the company has a tax area, because Business Central then wants a tax group on every line.
3. "Tax Liable" off for vendors, unless you enter purchases by hand and want the tax calculated there.

**Without an account, Business Central calculates.** This needs "Tax Liable" on for the vendor, the tax area of the company or the location, and the right rates. Send `salesTax.taxableGroup` and `salesTax.exemptGroup`, or the tax group of each account is used.

Either way, the total of the draft is compared with the approved total before posting. If they differ by a cent, the draft is removed and `post` fails with `total_differs` and both amounts. An automatic invoice discount of the vendor can also be the reason. After posting, the total is compared once more, because a person could change the draft in the moment between. That would be reported as `duplicate`, with both totals.

Limits: the tax line is not part of the sales tax reports of Business Central. Use tax, which you owe when a supplier charged no tax, is not calculated. Ask your tax adviser before you choose.

## Exactly once

`post` can be called again after any error, by any server, at any time. There is no separate recovery: each round looks at what is in Business Central and does only what is missing.

- The draft and a comment line with our reference are created in one atomic request. So a draft of ours always carries the reference, in Business Central as "Sent by Apex AP, reference ...". It stays on the posted invoice.
- Every line has a fixed number, which Business Central takes only once per draft.
- Business Central posts a supplier's invoice number only once per vendor. This is the last guard when two servers work at the same moment.
- After an answer that never arrived, `post` looks before it repeats anything. Drafts are only deleted with their etag, because this API can also delete posted invoices.
- A draft without our reference, or one of ours whose lines a person has changed, is never touched. `post` fails with `duplicate` and its number.

Two things can be left over in rare cases, and neither is booked: an empty draft, when a request arrives long after its connection broke (the next call for the invoice removes it), and a second copy of the document, when several servers post the same invoice in the same second. If Business Central refuses an invoice late, its own number series shows an empty "Deleted Document" for the number that it had reserved.

## Errors

Every failure is a `BcError` with a message that says what to do. With `retry: true` (`busy`, `unreachable`), call again later. Otherwise somebody has to change something first, and no draft of ours is left behind unless `details.draft` names it. `details.said` has the words of Business Central, and `details.correlationId` is what Microsoft support asks for.

Each request may take 60 seconds (`timeoutMs`). A `post` that keeps getting no answer gives up after five rounds.

## Good to know

- `changedSince` does not show what was deleted. Orders that are fully invoiced disappear from Business Central. Read the full lists from time to time.
- The API does not say which cost centers are blocked. Business Central refuses them with the code `account`.
- Lines go to accounts. Lines for items, credit memos, and matching with an order in Business Central are not covered.
- Always send `currencyCode`. Without it, Business Central takes the currency of the vendor.
- Your own server works too: set `apiUrl` to the address that ends in `/api/v2.0`. It must use Microsoft Entra sign-in, and `https://api.businesscentral.dynamics.com` must be in its `ValidAudiences`.

## Mock server

```ts
import { startMock } from '@apex/business-central/mock';

const mock = await startMock({ delayMs: [20, 200] });
const bc = new BusinessCentral(mock.settings);
mock.fail({ method: 'POST', path: /NAV\.post/, fault: { kind: 'drop', when: 'after' } });
```

It has two sample companies, keeps its books in `mock.company().invoices` and `.ledger`, and lists every request in `mock.requests`. Faults are `refuse`, `drop`, `hang` and `late`. Its checks and texts follow Microsoft's published source, but it is no proof for the real thing.

## Before going live

Nothing here has run against a real tenant yet. Try this in a sandbox of the customer, in this order:

1. Sign-in, `companies`, and that the two permission sets are enough for everything below.
2. All lists, with more than 1000 vendors, and `changedSince`. Receive goods for an order and check that its `changedAt` moves.
3. Post an invoice with tax, cost centers and a document. Compare the ledger entries, and open the document from the posted invoice. Content is sent in a second request, because Microsoft's reference and source disagree about the first.
4. Check that the posting date, the due date and the currency stay as sent, also for a vendor with its own payment terms and currency.
5. Check that the comment line gets the number 10000, that the same line number is refused twice, and that a changed draft is not deleted.
6. Post a number that was posted by hand, and one that was booked in a journal. Both must fail as `duplicate`. Extensions of partners can switch this guard off.
7. Close the period, block the vendor, block the account, and remove a mandatory cost center. Check that each gives its own code. The codes depend on the English texts of Business Central.
8. Cut the network while posting, and post again. Then post the same invoice from two servers at once.
9. Use invoice numbers with characters such as `'`, `*`, `&` and `/`.
10. Send enough to reach the request limit, and check that `Retry-After` comes along.
11. Compare the totals of ten real supplier invoices with tax.
