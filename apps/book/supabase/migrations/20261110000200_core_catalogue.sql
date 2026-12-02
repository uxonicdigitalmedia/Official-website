-- =====================================================================
-- Catalogue data required in every environment (not dev seed data).
-- All values are editable later from the super admin panel.
-- =====================================================================

-- Modules start as coming_soon and are switched to live by the migration
-- that ships each module (CRM → Phase 2, Billing → Phase 3).
insert into public.modules (key, name, description, status, sort_order) values
  ('crm',     'UXONIC CRM',     'Leads, customers, pipeline, tasks and team',    'coming_soon', 10),
  ('billing', 'UXONIC Billing', 'Quotations, invoices, payments and expenses',   'coming_soon', 20),
  ('erp',     'UXONIC ERP',     'Products, stock, purchases and operations',     'coming_soon', 30),
  ('hr',      'UXONIC HR',      'Employees, attendance and leave',               'coming_soon', 40)
on conflict (key) do nothing;

-- Prices in paise, excluding GST. Yearly = 10 × monthly.
-- ASSUMPTION: invoice limits (Starter 0, Growth 200/month, Business unlimited) — confirm.
insert into public.plans (code, name, price_monthly_paise, price_yearly_paise, max_users, max_contacts,
                          max_invoices_per_month, modules, features, sort_order) values
  ('starter',  'Starter',  39900,  399000,  1,   500,    0,    array['crm'],
   '{"tasks":true,"reminders":true,"basic_reports":true}', 10),
  ('growth',   'Growth',   79900,  799000,  5,   5000,   200,  array['crm','billing'],
   '{"tasks":true,"reminders":true,"basic_reports":true,"quotations":true,"invoices":true,"expenses":true,
     "team_assignment":true,"advanced_reports":true}', 20),
  ('business', 'Business', 149900, 1499000, 15,  20000,  null, array['crm','billing'],
   '{"tasks":true,"reminders":true,"basic_reports":true,"quotations":true,"invoices":true,"expenses":true,
     "team_assignment":true,"advanced_reports":true,"multi_pipeline":true,"advanced_permissions":true,
     "export":true,"analytics":true,"priority_support":true,"custom_branding":true}', 30)
on conflict (code) do nothing;

insert into public.platform_settings (key, value) values
  ('trial_days', '14'),
  ('trial_plan', '"growth"'),
  ('maintenance_message', 'null')
on conflict (key) do nothing;

-- Default role → permission mapping (org_id null). Keep in sync with
-- packages/shared/src/permissions.ts — a database test enforces it.
insert into public.role_permissions (org_id, role, permission)
select null, r.role::public.org_role, r.permission
from (values
  -- everyone
  ('admin','crm.records.create'), ('manager','crm.records.create'), ('employee','crm.records.create'),
  ('admin','billing.documents.create'), ('manager','billing.documents.create'), ('employee','billing.documents.create'),
  ('admin','billing.expenses.submit'), ('manager','billing.expenses.submit'), ('employee','billing.expenses.submit'),
  -- managers and admins
  ('admin','crm.leads.read_all'),       ('manager','crm.leads.read_all'),
  ('admin','crm.leads.update_any'),     ('manager','crm.leads.update_any'),
  ('admin','crm.leads.delete'),         ('manager','crm.leads.delete'),
  ('admin','crm.assign'),               ('manager','crm.assign'),
  ('admin','crm.pipeline.manage'),      ('manager','crm.pipeline.manage'),
  ('admin','crm.import'),               ('manager','crm.import'),
  ('admin','billing.documents.manage'), ('manager','billing.documents.manage'),
  ('admin','billing.invoices.void'),    ('manager','billing.invoices.void'),
  ('admin','billing.payments.record'),  ('manager','billing.payments.record'),
  ('admin','billing.expenses.approve'), ('manager','billing.expenses.approve'),
  ('admin','reports.view_team'),        ('manager','reports.view_team'),
  ('admin','data.export'),              ('manager','data.export'),
  -- admins only
  ('admin','team.manage'),
  ('admin','org.settings.manage'),
  ('admin','org.billing.manage'),
  ('admin','billing.settings.manage'),
  ('admin','audit.view')
) as r(role, permission)
on conflict do nothing;
