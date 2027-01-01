# Connect another system

The public API takes in invoices, suppliers, accounts, cost centers and orders, and gives out what was approved. Its addresses start with `/api/v1/` and stay as they are. A new version would get a new number.

The exact shape of everything is at `https://your-server/api/v1/openapi.json`, for tools such as Postman or a code generator.

## Make a key

An administrator of all companies opens Connections, Other systems. Each system gets its own key, with only the rights it needs, for the companies it works with. It is shown once.

```sh
curl https://ap.yourcompany.com/api/v1/invoices?state=posting -H "Authorization: Bearer apex_..."
```

| Right | For |
| :--- | :--- |
| `invoices.read` | Reading invoices and their pages |
| `invoices.add` | Sending invoices |
| `invoices.post` | Saying that approved invoices were posted or refused |
| `master.write` | Sending suppliers, accounts, cost centers and orders |

Companies are named by their code, as it stands under Companies. Everything else is named by its number in your ERP. Amounts are text, such as `"1250.00"`, so that no cent gets lost.

## Connect an ERP

**1. Send your data**, for example every 15 minutes. What is there already is found by its number and changed. Each call is saved completely or not at all. With a key for some companies only, a supplier that the others work with too, or that somebody added by hand, gets your number and keeps its details.

```sh
curl -X PUT https://ap.yourcompany.com/api/v1/suppliers -H "Authorization: Bearer apex_..." -H "Content-Type: application/json" -d '{
  "company": "MFG",
  "suppliers": [{ "number": "V-1001", "name": "Cascade Rack & Shelving", "email": "billing@cascade.example", "taxId": "34-5551201" }]
}'
```

`PUT /accounts`, `/cost-centers` and `/orders` work the same way. Bank accounts of suppliers cannot be sent. In Apex AP a new account counts only after one person called the supplier and another one confirmed it, and this keeps it that way.

**2. Fetch what was approved.** An invoice stays in this list until you say what became of it.

```sh
curl "https://ap.yourcompany.com/api/v1/invoices?state=posting&company=MFG" -H "Authorization: Bearer apex_..."
```

Each has its lines with accounts and cost centers, and who approved it. The page is at `/invoices/{id}/file`. When `next` is not null, ask again with `after=<next>`.

**3. Say that it was posted**, or why not:

```sh
curl -X POST https://ap.yourcompany.com/api/v1/invoices/{id}/posted  ... -d '{ "erpNumber": "PI-10442" }'
curl -X POST https://ap.yourcompany.com/api/v1/invoices/{id}/refused ... -d '{ "message": "The period December is closed." }'
```

Saying "posted" twice with the same number does no harm. After "refused", the AP lead sees your message, puts it right, and the invoice appears in the list again. To be safe from posting twice, look for the invoice number of the supplier in your ERP before you post.

## Send invoices

As a file, which is read like any other:

```sh
curl -X POST https://ap.yourcompany.com/api/v1/invoices/upload -H "Authorization: Bearer apex_..." -H "Idempotency-Key: scan-2027-01-02-0017" -F company=MFG -F file=@invoice.pdf
```

Or as data, with `POST /invoices`. Both go through the same checks and approvals as an invoice that came by mail.

Send an `Idempotency-Key` of your own with each invoice. If the connection breaks and you send the same again, you get the first answer, and there is still only one invoice. Keys are remembered for seven days.

## Answers

| Code | Meaning |
| :--- | :--- |
| 200, 201 | Done |
| 401 | The key is missing, expired or withdrawn |
| 403 | The key may not do this |
| 404 | It does not exist, or the key may not see it |
| 409 | It is in another state, for example posted already |
| 422 | Something in the request is wrong. `error.message` says what, and `error.fields` where |
| 429 | More than 6,000 requests in a minute. Wait for the seconds in `Retry-After` |
