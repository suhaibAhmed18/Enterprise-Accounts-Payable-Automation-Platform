# Notes on data protection for customers

This is a draft. A lawyer who knows the law that applies has to read it before anybody uses it.

For the people at a company that runs Apex AP: what is stored, what to do before you start, how to answer somebody who asks about their data, and what to do when data got out. It describes the program as it is, and gives no legal advice. The laws and their sources stand in [risks.md](risks.md).

## Who is responsible

You are. Apex AP runs on your server, and you decide what goes in, who sees it, and how long it stays. The seller does not receive any data from the program. If you send the seller something for finding a fault, such as a log or a backup, Annex 3 of the license agreement applies. Send as little as you can, and never the key.

## What is stored

| What | Details | Encrypted by the program | How long |
| :--- | :--- | :--- | :--- |
| Accounts | Name, work email address, title, roles, limit, manager, reason for two roles, last use, identifier at the company account | Password only as an Argon2id fingerprint, secret for codes with AES-256-GCM | Until you change them. When somebody left, switch them off, and later take their details out |
| Open sign-ins | Network address, kind of browser, times | Only a fingerprint of the token | 12 hours without use, seven days at most, then erased in the next nights |
| Wrong passwords | Email address, network address, number of tries | No | Two to three days |
| Days away | First and last day, stand-in | No | Until the night after |
| Emails sent by Apex AP | Address, subject, state | No | 90 days. The text is erased once it was sent |
| Emails with invoices | Sender, subject | No | 90 days. An invoice keeps its sender. The emails themselves stay in your mailbox |
| Suppliers | Name, address, email address, phone, terms, reason for a block | No | Until you change them. With a time for invoices under Settings, suppliers without invoices and orders go too, unless your ERP still has them |
| Tax IDs and bank accounts of suppliers | The last four digits are shown | Yes, with AES-256-GCM | Until you change them. Old accounts stay, switched off |
| Calls about bank accounts | Number, person, note, who called | No | As long as the supplier |
| Invoices | Everything that was read, lines, amounts, decisions, comments | Bank accounts yes, the rest no | No end, or 5, 7 or 10 years after the year in which they were finished, as you choose under Settings |
| Pages of invoices | The files as they arrived, mostly with a bank account on them | Yes, each with a key of its own. Pages that an older version stored are not | As long as the invoice |
| Audit trail | Who did what, when, from which network address, with old and new values, also of names and email addresses | No, but sealed against changes | No end |
| Backups | All of this | Yes, as a whole | Up to about a year. Pages of deleted invoices go when the last copy of the database that names them goes |
| Logs of the containers | One line for each request without names, and errors | No | Overwritten at 200 MB for each container |

"No end" means that Apex AP does not delete it. For invoices, you decide that yourself under Settings, and until you do, they stay. The audit trail has no such setting.

## Before you start

1. **Encrypt the disk** of the server. Apex AP encrypts bank accounts, tax IDs, pages and backups, but names, amounts and comments in the database are readable, and the key lies on the same server.
2. **Keep `MASTER_KEY` apart.** It stands in `deploy/.env` on the server, because the program needs it. A copy belongs into your password manager, and never next to the backups. Whoever has the server has the key too.
3. **Let administrators in only from your own network**, with `ADMIN_NETWORKS` in the settings of the server, and ask for codes or the company account from everybody.
4. **Enter the address for privacy questions** under Settings, and make sure that somebody reads that mailbox.
5. **Read `/privacy`, `/terms` and `/cookies`** on your installation. They speak in your name. Add what you do around the program to your own notices.
6. **Tell your employees** before they start. In California, a company that falls under the privacy law has to tell employees and business contacts what it collects at the moment when it does. In New York, employers who monitor email or the use of the internet have to say so in writing when they hire somebody, and have it confirmed. Ask whether the audit trail and the reports about approvers fall under this. In the European Union and the United Kingdom, more applies, see below.
7. **Write down how you protect the data.** New York asks for a program of safeguards, and Massachusetts for a written one, from everybody who keeps certain data about their residents. The tax ID of a person who works alone can be their Social Security number, and their bank account counts as well.
8. **Ask your bank about the rules of Nacha.** Companies that send two million or more ACH entries a year have to make account numbers unreadable where they are stored electronically. Apex AP keeps them encrypted, in the records and on the pages. Check the other places where you keep invoices, such as the mailbox and the accounting system.
9. **Decide how long you keep invoices.** For federal taxes, the Internal Revenue Service names three years in the normal case, and up to seven in others. Your state, your auditors and your contracts can ask for more. Then choose it under Settings, Keeping invoices. It begins 30 days later, and finance controllers and auditors get an email. **When there is a lawsuit or an audit, set it to Never first**, because you may not destroy anything then.

## When somebody asks about their data

**First:** write down the day on which the request came, and make sure that it really comes from this person. Answer to an address that you already had. In California, you have 45 days, and another 45 if you say why. In the European Union and the United Kingdom, it is one month.

### To see it

