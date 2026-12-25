# ScopeLock

Helps contractors get paid for extra work. It keeps the agreed scope, checks new requests against it, turns extras
into change orders the customer approves by name, and puts only approved work on the invoice.

Built first for residential painters in Canada. Status: **working and hosted for trial use. No real customers yet.**

## Run it

You need Node 22+ and PostgreSQL 16.

1. Create the owner role and database, as a PostgreSQL superuser:

   ```sql
   create role scopelock_owner login createrole password 'choose-one';
   create database scopelock_dev owner scopelock_owner;
   ```

2. Copy `.env.example` to `.env`. Fill in both database addresses and `APP_SECRET`.
3. Run:

   ```bash
   npm install
   npm run db:migrate
   npm run dev
   ```

Open http://localhost:3000 and choose "Look around a demo" for a workspace full of invented records, labelled as a demo
and removed after 24 hours.

To host it on Render, use `render.yaml`. It creates the web service and database and makes up the passwords. `scripts/host.mts` applies
migrations, keeps the owner login away from the web server, and runs the daily clean-up. **On the free plans the app sleeps when idle and
the database is deleted after 30 days, with no backups.** Use paid plans before keeping real records.

Anywhere else: `npm run build`, `npm run db:migrate`, then `npm start`.

## What needs an account or key

Nothing below is connected. The app works without it, and says so on Settings, Connections.

| For | Set | Without it |
|---|---|---|
| Claude: photo and PDF reading, better handling of unusual wording | `ANTHROPIC_API_KEY` | Built-in checker, estimator and assistant answer. Photos are stored, not read. |
| Password reset by email | `RESEND_API_KEY`, `EMAIL_FROM` | A forgotten password can be reset only with a recovery code, made beforehand under Settings, Login. |
| Daily clean-up of demos and old sessions | `CRON_SECRET`, plus a scheduler that calls `POST /api/cron` with `Authorization: Bearer <secret>` | Expired demos stay in the database. |
| Live supplier prices | **Not built** | Prices are typed or imported from a supplier's CSV list, and show their source and date. |
| Card payments, QuickBooks, Google or Outlook calendar, sending texts | **Not built** | Payments are recorded by hand. Invoices export as a spreadsheet. Messages open in the contractor's own app. |

The default Claude model requires Anthropic to keep requests for 30 days. If you have a zero-retention agreement, set
`ANTHROPIC_MODEL` to a model that allows it, and correct the privacy page.

## Before real customers

- Host it over **https** with `APP_URL` set to the public address. Login cookies are marked secure only then.
- Put it behind a proxy that sets `X-Forwarded-For`. Rate limits and approval records use the last address in it,
  or the header named in `CLIENT_IP_HEADER` if the host always sets one itself.
- Generate a new `APP_SECRET` and database passwords. Changing `APP_SECRET` later breaks every customer link.
- Give the web server `DATABASE_URL` only, never `MIGRATION_DATABASE_URL`. The restricted role is what isolates accounts.
- Have a lawyer review the default terms, approval wording and privacy page. Fill in who operates the service.
- Set up backups (below) and restore one.
- Run `npm run eval:claude` if you connect Claude. It costs about 127 API calls.

## Backups

Photos live in the database, so one dump holds everything.

```bash
pg_dump "$MIGRATION_DATABASE_URL" -Fc -f scopelock.dump
```

```bash
pg_restore --no-owner -d "$NEW_DATABASE_URL" scopelock.dump
```

This was tested during the build: row counts, access rules and account isolation matched after a restore. The
`scopelock_app` role must exist on the new server before restoring. Keep daily dumps away from the server, encrypted,
and delete them on a schedule: a deleted account stays in old dumps until then.

## How it's put together

| Where | What |
|---|---|
| `src/services` | The rules of the business: jobs, documents, requests, links, exports, alerts, assistant |
| `src/lib/scope` | Request checker and estimator. `packs.ts` is where another trade is added. See `docs/scope-engine.md` |
| `src/lib/money.ts` | All arithmetic, in whole cents |
| `src/lib/plans.ts` | Plan prices and limits. `BILLING_ENFORCED=true` turns limits on |
| `src/app/app`, `src/app/p` | Contractor screens, and the customer's private page |
| `drizzle/0001_security.sql` | Access rules, record locking and history protection, enforced by the database |

Three rules worth knowing before changing anything:

- **Each account is isolated in the database.** Every query runs inside a transaction that names the business. A forgotten
  filter returns nothing, not someone else's data. Customer links are narrower still: one job, no costs or private notes.
- **Sent documents can't change.** A revision is a new version and needs a new approval. Approvals and history can't be edited or deleted
  by the app, except when a whole account is deleted.
- **Every price says where it came from.** `src/lib/price-basis.ts` records it on the line, privately: a supplier's dated price, your own rate, your finished
  jobs, or a placeholder. Only finished jobs with recorded costs count as history (`src/services/learning.ts`).
- **AI never sets a price, decides, or sends.** It suggests hours and classes with the agreement line it relied on.

## Tests

```bash
npm test
```

```bash
npm run build && npx playwright install chromium && npm run e2e
```

`npm test` covers money, scope detection, isolation, the full workflow and AI failure, on a database whose name ends in `_test`.
`npm run e2e` drives a real browser against the production build: the full workflow at desktop and phone size, tampered and switched-off
links, old versions, lost connection, Claude failing, and accessibility on every screen. Create `scopelock_test` and
`scopelock_e2e_test`, both owned by `scopelock_owner`. Different passwords go in `TEST_DATABASE_URL`, `TEST_MIGRATION_DATABASE_URL`,
`E2E_DATABASE_URL` and `E2E_MIGRATION_DATABASE_URL`.

## Known limits

- One login per business. Crew can be scheduled but can't sign in.
- The checker knows painting, in English. Expect it to miss or misjudge about 1 message in 8. The contractor always decides.
- The quote drafter is right on about 7 descriptions in 8, measured on 16 it hadn't seen. Check rooms and sizes before sending.
- Accuracy was measured on messages written for this project, not real ones.
- Claude has only been tested against a stand-in, never the live service.
- Customers aren't notified of replies or updates on their page. The contractor sends the link.
- Photos sit in PostgreSQL. Move them to object storage before heavy use.
- Price lists import from CSV only, up to 800 KB and 5,000 products. Excel files have to be saved as CSV first.
- Suggestions from past jobs need three finished jobs of the same kind with recorded costs, and are only as good as those records.
- HEIC photos are stored but most browsers can't show them.
- Speech uses the browser's own service. It isn't in every browser.
- Tax defaults are starting points. Quebec's rate is applied as two separate taxes on the same amount.
- `npm audit` lists 4 moderate issues in `drizzle-kit`, a developer tool that isn't part of the running app.
