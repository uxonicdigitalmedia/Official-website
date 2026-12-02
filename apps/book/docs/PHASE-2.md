# Phase 2 — UXONIC CRM: status report

## Complete and working
**Database** (`20261111000100_crm_schema.sql`, module switched to `live`)
- Tables: lead_sources, tags, lead_tags, companies, contacts, leads, pipelines, pipeline_stages, deals, tasks, activities.
- Every workspace automatically gets a 7-stage "Sales pipeline" (New → Contacted → Qualified → Proposal Sent →
  Negotiation → Won / Lost) and 9 lead sources; existing workspaces were backfilled.
- Visibility: contacts and companies are shared in the workspace; leads, deals and tasks are visible to their owner /
  assignee / creator and to roles with `crm.leads.read_all` (managers, admins). The timeline follows its parent's visibility.
- Rules enforced in the database (not just the UI): only `crm.assign` can (re)assign; employees edit only their own
  records; soft delete only via `crm_soft_delete` (managers/admins); Lost needs a reason; won/lost timestamps and stage
  probability are automatic; tasks stamp completion; owners must be members of the same workspace; every reference
  (company, contact, stage, lead, deal) must belong to the same workspace (composite foreign keys).
- Plan gates: contact limit (open leads + contacts ≤ plan), multiple pipelines / custom stages = Business,
  export = Business + `data.export`; read-only workspaces block every CRM write.
- RPCs: `convert_lead` (contact + optional company + deal, history carried over), `import_leads` (up to 2,000 rows,
  duplicate check on phone/email against leads, contacts and the file itself), `export_leads`, `export_contacts`,
  `crm_search`, `crm_overview`, `crm_report`, `crm_process_reminders` (service role only).
- Audit log on leads, contacts and deals. Automatic timeline entries for creation, status changes, reassignment,
  deal stage moves and completed tasks.
- **Security fix found by the new tests:** Postgres grants EXECUTE on every new function to PUBLIC by default, so the
  CRM functions were callable by anyone until fixed. The core migration now revokes this globally, and a permanent test
  fails if any function is ever open to PUBLIC or callable by anonymous users (except `invitation_preview`).

**Edge Function** `task-reminders`: called every 5 minutes by the scheduler (`x-cron-secret`). It creates in-app
notifications and emails each person once per reminder (tasks 30 minutes before due or at `remind_at`; lead follow-ups).

**Web app**
- Leads: search (name/phone/email/company); filters in the URL (status, source, owner, priority, follow-up, created
  dates); sortable columns; pagination; bulk assign / status / delete; call · WhatsApp · email buttons; CSV import with
  column mapping and a sample file; CSV export (plan-gated); lead page with details, tasks, timeline and convert.
- Contacts and companies: lists, and profiles with deals, tasks and timeline. The company profile lists its contacts.
- Pipeline: Kanban with drag and drop (mouse, touch and keyboard), stage counts and values, Won confirmation, Lost
  reason, optimistic move with rollback if the database refuses, and a deal dialog with its own tasks and timeline.
- Tasks: My / Team / Today / Overdue / Upcoming / Done views, reminders, linked to a lead, contact or deal.
- Reports: period picker (including the Indian financial year), conversion, win rate, leads by source and status, won vs
  lost by month, follow-up compliance, team performance (employees see only their own numbers).
- Overview: CRM KPIs, lead funnel, pipeline by stage, leads by source, my open tasks.
- Global search in the top bar ("/" to focus). CRM settings: rename/reorder stages, probabilities, lead sources;
  custom stages and extra pipelines on Business.
- New UI kit pieces: Combobox, Pagination, SortHeader. CRM screens are code-split (loaded only when opened).

## Tests
- Database: 58 tests (core 31, CRM 23, seed 4) covering:
  - visibility per role, workspace isolation and cross-workspace references
  - reassignment, soft delete, Lost reason, plan gates, contact limit and read-only mode
  - conversion, import duplicates and the export gate
  - reminders; search, report and overview visibility; function privileges
- Unit: 14 (formats, errors, i18n keys, CSV parse/mapping/export including spreadsheet-formula protection).
- UI smoke: 44 checks:
  - every screen on desktop, phone and dark mode, with no console errors and no sideways scroll
  - new-lead validation, global search, opening a deal from the pipeline, CSV column mapping
- Typecheck, lint, production build, Edge Functions type-checked with Deno.

## Not done / known gaps
- Not yet run against a real Supabase project (still waiting for staging).
- Reminder emails need the Resend domain verified, `CRON_SECRET` set, and a schedule (see README → Reminders).
- Global search is hidden on phones (the top bar is too narrow); search inside each list works on phones.
- Tags exist in the database but have no UI yet (filter/assign tags). Small follow-up.
- Billing data on contact/company pages arrives in Phase 3.

## Decisions needed
1. Supabase staging project ref + anon key, and the GitHub repo (unchanged from Phase 1).
2. Should employees see *all* contacts and companies (current design, per the master prompt), or only their own?
