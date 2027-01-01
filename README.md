# Apex AP

Invoice control for groups of companies, on their own server. It takes supplier invoices in, reads and checks them, gets them approved, and posts them in the accounting system that is already there. It never pays anybody.

- **To install it**: [docs/install.md](docs/install.md)
- **To connect another system**: [docs/api.md](docs/api.md)
- **How it is built, and why**: [docs/design.md](docs/design.md)
- **Privacy, risks, and drafts for selling it**: [docs/legal](docs/legal/risks.md). `node scripts/ready-to-sell.mjs` lists what the seller still has to fill in.

## Work on it

You need Node 24, pnpm, and PostgreSQL 18 with its programs (`initdb`, `pg_ctl`, `psql`, `pg_dump`) on the path. The database it uses is its own, in `.local`.

```sh
pnpm install
pnpm -r build
node apps/api/scripts/local-db.mjs                              # starts a database and makes .env
cd apps/api
node --env-file=../../.env dist/cli.js migrate
node --env-file=../../.env dist/cli.js demo                     # an invented group of companies, and a password for them
node --env-file=../../.env dist/main.js                         # the API and the background work, on port 4630
```

In another window, `pnpm dev` starts the website on http://localhost:4620.

| Folder | |
| :--- | :--- |
| `apps/web` | The website (Next.js). Every control is our own, in `src/ui`. They can be seen in all states at `/controls` |
| `apps/api` | The API and the background work (NestJS), the database, backups, and the command line |
| `packages/shared` | What both need: who may do what, the checks, the approval rules, amounts, and the words of explanations |
| `packages/reading` | Reads PDFs and scans, without sending them anywhere |
| `packages/business-central` | The connection to Microsoft Dynamics 365 Business Central, and a copy of it for tests |
| `deploy` | The installation with Docker Compose |

`pnpm -r test`, `pnpm -r lint` and `pnpm -r typecheck` check everything. The tests of the API use a real PostgreSQL. `deploy/try.sh` installs the whole product in containers, backs it up, destroys it, and brings it back. `apps/api/scripts/load-test.mjs` measures it with half a million invoices.