| Who asks | Where to look |
| :--- | :--- |
| Somebody who works or worked here | People, open the person. Show also those who are switched off. Then Audit trail, Download as a table, and keep the rows with their name under "Who" or "Record". Then Reports, All decisions and who made them, for their approvals. Comments stand with each invoice, and the audit trail says on which ones they wrote |
| A person at a supplier | Suppliers, open the supplier, with the calls about bank accounts. Invoices, search for the supplier. Audit trail, Download as a table, and keep the rows with the name of the supplier |

Leave out what would show the data of others, such as the comments of colleagues. Bank accounts and tax IDs are shown only with their last four digits, also to you. The whole number stands on the page of the invoice.

### To correct it

Change it under People or Suppliers. The audit trail keeps the old and the new value. That is its purpose, and a correction does not have to change history.

### To delete it

Nobody can delete a single invoice, and nobody can delete an entry of the audit trail. Both could hide something. Check in this order:

1. **Do you have to keep it?** The laws that give a right to have data deleted have exceptions. California does not ask for it where the data is needed to keep to a law, for security, or for uses inside the company that the person could expect. Invoices, who approved them, and the audit trail usually fall under this while you have to keep your books. Write down which exception you use, and until when.
2. **What can go now?** Empty the phone number, the email address or the title when nobody needs them any more. Take out the absence. Disconnect the company account, which erases its identifier. Delete the emails in the mailbox for invoices, which Apex AP does not do.
3. **Somebody who left.** Switch them off. After the time for keeping your books, open them under People and choose Remove details. Name, email address, title and everything about signing in are erased, and old decisions show "Former colleague". Do not do this earlier, because then your records no longer say who approved. The audit trail still has the name in the entries from before.
4. **The rest** stays in the audit trail and in backups. Backups of the database go after about a year. Nobody can take single entries out of the audit trail, and whoever does it directly in the database breaks its seal, which the check then shows.

### The answer

Say what you have, what you corrected or erased, what you keep, why, and until when. Be exact about the audit trail: it is kept because it protects against fraud and proves who decided, and only few people can read it. Keep a copy of the request and the answer.

## When data got out

Prepare this before you need it: who decides, which lawyer and which insurance you call, and how you reach people when email does not work.

**In the first hours**

1. Cut the connection, for example with `./apex stop`. Do not delete anything and do not set the server up again.
2. Copy the logs at once (`docker compose logs`), because they are overwritten, and the audit trail as a table. Make a copy of the disks.
3. Switch off accounts that were misused, withdraw keys for other systems under Connections, and change the passwords and secrets of the mailbox, the accounting system and the mail server where they are made.
4. Change `MASTER_KEY` with `./apex rotate-key` when the server is clean. Old backups still open with the old key.
5. Call the lawyer and the insurance. Write down what you learn and when. Many deadlines begin when you discover it.

**Find out what it was**

| What somebody reached | What that means |
| :--- | :--- |
| The database, without the key | Names, addresses, amounts, comments and decisions are readable. Bank accounts, tax IDs and passwords are not |
| The server, or the database and `MASTER_KEY` | Treat everything as readable. Encryption does not help you with the law any more |
| The folder or the storage with pages, without the key | Nothing is readable, except pages from before they were encrypted |
| Backups, without the key | Nothing is readable |
| One account of a person | What this person may see, with the pages. The audit trail shows when they signed in and what they changed, and not what they only looked at |

**Who has to hear of it**

- **People.** Every state has its own law. It depends on where the person lives and not on where you are. Most count a name together with a Social Security number or a bank account, and make an exception when the data was encrypted and the key is safe. New York asks for notice within 30 days after the discovery and counts an account number also alone if it opens the account. California asks for notice within 30 calendar days. These laws protect people. A supplier that is a company is not covered, but one who works alone is.
- **Authorities.** In New York the attorney general, the department of state and the state police. In California the attorney general when more than 500 residents get a notice. Others have rules of their own.
- **Suppliers and your bank**, at once, when bank accounts got out. Somebody may try to have your payments sent to another account. Hold changes of bank accounts until you have called each supplier.
- **Investors.** A company that is listed in the United States reports a material incident to the Securities and Exchange Commission, in general within four business days after it found that it is material.
- **In the European Union and the United Kingdom**, the authority within 72 hours after you became aware of it.

## People in the European Union or the United Kingdom

If a company of your group there uses Apex AP, or people there work with it for that company, the General Data Protection Regulation or its British counterpart applies to you. Apex AP was made for the United States, and these points are open:

- You need a legal basis for each use, a record of what you do, and a notice with more in it than `/privacy`, such as the basis, the right to complain and transfers to other countries.
- The reports show how many decisions each approver made and how long they took. A works council may have a say in that.
- Choose a time under Settings, Keeping invoices. Storing invoices without an end is hard to defend there. The audit trail has no end.
- The server in the United States, and the services that you connect, need a basis for the transfer.
- The cookies need no banner there either, for the reasons on the page about cookies.
