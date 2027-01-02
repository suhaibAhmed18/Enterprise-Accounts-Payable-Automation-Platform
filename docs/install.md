# Install and run Apex AP

For the person who looks after the server. It takes about an hour, most of it in Microsoft's administration pages.

## What you need

| | Up to 10,000 invoices a month | Up to 50,000 |
| :--- | :--- | :--- |
| Processor | 4 cores | 8 cores |
| Memory | 8 GB, 12 GB with the virus scanner | 16 GB |
| Disk | 100 GB, and as much again somewhere else for backups | 500 GB |
| `WORKERS` in the settings | 1 | 3 |

These sizes are a place to start and not a promise. How long a page takes depends on your scans, so watch the first weeks.

- Linux with Docker Engine 27 or newer and the Compose plugin. Nothing else has to be installed.
- A name for it in your DNS, such as `ap.yourcompany.com`, and ports 80 and 443.
- A mail server that lets it send mails.
- It calls out to your mail server, and, if you use them, to Business Central, your mailbox, the provider of your company accounts, a storage for files, Let's Encrypt for the certificate, and the signatures of the virus scanner. It needs no other access to the internet while it runs. Building it fetches packages once.
- An encrypted disk. Apex AP encrypts bank accounts, tax IDs, the stored pages of invoices and all backups. But the key for that, `MASTER_KEY`, lies on the same server, because the program needs it. When somebody takes the whole disk away, only the encryption of the disk itself helps.

## Install

```sh
git clone <this repository> apex-ap
cd apex-ap/deploy
./apex setup
```

Open `deploy/.env` and fill in `APP_HOST`, `SMTP_URL` and `MAIL_FROM`. Choose `TLS`:

- `auto`: a free certificate from Let's Encrypt. The server must be reachable from the internet on port 80.
- `files`: a certificate of your company. Put it in `deploy/certs/cert.pem`, with the whole chain, and its key in `deploy/certs/key.pem`.
- `internal`: made on the server. Browsers warn about it, so use it only to try things out.

**Keep a copy of `MASTER_KEY` in your password manager now.** It protects bank details, tax IDs, passwords of connections, every stored page, and every backup. Without it, neither the pages nor a backup can be read by anybody, including us.

```sh
./apex start
./apex admin you@yourcompany.com "Your Name"
```

The second command prints a link for choosing your password. Then, in this order:

