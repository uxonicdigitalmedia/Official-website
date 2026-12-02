# Phase 3 — UXONIC Billing: status report

## Complete and working
**Database** (`20261112000100_billing_schema.sql`, module switched to `live`)
- Quotations, invoices and their lines; payments; expense categories and expenses; number sequences.
- **GST:** each line → taxable value after discount; same state as the business → CGST + SGST, otherwise IGST; totals rounded
  to the rupee with a round-off line. The database calculates (triggers); the editor previews with the same rules from
  `packages/shared` — four shared test cases run against both.
- **Numbering:** assigned only when a document is issued: `<prefix>/<financial year>/<0001>` (Indian FY, April–March),
  per workspace and kind, row-locked. A test issues 8 invoices at the same moment and checks there are no duplicates or gaps.
- **Locking:** issued documents can't be edited (only workflow fields move); totals can't be written by clients; issued
  invoices can't be deleted — even by the service role — only voided (number, reason and audit trail kept). Drafts can be deleted.
- **Statuses:** invoices Draft → Sent → Partially paid / Paid / Overdue, or Void; quotations Draft → Sent → Accepted /
  Rejected / Expired → convert to invoice (lines copied, link kept).
- **Payments:**
  - Partial and full payments; cannot exceed the balance or be future-dated.
  - Not allowed on drafts or void invoices; invoices with payments can't be voided.
  - Deleting a payment reopens the invoice.
- **Expenses:**
  - Employees submit, approvers (managers/admins) approve or reject with a reason; approvers' own expenses are approved at once.
  - Receipts in private storage, visible only to the uploader and approvers.
- **Plan gates:** Billing module, quotations / invoices / expenses features, monthly invoice limit, read-only workspaces.
- **Visibility:** managers/admins see all documents; employees create, issue and see only their own.
- **Reports:**
  - Sales and collections by month; outstanding by days overdue (ageing).
  - Output CGST/SGST/IGST and input GST on expenses.
  - Expenses by category; simple profit (taxable sales − approved expenses).
- **Other functions:** customer statement with running balance, billing dashboard numbers, daily job (overdue, quote
  expiry, automatic reminders on a per-workspace interval).
- **Security fix:** the Phase 1 storage rule let every member read every file in the workspace folder; receipts are now private.

**Edge Functions**
- `billing-document`: PDF download, email with PDF attached, payment reminder (all as the signed-in user, so RLS applies).
- `billing-share`: public customer link (`/d/<token>`), issued documents only.
- `billing-daily`: daily scheduler job.
- **PDF:**
  - Your logo (PNG/JPG), GSTIN, bill-to, place of supply, line table that flows onto more pages.
  - CGST/SGST or IGST breakup, round-off, paid / balance due, amount in words (lakh/crore).
  - UPI QR for the balance, notes, terms, "VOID"/"DRAFT" stamps.
  - Embeds the Hind font (Open Font License) so ₹ prints correctly.

**Web app**
- Invoices and quotations: lists with search, status and date filters.
- Document editor:
  - Pick a CRM contact/company and the bill-to and place of supply fill in.
  - Lines with HSN/SAC, unit, discount and GST rate, with a live tax breakup and amount in words.
  - Save draft / save & issue.
- Document page:
  - On-screen copy; issue, record payment, accept/reject, convert to invoice, void, delete draft.
  - Download PDF, email, payment reminder, WhatsApp share, copy customer link; payments list.
- Payments list, expenses (submit with receipt, approve/reject), billing reports, printable customer statement.
- Billing dashboard widget (month invoiced/collected, unpaid, overdue, 12-month chart, overdue list).
- Billing card on CRM contact/company pages; new settings: quotation validity, automatic reminders and their interval.

## Tests
- Database: 85 (core 31, CRM 23, billing 26, seed 5).
- Shared unit: 17 (GST cases, rounding, FY numbering, amount in words, UPI link). Web unit: 14.
- Deno: 3 (PDF builds, long invoices flow onto more pages, the Deno helper copy matches the shared package).
- UI smoke: 58 checks:
  - all Billing screens on desktop and phone
  - live totals, save & issue numbering, payment dialog pre-filled with the balance
- Typecheck, lint, production build; all 5 Edge Functions type-checked.

## Not done / known gaps
- Not yet run against a real Supabase project.
- **GST compliance:** the invoice format follows Indian GST rules but must be reviewed by a chartered accountant before
  anyone relies on it for filing. E-invoicing (IRN/QR from the IRP) and e-way bills are not supported.
- WebP logos are skipped on PDFs (PDF supports PNG/JPG); the settings screen still accepts WebP — a note will be added.
- Credit notes / refunds, multi-currency, TDS and recurring invoices are not in this phase.
- Emails need the Resend domain verified; `billing-daily` needs a schedule.

## Decisions needed
1. Supabase staging project + GitHub repo (unchanged).
2. A CA to review a sample invoice PDF (I can generate samples for each case: same-state, inter-state, with discount).
3. Is the Growth limit of 200 invoices a month right?
