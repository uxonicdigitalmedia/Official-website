# Phase 1 — Core platform: status report

## Complete and working
- **Database (migrations 0100–0300):** organisations, memberships, invitations, role permissions, org settings,
  module registry, plans (Starter / Growth / Business seeded), subscriptions (state only), subscription payments,
  webhook events, platform admins/settings, notifications, audit log, support tickets, storage bucket for logos.
- **Security:** RLS on every table; SECURITY DEFINER helpers (`is_org_member`, `org_role`, `has_permission`,
  `org_has_module`, `org_has_feature`, `org_is_writable`); column-level grants; platform tables unwritable from clients;
  audit triggers (secrets stripped); last-admin protection; seat limits (members + pending invites); read-only mode
  for expired/halted/ended-trial/suspended workspaces (reads still work; support stays reachable).
- **RPCs:** `create_organization` (org + admin + settings + 14-day Growth trial), `org_access`, `create_invitation`
  (token returned once, only SHA-256 stored), `invitation_preview`, `accept_invitation` (must be the invited email),
  `revoke_invitation`, `leave_organization`.
- **Edge Function `invite-member`:** creates the invitation as the calling admin (never service role) and emails it via
  Resend; if email fails the admin still gets a copyable / WhatsApp-shareable link.
- **Web app:** sign up, email confirmation, sign in, forgot/reset password, onboarding (workspace → company profile +
  logo → invite team), invitation accept page, app shell (sidebar from the module registry, workspace switcher,
  notifications bell, light/dark/system theme, user menu, trial / read-only / past-due banners), overview with setup
  checklist, team (roles, deactivate/reactivate, pending invitations, revoke, leave), settings (organisation, billing
  defaults, subscription with usage and plans, profile, security), help & support tickets, "coming soon" pages for
  CRM / Billing / ERP / HR, mobile layout, i18n for every string, Indian formats.
- **Tests:** 33 database tests (tenant isolation on every org table, roles, invitations, limits, read-only, audit,
  storage, seed); 17 unit tests (formats, error mapping, open-redirect guard, every i18n key present, schemas);
  22 UI smoke checks (all screens, desktop + phone + dark, no console errors, no sideways scroll); typecheck; lint;
  production build; Edge Function type-checked with Deno.

## Not done yet / known gaps
- Not yet run against a real Supabase project — needs your staging project (see "Decisions").
- Upgrading/paying is Phase 4 (Razorpay); the subscription page says so honestly.
- Global search, Combobox, DatePicker, Pagination and charts arrive with CRM (Phase 2), where they are first needed.
- Data export and account deletion: designed, built in Phase 6.
- Super admin app: Phase 5.

## Decisions needed
1. Create Supabase projects **suite-staging** and **suite-prod** (Mumbai region) and share the staging
   project ref + anon key (never the service role key in chat).
2. Create GitHub repo **uxonicdigitalmedia/uxonic-business-suite** (private) so this code can be pushed.
3. Resend: verify `uxonicdigital.com` (SPF, DKIM, DMARC) and confirm the sender `no-reply@uxonicdigital.com`.
4. Confirm the Growth invoice limit (assumed 200/month) and that `info@uxonicdigital.com` exists.