1. **Companies**: add your companies with their sales tax rate and the amount above which an order is needed.
2. **People**: invite your colleagues. Two finance controllers are needed, because nobody publishes rules they wrote themselves. Somebody with two roles that do not go together is pointed out.
3. **Connections**: your ERP and the mailbox for invoices, see below.
4. **Approval rules**: written by one finance controller, published by the other.
5. **Settings**: enter the address for privacy questions. Read the pages about [privacy, terms of use and cookies](#what-people-read-about-privacy) before you invite people.
6. Send yourself an invoice and follow it.

People who approve on the way can put it on the home screen of their phone: open it in the browser, then choose Add to Home Screen. It opens like an app, and there is nothing to install or to update.

To look around first, run `docker compose exec api node dist/cli.js demo` in an empty installation. It adds an invented group of companies with 22 invoices. Start with a new database afterwards.

## Connect Business Central

An administrator of Microsoft Entra and one of Business Central do this once. Try it in a sandbox first.

1. In [Microsoft Entra](https://entra.microsoft.com), open App registrations and register "Apex AP" for this directory only, without a redirect address.
2. Under Certificates & secrets, make a client secret. Note the day it ends: posting stops on that day.
3. Under API permissions, add Dynamics 365 Business Central, Application permissions, `API.ReadWrite.All`, and grant admin consent.
4. In Business Central, open "Microsoft Entra applications", add the client ID, set State to Enabled, and give it the permission sets `D365 BASIC` and `D365 PURCH DOC, POST` for your companies.
5. In each company, keep "Ext. Doc. No. Mandatory" on, and exclude these invoices from approval workflows of Business Central. They are approved already.
6. In Apex AP, open Connections, connect the ERP, test it, and choose for each company which one it is over there. When the accounts have arrived, choose the ones for sales tax and for freight.

Suppliers, accounts, cost centers and open orders are fetched every 15 minutes. How sales tax is booked, and what to check before going live, is in [packages/business-central](../packages/business-central/README.md).

**Another ERP** connects through the [public API](api.md): it sends its suppliers, accounts and orders, and fetches what was approved.

## The mailbox for invoices

Give suppliers one address, such as `invoices@yourcompany.com`. Use a mailbox that nobody uses for anything else. Mails stay there, marked as read.

**Microsoft 365**

1. Register another app in Microsoft Entra, as above, with the Application permission `IMAP.AccessAsApp` of Office 365 Exchange Online, and grant admin consent.
2. In Exchange Online PowerShell, let it into this one mailbox. The object ID is the one under Enterprise applications, not the one under App registrations.

   ```powershell
   New-ServicePrincipal -AppId <application id> -ObjectId <object id>
   Add-MailboxPermission -Identity invoices@yourcompany.com -User <object id> -AccessRights FullAccess
   ```
3. In Apex AP, open Connections, Mailboxes, and add it.

**Any other mail server** works with IMAP over TLS, a user name and a password.

## Sign in with the company account

Under Settings, Company accounts. Microsoft Entra, any provider of OpenID Connect, and SAML 2.0 work, and the page shows the steps for each. Test it there, sign in with it once yourself, and only then switch passwords off.

If nobody can sign in any more, `./apex admin` makes a new administrator who can use a password.

## Backups

A backup is made every night at 7:00 UTC, which is 2 or 3 in the morning in New York. Set `BACKUP_HOURS=7,19` for two a day. At worst, you lose what was done since the last one.

- It holds the whole database and every page, encrypted with `MASTER_KEY`. Of the database, every night is kept for two weeks, one a week for two months, and one a month for a year. Each page is kept once. Pages of deleted invoices go when the last copy of the database that names them goes.
- **Put it on another computer.** Set `BACKUP_FOLDER` to a mounted network disk. User 1000 has to be able to write there.
- Every Sunday the newest backup is really restored into a database of its own and compared. Settings shows when that last worked, and administrators get a mail when a backup is missing or unusable.
- `./apex backup` and `./apex check` do both right now.

### Bring one back

On a new server, or after `docker compose down -v`, which deletes all data of the installation:

```sh
git clone <this repository> apex-ap && cd apex-ap/deploy
# copy your .env with the same MASTER_KEY here, and point BACKUP_FOLDER to the backups
./apex restore                         # the newest, or: ./apex restore db-2027-01-02T070000
./apex start
```

It refuses to write into a database that is not empty. Practise this once before you go live, and write down how long it took.

## Updates

```sh
git pull
./apex update
```

It makes a backup, builds the new version, changes the database, and restarts. People cannot work for a minute or two. If something is wrong, go back with `git checkout <version before>`, `docker compose down -v`, and `./apex restore`.

## Look after it

| | |
| :--- | :--- |
| `./apex status` | What runs, and whether it is healthy |
| `./apex logs worker` | Reading, mails, and the ERP |
| `https://your-server/api/v1/openapi.json` | Answers when the program works. Watch it, and watch the free space on the disk |
| The logs | One line for each request, as JSON, without names, amounts or secrets. Errors of the proxy can hold network addresses. Each log is overwritten when it has grown to 200 MB |

- **Virus scanner**: take the `#` from `COMPOSE_PROFILES` and `CLAMAV_HOST` in `.env`. It needs 3 GB of memory and fetches new signatures from the internet. Files are refused while it does not answer.
- **Change MASTER_KEY**, for example when somebody who knew it leaves: `./apex rotate-key`. It makes a backup before and after, and the pages in the backup get the new key. Keep the old key in your password manager as long as you keep backups from before: to bring one of them back, write it into `MASTER_KEY_OLD`. If it was interrupted, run it again.
- **A database of your own**: PostgreSQL 18 with two logins, as in [deploy/db/first-start.sh](../deploy/db/first-start.sh). Change the two addresses in `compose.yaml` and take out the service `db`. With point-in-time recovery there, you lose minutes instead of hours at worst.
- **Files in an S3-compatible storage**: fill in the `S3_` lines.

## When it can be reached from the internet

Most companies keep it inside their network or behind a VPN, and then little of this matters. If people open it from everywhere:

- **Administration from your network only.** Set `ADMIN_NETWORKS=10.0.0.0/8,203.0.113.7` in `.env`. Companies, people, connections and settings can then only be changed from there. Invoices and approvals still work from everywhere.
- **Floods of requests.** The program slows down a visitor who asks too often and drops connections that only wait. It cannot stop an attack that fills your line. For that, put the service of your provider or a content delivery network in front, and let the firewall accept only its addresses. Set `TRUSTED_PROXIES` and `PROXIES=2` in `.env`, or every visitor looks like the same one.
- **IPv6.** Docker gives its networks only IPv4 unless you tell it otherwise, and then everybody who comes over IPv6 seems to have the address of Docker itself. Give the name of the server only an IPv4 address (an A record, no AAAA), or turn on IPv6 for the network `front`.
- **The way out.** The server only needs to reach your mail server, your ERP, the company accounts, and the storage and virus scanner if you use them. A firewall that allows nothing else makes stolen access much less useful.
- **Codes.** Require them under Settings, or use company accounts that ask for a second step.

## What people read about privacy

`/privacy`, `/terms` and `/cookies` open without signing in and speak in your name. They describe what the program does. Read them, and compare them with what you do around it: how long you keep logs and backups, which systems you connected, and what your own policies say. If something differs, write it into your own notice for employees and business partners.

Do not add analytics, chat windows or other scripts of third parties, for example in a proxy in front. The security policy of the website blocks them, and the page about cookies would no longer be true.

[docs/legal](legal/data-protection.md) says what is stored, how to answer somebody who asks for their data, and what to do when data got out.

## When something does not work

| You see | Look at |
| :--- | :--- |
| `./apex start` stops at "unhealthy" | `./apex logs api`. Settings that are missing or wrong are named there. |
| No mails arrive | `./apex logs worker`. Check `SMTP_URL`, and that your mail server accepts mails from this server. |
| "This request did not come from Apex AP" | The address in the browser is not `APP_HOST`. |
| A supplier is missing | Connections: when were they last fetched? "Fetch now" does it at once. |
| An invoice is not posted | Exceptions, "ERP export failed". It says what Business Central answered. Apex AP looks for the invoice there first, so sending it again does not post it twice. |
