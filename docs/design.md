# How Apex AP is built, and why

For developers, and for people who check whether it is safe.

## The parts

```
browser ── proxy (Caddy, TLS) ──┬── website (Next.js)
other systems ──────────────────┴── API (NestJS) ─────── PostgreSQL ── pages in a folder or S3
                                    worker, the same program ──┘
                                    └── mail, mailbox, Business Central
```

One program, not many services. The API and the worker are the same code with another `ROLE`, and more workers can run side by side. Jobs wait in PostgreSQL and not in a queue of their own, so a change and the work that follows from it are saved together or not at all. The price is that the database does a little more. `scripts/load-test.mjs` measures it with half a million invoices.

## The way of an invoice

An invoice goes from `reading` to `checks`, `approval`, `posting` and `posted`, in this order, or to `rejected` at any point before posting.

Every check looks at the whole invoice again after every change (`packages/shared/src/checks.ts`), so the order in which things are corrected does not matter. What is wrong becomes a problem with an owner and a reason. Somebody can accept a difference, and then exactly this difference is accepted: if it grows, it is a new one. When anything that was approved changes, the approval starts again.

## Rules that the program cannot break

| Rule | Where it is kept |
| :--- | :--- |
| Nobody approves an invoice they entered or changed | `invoice_hands`, checked when people are asked and again when they decide |
| A new bank account needs two people | A constraint in the database, besides the program |
| Nobody publishes approval rules they wrote, and nobody takes over a decision or a place in a group by themselves | `rules.service.ts` and `approvals.service.ts`, while there is a second controller |
| A decision counts only with the rights and checks of that very moment | `approve` in `approvals.service.ts` checks the whole invoice once more |
| An invoice is posted once | The ERP's own guard, our reference on the draft, and one running attempt for each invoice in the database |
| The program cannot change the audit trail, and a change by somebody else is noticed | Each entry is sealed with the one before it by the database. The program's login cannot change it, and once a day the newest entry is signed with a key that the database does not have. Whoever holds both the database and `MASTER_KEY` can write a new trail, so keep the key away from people who look after the database |
| Being an administrator gives no right over invoices | The roles in `packages/shared/src/people.ts` |

## Safety

- **Every address says who may call it**, or the server does not start. Permissions count for one company. `test/walls.test.ts` tries every address as every role, as a visitor, with a key, and from another website.
- **Secrets** (bank accounts, tax IDs, passwords of connections, codes) are encrypted with AES-256-GCM, each bound to its row. They are never sent back to a browser.
- **Files** are encrypted before they reach the folder or the bucket, each with a key of its own. The key lies sealed in the database, so a copy of the folder or a bucket that was opened by mistake shows nothing. Whoever takes the disk of the whole server has `MASTER_KEY` too, so that disk has to be encrypted by the system.
- **Passwords** are kept with Argon2id, and wrong ones slow down further attempts. Codes from an app can be required. Before the most sensitive steps, people confirm again that it is them.
- **Sessions** are random numbers in a cookie that scripts cannot read. The database holds only their fingerprint.
- **Files from strangers** are judged by what is in them, can be scanned for viruses, and are opened in a thread with limits for time and memory. They are never shown as a page.
- **The website** runs only its own scripts. A strict content security policy with a new random word for each page stops everything else.
- **Addresses that administrators enter** may not point into the private network, unless the installation allows it.
- **Two logins for the database**: the owner changes tables, the program only fills them.
- **Errors** tell people what they can do. Everything else goes into the log, under a number.
- **Invoices go only as a whole and after years**, never one at a time, because that could hide something. Shortening the time begins 30 days later, and finance controllers and auditors hear of it first. `src/modules/org/deleting.ts` does it, and each one leaves an entry in the audit trail.
- **Little is kept.** Emails that were sent lose their text at once and go after 90 days, as do sender and subject of old mails. Days away and ended sessions go at night. Logs hold no email addresses and no values of the database. Colleagues do not see when somebody was last here. `apps/web/test/legal.test.ts` compares these times with what the page about privacy says.

## Reading without a cloud

Pages are read on the server itself, and no service of another company sees them for that. A PDF has its text inside, and a scan goes through text recognition (Tesseract). Each value comes with a confidence. Below 80 percent a person compares it with the page, and the place is marked. What people correct is remembered for that supplier.

## Screens

`apps/web/src/ui` holds every control, and a lint rule refuses those of the browser. Colors are variables with a light and a dark value in `globals.css`. Yellow, coral and light blue only ever mean trouble, never decoration. Filters stand in the address, so a link shows the same list. What people type is kept in the tab until it is saved. Actions that cannot be undone are held or slid, the others can be taken back.

## Limits

- No payments, no goods receipts, no credit memos to Business Central, no electronic invoices, no supplier portal. These were left out of the first version on purpose.
- Backups are made once or twice a day. For less loss, use a PostgreSQL with point-in-time recovery.
- One server. If it fails, a new one takes the newest backup.
