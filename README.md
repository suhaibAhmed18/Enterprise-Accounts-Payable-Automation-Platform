# Apex AP

Invoice control for groups of companies, on their own server. It takes supplier invoices in, reads and checks them, gets them approved, and posts them in the accounting system that is already there.

## Start it on your computer

You need Node 22.12 or newer and pnpm.

```
pnpm install
pnpm dev
```

Then open http://localhost:4620.

| Command | What it does |
| :--- | :--- |
| `pnpm dev` | Starts the website |
| `pnpm test`, `pnpm lint`, `pnpm typecheck` | Checks the code |
| `pnpm build` | Makes the production build |

## Controls

Every control is our own, in `apps/web/src/ui`, and can be seen in all its states at `/controls`. The lint step refuses the ones of the browser.
