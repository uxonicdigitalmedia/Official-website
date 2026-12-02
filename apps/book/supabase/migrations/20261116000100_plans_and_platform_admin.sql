-- =====================================================================
-- Phase 6: how UXONIC sells Books, and the owner's control panel.
--
--  * Plans come in two kinds:
--      suite → "UXONIC Books" (every app in one workspace)
--      app   → one app on its own (UXONIC CRM, Billing, ERP or HR)
--    A workspace only ever sees the apps on its plan.
--  * Sign-up can start the trial on a chosen plan (from the landing pages).
--  * Billing on its own still needs customers, so contacts and companies are
--    available with either CRM or Billing.
--  * Staff limit per plan for UXONIC HR (plans.max_employees).
--  * Manual payments (UPI / bank / cash) until Razorpay is switched on. A
--    manual subscription stops being writable when its paid period ends.
--  * platform_* functions: the UXONIC owner's panel (website admin →
--    UXONIC Books). Only users in platform_admins can call them.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Plans
-- ---------------------------------------------------------------------
alter table public.plans
  add column kind          text not null default 'suite' check (kind in ('suite', 'app')),
  add column tagline       text check (tagline is null or char_length(tagline) <= 160),
  add column max_employees int  check (max_employees is null or max_employees >= 0); -- null = unlimited

-- Prices match uxonicdigital.com/books (paise, excluding GST; yearly = 10 months).
-- All of this is editable from the owner's panel afterwards.
update public.plans set
  name = 'Books Starter', kind = 'suite', tagline = 'For owners and very small teams who want everything in one place.',
  price_monthly_paise = 59900, price_yearly_paise = 599000, max_users = 2, max_contacts = 1000,
  max_invoices_per_month = null, max_employees = 10, modules = array['crm', 'billing', 'erp', 'hr'],
  features = '{"tasks":true,"reminders":true,"basic_reports":true,"quotations":true,"invoices":true}'
where code = 'starter';

update public.plans set
  name = 'Books Growth', kind = 'suite', tagline = 'For growing teams that sell, bill and manage stock together.',
  price_monthly_paise = 99900, price_yearly_paise = 999000, max_users = 5, max_contacts = 5000,
  max_invoices_per_month = null, max_employees = 50, modules = array['crm', 'billing', 'erp', 'hr']
where code = 'growth';

update public.plans set
  name = 'Books Business', kind = 'suite', tagline = 'For companies with several teams, branches and pipelines.',
  price_monthly_paise = 199900, price_yearly_paise = 1999000, max_users = 15, max_contacts = 20000,
  max_invoices_per_month = null, max_employees = null, modules = array['crm', 'billing', 'erp', 'hr']
where code = 'business';

insert into public.plans (code, name, kind, tagline, price_monthly_paise, price_yearly_paise, max_users, max_contacts,
                          max_invoices_per_month, max_employees, modules, features, sort_order) values
  ('crm_app',     'UXONIC CRM',     'app', 'Leads, pipeline, follow-ups and tasks.',
   29900, 299000, 2, 1000, null, null, array['crm'],
   '{"tasks":true,"reminders":true,"basic_reports":true}', 110),
  ('billing_app', 'UXONIC Billing', 'app', 'GST invoices, quotations, payments and expenses.',
   29900, 299000, 2, 1000, null, null, array['billing'],
   '{"basic_reports":true,"quotations":true,"invoices":true,"expenses":true}', 120),
  ('erp_app',     'UXONIC ERP',     'app', 'Products, stock in every godown, suppliers and purchases.',
   39900, 399000, 2, 1000, null, null, array['erp'],
   '{"basic_reports":true}', 130),
  ('hr_app',      'UXONIC HR',      'app', 'Employees, attendance from the phone, and leave.',
   29900, 299000, 2, 1000, null, 10, array['hr'],
   '{"basic_reports":true}', 140)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- Manual payments (Razorpay payments keep using rzp_payment_id)
