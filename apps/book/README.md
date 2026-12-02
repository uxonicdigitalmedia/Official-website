# UXONIC Books

## All Books files in this folder

This app now lives at `apps/book/` in the shared UXONIC workspace.

- `web/src/modules/crm/`, `billing/`, `erp/`, `hr/`: actual application modules.
- `marketing/`: public Books pages and their assets, served by the website at `/books/`.
- `integrations/website/admin/`: Books platform management UI, served at `/admin/books.html`.
- `integrations/website/api/books.js`: Books API factory; the website supplies its shared auth/email helpers.
- `docs/marketing/`: marketing page generator and the original plan. Run `npm run generate:marketing` here.
- `supabase/`, `packages/`, `scripts/`: backend, shared code and operations.

For the combined website deployment, see the parent workspace README and `npm run build:website`.


One account · one subscription · one workspace — CRM, Billing, ERP and HR.
`books.uxonicdigital.com` (app) · `admin.uxonicdigital.com` (super admin, Phase 5).

```
web/              React + TypeScript + Vite + Tailwind (the app)
packages/shared/  Zod schemas, permission keys, module keys, Indian states/GST helpers
supabase/
  migrations/     ordered SQL migrations (core_ now; crm_, billing_ later)
  functions/      Edge Functions (Deno) — invite-member
  tests/          database tests: RLS / tenant isolation / roles / plan limits / seed
  seed.sql        development data only (never production)
admin/            super admin app (Phase 5)
docs/PLAN.md      architecture & build plan
```

## Run locally

Requirements: Node 22+, a Supabase project (or the Supabase CLI with Docker for a local stack).

```bash
npm install
cp web/.env.example web/.env.local      # fill in the project URL and ANON key (never the service role key)
npm run dev                             # http://localhost:5173
```

Apply the database to a Supabase project:

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push                    # runs supabase/migrations in order
npx supabase functions deploy invite-member
npx supabase secrets set --env-file supabase/functions/.env   # see supabase/functions/.env.example
```

In the Supabase dashboard → Authentication → URL configuration, set the Site URL to the app URL and add
`<app-url>/auth/callback` to the redirect URLs.

## Reminders (tasks & follow-ups)

`task-reminders` must run every 5 minutes. After deploying it (`npx supabase functions deploy task-reminders`)
and setting `CRON_SECRET`, create a schedule in the Supabase dashboard → Integrations → Cron:
HTTP POST to `https://<ref>.supabase.co/functions/v1/task-reminders` with header `x-cron-secret: <CRON_SECRET>`,
schedule `*/5 * * * *`.

## Billing daily job and customer links

- Deploy `billing-document`, `billing-share` and `billing-daily` (`npx supabase functions deploy <name>`).
- Schedule `billing-daily` once a day (e.g. `30 0 * * *` = 6:00 am IST) the same way as `task-reminders`
  (POST with `x-cron-secret`). It marks overdue invoices, expires old quotations and — for workspaces that
  switched on automatic reminders — emails overdue customers with the PDF attached.
- Customer links look like `<app-url>/d/<token>`; the page shows the PDF from `billing-share`.
- PDFs use the Hind font (Indian Type Foundry, SIL Open Font License — `supabase/functions/_shared/fonts/OFL.txt`) so ₹ renders.

## Checks

```bash
npm run check          # typecheck + lint + unit tests + build
npm run test:db        # database security tests — needs TEST_DATABASE_URL (a disposable local Postgres superuser)
npm run smoke -w web   # UI smoke test of the built app (after a build with VITE_SUPABASE_URL=https://smoke-test.supabase.co)
```

`test:db` creates a throwaway database, loads a small stand-in for Supabase's `auth`/`storage` schemas
(`supabase/tests/supabase_stub.sql`), applies every migration and runs queries as the real `anon` /
`authenticated` roles with JWT claims — the same way PostgREST does.

## Rules

- The browser only ever has the anon key. Tenant isolation is Row Level Security; UI permission checks are convenience only.
- Every schema change is a migration in `supabase/migrations`. No dashboard edits.
- Colours live only in `web/src/styles/tokens.css`. UI text lives only in `web/src/locales/en.json` (Tamil: add `ta.json`).