-- ---------------------------------------------------------------------
alter table public.subscription_payments
  add column method      text not null default 'razorpay' check (method in ('razorpay', 'upi', 'bank', 'cash', 'cheque', 'other')),
  add column cycle       public.billing_cycle,
  add column reference   text check (reference is null or char_length(reference) <= 120),
  add column note        text check (note is null or char_length(note) <= 500),
  add column recorded_by uuid references auth.users (id) on delete set null;
create index subscription_payments_paid_idx on public.subscription_payments (coalesce(paid_at, created_at));

-- ---------------------------------------------------------------------
-- Writable: a manually paid period ends on its own (Razorpay subscriptions
-- are moved to past_due / halted by webhooks instead). Active with no end
-- date = complimentary.
-- ---------------------------------------------------------------------
create or replace function public.org_is_writable(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organizations o join subscriptions s on s.org_id = o.id
    where o.id = p_org
      and o.status = 'active'
      and o.deletion_requested_at is null
      and (
        (s.status in ('active', 'past_due')
          and (s.rzp_subscription_id is not null or s.current_period_end is null or s.current_period_end > now()))
        or (s.status = 'trialing'  and s.trial_ends_at      > now())
        or (s.status = 'cancelled' and s.current_period_end > now())
      )
  );
$$;

-- What the app shows: plan kind (Books or a single app), staff limit, manual billing.
create or replace function public.org_access(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_role public.org_role := public.org_role(p_org);
  v jsonb;
begin
  if v_role is null then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  select jsonb_build_object(
    'org_id', o.id,
    'role', v_role,
    'org_status', o.status,
    'writable', public.org_is_writable(o.id),
    'subscription', jsonb_build_object(
      'status', s.status, 'plan_code', s.plan_code, 'plan_name', p.name, 'plan_kind', p.kind, 'cycle', s.cycle,
      'trial_ends_at', s.trial_ends_at, 'current_period_end', s.current_period_end,
      'cancel_at_period_end', s.cancel_at_period_end, 'manual', s.rzp_subscription_id is null),
    'modules', coalesce((select jsonb_agg(m.key order by m.sort_order) from modules m
                         where m.status = 'live' and m.key = any (p.modules) and o.status = 'active'), '[]'::jsonb),
    'features', p.features,
    'limits', jsonb_build_object('max_users', p.max_users, 'max_contacts', p.max_contacts,
                                 'max_invoices_per_month', p.max_invoices_per_month, 'max_employees', p.max_employees),
    'usage', jsonb_build_object('seats', public.org_seats_used(o.id)),
    'permissions', coalesce((
      select jsonb_agg(distinct rp.permission order by rp.permission) from role_permissions rp
      where rp.role = v_role and public.role_has_permission(o.id, v_role, rp.permission)), '[]'::jsonb)
  ) into v
  from organizations o
  join subscriptions s on s.org_id = o.id
  join plans p on p.code = s.plan_code
  where o.id = p_org;
  return v;
end $$;

-- ---------------------------------------------------------------------
-- Sign-up on a chosen plan. An unknown or inactive plan falls back to the
-- default trial plan (landing page links may be older than a plan change).
-- ---------------------------------------------------------------------
drop function public.create_organization(text, text, text, text, text);
create function public.create_organization(
  p_name       text,
  p_phone      text default null,
  p_state_code text default null,
  p_gstin      text default null,
  p_timezone   text default 'Asia/Kolkata',
  p_plan       text default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid  uuid := auth.uid();
  v_org  uuid;
  v_slug text;
  v_days int  := coalesce((select (value #>> '{}')::int from platform_settings where key = 'trial_days'), 14);
  v_plan text := coalesce((select value #>> '{}' from platform_settings where key = 'trial_plan'), 'growth');
begin
  if v_uid is null then
    raise exception using message = 'not_authenticated', errcode = '28000';
  end if;
  if (select count(*) from organizations where created_by = v_uid) >= 5 then
    raise exception using message = 'workspace_limit_reached', errcode = 'P0001';
  end if;
  if p_timezone is null or not exists (select 1 from pg_timezone_names where name = p_timezone) then
    raise exception using message = 'invalid_timezone', errcode = '22023';
  end if;
  if p_plan is not null and exists (select 1 from plans where code = p_plan and is_active) then
    v_plan := p_plan;
  end if;

  v_slug := public.unique_org_slug(p_name);
  insert into organizations (name, slug, phone, state_code, gstin, timezone, created_by)
  values (btrim(p_name), v_slug, nullif(btrim(p_phone), ''), nullif(p_state_code, ''),
          nullif(upper(btrim(p_gstin)), ''), p_timezone, v_uid)
  returning id into v_org;

  insert into memberships (org_id, user_id, role, status) values (v_org, v_uid, 'admin', 'active');
  insert into org_settings (org_id) values (v_org);
  insert into subscriptions (org_id, plan_code, status, trial_ends_at)
  values (v_org, v_plan, 'trialing', now() + make_interval(days => v_days));

  return jsonb_build_object('id', v_org, 'slug', v_slug, 'plan', v_plan);
end $$;

-- ---------------------------------------------------------------------
-- Customers (contacts + companies) belong to CRM and Billing alike.
-- ---------------------------------------------------------------------
create or replace function public.customers_enabled(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.org_has_module(p_org, 'crm') or public.org_has_module(p_org, 'billing');
$$;

create or replace function public.customers_can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_member(p_org) and public.customers_enabled(p_org) and public.org_is_writable(p_org);
$$;

drop policy companies_read   on public.companies;
drop policy companies_insert on public.companies;
drop policy companies_update on public.companies;
drop policy contacts_read    on public.contacts;
drop policy contacts_insert  on public.contacts;
drop policy contacts_update  on public.contacts;

create policy companies_read on public.companies for select to authenticated
  using (public.is_org_member(org_id) and public.customers_enabled(org_id) and deleted_at is null);
create policy companies_insert on public.companies for insert to authenticated
  with check (public.customers_can_write(org_id) and public.has_permission(org_id, 'crm.records.create') and created_by = auth.uid()
              and deleted_at is null and (owner_id is null or owner_id = auth.uid() or public.has_permission(org_id, 'crm.assign')));
create policy companies_update on public.companies for update to authenticated
  using (public.customers_can_write(org_id) and deleted_at is null
         and (public.has_permission(org_id, 'crm.leads.update_any') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.customers_can_write(org_id) and deleted_at is null);

create policy contacts_read on public.contacts for select to authenticated
  using (public.is_org_member(org_id) and public.customers_enabled(org_id) and deleted_at is null);
create policy contacts_insert on public.contacts for insert to authenticated
  with check (public.customers_can_write(org_id) and public.has_permission(org_id, 'crm.records.create') and created_by = auth.uid()
              and deleted_at is null and (owner_id is null or owner_id = auth.uid() or public.has_permission(org_id, 'crm.assign')));
create policy contacts_update on public.contacts for update to authenticated
  using (public.customers_can_write(org_id) and deleted_at is null
         and (public.has_permission(org_id, 'crm.leads.update_any') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.customers_can_write(org_id) and deleted_at is null);

create or replace function public.crm_soft_delete(p_table text, p_ids uuid[]) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v_org uuid; v_orgs int; n int;
begin
  if p_table not in ('leads', 'contacts', 'companies', 'deals', 'tasks') then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then return 0; end if;
  execute format('select count(distinct org_id), min(org_id::text)::uuid from public.%I where id = any($1)', p_table)
    into v_orgs, v_org using p_ids;
  if v_orgs = 0 then return 0; end if;
  if v_orgs > 1 then
    raise exception using message = 'invalid_input', errcode = '22023';  -- ids from different workspaces
  end if;
  if not ((case when p_table in ('contacts', 'companies') then public.customers_can_write(v_org) else public.crm_can_write(v_org) end)
          and public.has_permission(v_org, 'crm.leads.delete')) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  execute format('update public.%I set deleted_at = now() where id = any($1) and org_id = $2 and deleted_at is null', p_table)
    using p_ids, v_org;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- UXONIC HR: staff limit per plan (active employees).
-- ---------------------------------------------------------------------
create or replace function public.hr_employee_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_max int;
begin
  if new.is_active and (tg_op = 'INSERT' or not old.is_active) then
    select p.max_employees into v_max from subscriptions s join plans p on p.code = s.plan_code where s.org_id = new.org_id;
    if v_max is not null
       and (select count(*) from employees where org_id = new.org_id and is_active and id <> new.id) >= v_max then
      raise exception using message = 'employee_limit_reached', errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
-- Runs after employees_check (alphabetical), so a filled exit date has already made the row inactive.
create trigger employees_limit before insert or update of is_active, exit_date on public.employees
  for each row execute function public.hr_employee_limit();

-- =====================================================================
-- Owner's panel (platform admins only)
-- =====================================================================
create or replace function public.platform_guard() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_platform_admin() then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
end $$;

-- Safe for anyone signed in: tells the panel whether to show data or "no access".
create or replace function public.platform_whoami() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('is_admin', public.is_platform_admin(),
                            'email', (select email from auth.users where id = auth.uid()));
$$;

-- Where a workspace stands, in one word (for lists and filters).
create or replace function public.platform_state(o public.organizations, s public.subscriptions) returns text
language sql stable set search_path = public as $$
  select case
    when o.status = 'suspended' then 'suspended'
    when s.status = 'trialing' then case when s.trial_ends_at > now() then 'trial' else 'trial_ended' end
    when s.status in ('active', 'past_due') and s.rzp_subscription_id is null
         and s.current_period_end is not null and s.current_period_end <= now() then 'lapsed'
    when s.status = 'active' and s.current_period_end is null then 'complimentary'
    else s.status::text
  end;
$$;

-- Monthly value of one subscription in paise (yearly ÷ 12); 0 unless it is paid and running.
create or replace function public.platform_mrr(s public.subscriptions, p public.plans) returns bigint
language sql stable set search_path = public as $$
  select case
    when (s.status in ('active', 'past_due') and s.current_period_end is not null
          and (s.rzp_subscription_id is not null or s.current_period_end > now()))
      or (s.status = 'cancelled' and s.current_period_end > now())
    then case s.cycle when 'yearly' then round(p.price_yearly_paise / 12.0) else p.price_monthly_paise end
    else 0 end::bigint;
$$;

create or replace function public.platform_overview() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb;
  v_month date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
begin
  perform public.platform_guard();
  with subs as (
    select o.id, o.name, o.slug, o.created_at, s.plan_code, p.name as plan_name, p.kind, s.status, s.cycle,
           s.trial_ends_at, s.current_period_end, public.platform_state(o, s) as state, public.platform_mrr(s, p) as mrr
    from organizations o join subscriptions s on s.org_id = o.id join plans p on p.code = s.plan_code
  ), pay as (
    select amount_paise, (coalesce(paid_at, created_at) at time zone 'Asia/Kolkata')::date as day
    from subscription_payments where status = 'captured'
  )
  select jsonb_build_object(
    'workspaces', (select count(*) from subs),
    'users', (select count(*) from profiles),
    'new_this_month', (select count(*) from subs where (created_at at time zone 'Asia/Kolkata')::date >= v_month),
    'paying', (select count(*) from subs where mrr > 0),
    'mrr_paise', (select coalesce(sum(mrr), 0) from subs),
    'states', (select coalesce(jsonb_object_agg(state, n), '{}'::jsonb) from (select state, count(*) n from subs group by state) x),
    'revenue', jsonb_build_object(
      'this_month', (select coalesce(sum(amount_paise), 0) from pay where day >= v_month),
      'last_month', (select coalesce(sum(amount_paise), 0) from pay where day >= (v_month - interval '1 month')::date and day < v_month),
      'this_year',  (select coalesce(sum(amount_paise), 0) from pay
                     where day >= make_date(extract(year from v_month)::int - case when extract(month from v_month) < 4 then 1 else 0 end, 4, 1)),
      'total',      (select coalesce(sum(amount_paise), 0) from pay)),
    'months', (select jsonb_agg(jsonb_build_object(
                 'month', to_char(m, 'YYYY-MM'),
                 'revenue', (select coalesce(sum(amount_paise), 0) from pay where day >= m and day < m + interval '1 month'),
                 'signups', (select count(*) from subs where (created_at at time zone 'Asia/Kolkata')::date >= m
                                                        and (created_at at time zone 'Asia/Kolkata')::date < m + interval '1 month'))
                 order by m)
               from generate_series(v_month - interval '11 months', v_month, interval '1 month') m),
    'plans', (select coalesce(jsonb_agg(jsonb_build_object('code', p.code, 'name', p.name, 'kind', p.kind,
                 'workspaces', (select count(*) from subs where plan_code = p.code),
                 'paying', (select count(*) from subs where plan_code = p.code and mrr > 0),
                 'mrr_paise', (select coalesce(sum(mrr), 0) from subs where plan_code = p.code)) order by p.sort_order), '[]'::jsonb)
              from plans p),
    'trials_ending', (select coalesce(jsonb_agg(to_jsonb(x) order by x.trial_ends_at), '[]'::jsonb) from (
                        select id, name, slug, plan_name, trial_ends_at from subs
                        where state = 'trial' and trial_ends_at < now() + interval '7 days') x),
    'renewals_due', (select coalesce(jsonb_agg(to_jsonb(x) order by x.current_period_end), '[]'::jsonb) from (
                        select id, name, slug, plan_name, current_period_end, state from subs
                        where (state in ('active', 'past_due') and current_period_end < now() + interval '7 days') or state = 'lapsed') x),
    'recent', (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb) from (
                 select id, name, slug, plan_name, state, created_at from subs order by created_at desc limit 8) x)
  ) into v;
  return v;
end $$;

create or replace function public.platform_orgs(
  p_search text default null, p_state text default null, p_plan text default null,
  p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.platform_guard();
  with base as (
    select o.id, o.name, o.slug, o.phone, o.email, o.gstin, o.state_code, o.created_at, o.status as org_status,
           pr.email as owner_email, pr.full_name as owner_name,
           s.plan_code, p.name as plan_name, p.kind, s.status, s.cycle, s.trial_ends_at, s.current_period_end,
           public.platform_state(o, s) as state, public.platform_mrr(s, p) as mrr_paise,
           (select count(*) from memberships m where m.org_id = o.id and m.status = 'active') as members,
           (select coalesce(sum(amount_paise), 0) from subscription_payments sp where sp.org_id = o.id and sp.status = 'captured') as paid_paise,
           (select max(coalesce(paid_at, created_at)) from subscription_payments sp where sp.org_id = o.id and sp.status = 'captured') as last_paid_at
    from organizations o
    join subscriptions s on s.org_id = o.id
    join plans p on p.code = s.plan_code
    left join profiles pr on pr.id = o.created_by
  ), f as (
    select * from base
    where (q is null or name ilike '%' || q || '%' or slug ilike '%' || q || '%' or owner_email::text ilike '%' || q || '%'
           or coalesce(phone, '') ilike '%' || q || '%' or coalesce(gstin, '') ilike '%' || q || '%')
      and (p_state is null or p_state = '' or state = p_state)
      and (p_plan is null or p_plan = '' or plan_code = p_plan)
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
               select * from f order by created_at desc
               limit least(greatest(coalesce(p_limit, 25), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) r), '[]'::jsonb)
  ) into v;
  return v;
end $$;

create or replace function public.platform_org(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.platform_guard();
  select jsonb_build_object(
    'org', to_jsonb(o) || jsonb_build_object('state', public.platform_state(o, s)),
    'owner', (select jsonb_build_object('email', email, 'name', full_name, 'phone', phone) from profiles where id = o.created_by),
    'subscription', to_jsonb(s) || jsonb_build_object('plan_name', p.name, 'plan_kind', p.kind,
                      'price_monthly_paise', p.price_monthly_paise, 'price_yearly_paise', p.price_yearly_paise,
                      'mrr_paise', public.platform_mrr(s, p)),
    'members', coalesce((select jsonb_agg(jsonb_build_object('email', pr.email, 'name', pr.full_name, 'role', m.role,
                           'status', m.status, 'joined_at', m.created_at) order by m.created_at)
                         from memberships m left join profiles pr on pr.id = m.user_id where m.org_id = o.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(sp) order by coalesce(sp.paid_at, sp.created_at) desc)
                          from subscription_payments sp where sp.org_id = o.id), '[]'::jsonb),
    'usage', jsonb_build_object(
      'contacts',  (select count(*) from contacts  where org_id = o.id and deleted_at is null),
      'leads',     (select count(*) from leads     where org_id = o.id and deleted_at is null),
      'invoices',  (select count(*) from invoices  where org_id = o.id and status <> 'draft'),
      'products',  (select count(*) from products  where org_id = o.id),
      'employees', (select count(*) from employees where org_id = o.id and is_active))
  ) into v
  from organizations o join subscriptions s on s.org_id = o.id join plans p on p.code = s.plan_code
  where o.id = p_org;
  return v;
end $$;

-- Change a workspace's plan or status by hand (extend a trial, give a free month, move to yearly…).
create or replace function public.platform_update_subscription(
  p_org uuid, p_plan text, p_status text, p_cycle text, p_trial_ends_at timestamptz, p_period_end timestamptz
) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if not exists (select 1 from plans where code = p_plan) then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'plan';
  end if;
  if p_status not in ('trialing', 'active', 'past_due', 'halted', 'cancelled', 'expired') or p_cycle not in ('monthly', 'yearly') then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'status';
  end if;
  if p_status = 'trialing' and p_trial_ends_at is null then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'trial_ends_at';
  end if;
  update subscriptions set
    plan_code = p_plan, status = p_status::public.subscription_status, cycle = p_cycle::public.billing_cycle,
    trial_ends_at = p_trial_ends_at,
    current_period_start = case when p_status = 'active' and current_period_start is null then now() else current_period_start end,
    current_period_end = p_period_end,
    pending_plan_code = null
  where org_id = p_org;
  if not found then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'org';
  end if;
end $$;

-- Record a payment received outside Razorpay; optionally start/extend the paid period.
create or replace function public.platform_record_payment(
  p_org uuid, p_amount_paise int, p_plan text, p_cycle text, p_method text,
  p_reference text default null, p_note text default null, p_paid_at timestamptz default null, p_extend boolean default true
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s public.subscriptions;
  v_id uuid;
  v_start timestamptz;
  v_end timestamptz;
begin
  perform public.platform_guard();
  select * into s from subscriptions where org_id = p_org for update;
  if not found then raise exception using message = 'invalid_input', errcode = '22023', hint = 'org'; end if;
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception using message = 'invalid_input', errcode = '22023', hint = 'amount'; end if;
  if not exists (select 1 from plans where code = p_plan) then raise exception using message = 'invalid_input', errcode = '22023', hint = 'plan'; end if;
  if p_cycle not in ('monthly', 'yearly') then raise exception using message = 'invalid_input', errcode = '22023', hint = 'cycle'; end if;
  if p_method not in ('upi', 'bank', 'cash', 'cheque', 'other') then raise exception using message = 'invalid_input', errcode = '22023', hint = 'method'; end if;
  if p_paid_at > now() + interval '1 day' then raise exception using message = 'payment_in_future', errcode = 'P0001'; end if;

  insert into subscription_payments (org_id, plan_code, amount_paise, status, paid_at, method, cycle, reference, note, recorded_by)
  values (p_org, p_plan, p_amount_paise, 'captured', coalesce(p_paid_at, now()), p_method, p_cycle::public.billing_cycle,
          nullif(btrim(p_reference), ''), nullif(btrim(p_note), ''), auth.uid())
  returning id into v_id;

  if p_extend then
    -- Paying early adds to the end of the current paid period; otherwise the period starts today.
    v_start := case when s.status in ('active', 'past_due', 'cancelled') and s.current_period_end > now()
                    then s.current_period_end else now() end;
    v_end := v_start + case p_cycle when 'yearly' then interval '1 year' else interval '1 month' end;
    update subscriptions set plan_code = p_plan, cycle = p_cycle::public.billing_cycle, status = 'active',
      current_period_start = v_start, current_period_end = v_end, cancel_at_period_end = false, pending_plan_code = null
    where org_id = p_org;
  end if;
  return jsonb_build_object('payment_id', v_id, 'current_period_end', v_end);
end $$;

create or replace function public.platform_set_payment_status(p_payment uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if p_status not in ('captured', 'refunded') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  update subscription_payments set status = p_status where id = p_payment;
end $$;

create or replace function public.platform_set_org_status(p_org uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if p_status not in ('active', 'suspended') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  update organizations set status = p_status::public.org_status where id = p_org;
end $$;

create or replace function public.platform_payments(p_search text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.platform_guard();
  with f as (
    select sp.*, o.name as org_name, o.slug as org_slug, p.name as plan_name
    from subscription_payments sp
    join organizations o on o.id = sp.org_id
    left join plans p on p.code = sp.plan_code
    where q is null or o.name ilike '%' || q || '%' or coalesce(sp.reference, '') ilike '%' || q || '%'
       or coalesce(sp.rzp_payment_id, '') ilike '%' || q || '%'
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'sum_paise', (select coalesce(sum(amount_paise), 0) from f where status = 'captured'),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) order by coalesce(r.paid_at, r.created_at) desc) from (
               select * from f order by coalesce(paid_at, created_at) desc
               limit least(greatest(coalesce(p_limit, 50), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) r), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- Every plan, including retired ones, with how many workspaces use it.
create or replace function public.platform_plans() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.platform_guard();
  select jsonb_build_object(
    'plans', coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object(
               'workspaces', (select count(*) from subscriptions s where s.plan_code = p.code)) order by p.sort_order, p.code), '[]'::jsonb),
    'modules', (select jsonb_agg(jsonb_build_object('key', key, 'name', name, 'status', status) order by sort_order) from modules),
    'settings', jsonb_build_object(
      'trial_days', (select (value #>> '{}')::int from platform_settings where key = 'trial_days'),
      'trial_plan', (select value #>> '{}' from platform_settings where key = 'trial_plan'))
  ) into v
  from plans p;
  return v;
end $$;

create or replace function public.platform_save_plan(p_code text, p jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  v_modules text[];
  v_features jsonb := coalesce(p -> 'features', '{}'::jsonb);
  v_active boolean := coalesce((p ->> 'is_active')::boolean, true);
begin
  perform public.platform_guard();
  if p_code is null or p_code !~ '^[a-z][a-z0-9_]{1,30}$' then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'code';
  end if;
  select array_agg(x order by m.sort_order) into v_modules
  from jsonb_array_elements_text(coalesce(p -> 'modules', '[]'::jsonb)) x join modules m on m.key = x;
  if coalesce(array_length(v_modules, 1), 0) = 0
     or array_length(v_modules, 1) <> jsonb_array_length(coalesce(p -> 'modules', '[]'::jsonb)) then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'modules';
  end if;
  if jsonb_typeof(v_features) <> 'object'
     or exists (select 1 from jsonb_each(v_features) e where jsonb_typeof(e.value) <> 'boolean') then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'features';
  end if;
  if not v_active and p_code = (select value #>> '{}' from platform_settings where key = 'trial_plan') then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'trial_plan';
  end if;

  insert into plans (code, name, kind, tagline, price_monthly_paise, price_yearly_paise, max_users, max_contacts,
                     max_invoices_per_month, max_employees, modules, features, is_active, sort_order)
  values (p_code, btrim(p ->> 'name'), coalesce(p ->> 'kind', 'suite'), nullif(btrim(p ->> 'tagline'), ''),
          (p ->> 'price_monthly_paise')::int, (p ->> 'price_yearly_paise')::int,
          (p ->> 'max_users')::int, (p ->> 'max_contacts')::int,
          (p ->> 'max_invoices_per_month')::int, (p ->> 'max_employees')::int,
          v_modules, v_features, v_active, coalesce((p ->> 'sort_order')::int, 100))
  on conflict (code) do update set
    name = excluded.name, kind = excluded.kind, tagline = excluded.tagline,
    price_monthly_paise = excluded.price_monthly_paise, price_yearly_paise = excluded.price_yearly_paise,
    max_users = excluded.max_users, max_contacts = excluded.max_contacts,
    max_invoices_per_month = excluded.max_invoices_per_month, max_employees = excluded.max_employees,
    modules = excluded.modules, features = excluded.features, is_active = excluded.is_active, sort_order = excluded.sort_order;
exception
  when not_null_violation or check_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception using message = 'invalid_input', errcode = '22023', hint = sqlerrm;
end $$;

create or replace function public.platform_save_settings(p_trial_days int, p_trial_plan text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if p_trial_days is null or p_trial_days not between 1 and 90 then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'trial_days';
  end if;
  if not exists (select 1 from plans where code = p_trial_plan and is_active) then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'trial_plan';
  end if;
  insert into platform_settings (key, value, updated_at) values
    ('trial_days', to_jsonb(p_trial_days), now()), ('trial_plan', to_jsonb(p_trial_plan), now())
  on conflict (key) do update set value = excluded.value, updated_at = now();
end $$;

-- ---------------------------------------------------------------------
-- The UXONIC owner. More admins: insert into platform_admins from the SQL editor.
-- If this account signs in for the first time later, the trigger below adds it.
-- ---------------------------------------------------------------------
insert into public.platform_settings (key, value) values ('owner_emails', '["uxonicdigitalmedia@gmail.com"]')
on conflict (key) do nothing;

insert into public.platform_admins (user_id)
select u.id from auth.users u
where lower(u.email) in (select lower(x) from platform_settings, jsonb_array_elements_text(value) x where key = 'owner_emails')
  and u.email_confirmed_at is not null
on conflict do nothing;

create or replace function public.platform_owner_signup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null
     and lower(new.email) in (select lower(x) from platform_settings, jsonb_array_elements_text(value) x where key = 'owner_emails') then
    insert into platform_admins (user_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;
create trigger platform_owner_signup after insert or update of email_confirmed_at on auth.users
  for each row execute function public.platform_owner_signup();

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
grant all on public.plans, public.subscription_payments to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.invitation_preview(text) to anon;
grant execute on function
  public.create_organization(text, text, text, text, text, text),
  public.customers_enabled(uuid), public.customers_can_write(uuid),
  public.platform_whoami(), public.platform_overview(),
  public.platform_orgs(text, text, text, int, int), public.platform_org(uuid),
  public.platform_update_subscription(uuid, text, text, text, timestamptz, timestamptz),
  public.platform_record_payment(uuid, int, text, text, text, text, text, timestamptz, boolean),
  public.platform_set_payment_status(uuid, text), public.platform_set_org_status(uuid, text),
  public.platform_payments(text, int, int), public.platform_plans(),
  public.platform_save_plan(text, jsonb), public.platform_save_settings(int, text)
  to authenticated;
revoke execute on function public.hr_employee_limit(), public.platform_owner_signup(), public.platform_guard(),
  public.platform_state(public.organizations, public.subscriptions), public.platform_mrr(public.subscriptions, public.plans)
  from authenticated;
grant execute on all functions in schema public to service_role;
