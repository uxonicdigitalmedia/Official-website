-- =====================================================================
-- UXONIC Business Suite — core platform schema
-- Tenancy, memberships, roles & permissions, module registry, plans,
-- subscriptions (state only — Razorpay arrives in Phase 4), notifications,
-- audit log, support tickets.
--
-- Security model: Row Level Security on every table. Helper functions are
-- SECURITY DEFINER with a fixed search_path so policies never recurse.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists pg_trgm  with schema extensions;
create extension if not exists citext   with schema extensions;

-- Supabase grants ALL on new public objects to anon/authenticated by default.
-- We turn that off and grant explicitly, table by table.
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
-- Postgres grants EXECUTE on every new function to PUBLIC by a *global* default, which a
-- schema-scoped rule cannot remove. Revoke it globally so new functions start closed.
alter default privileges revoke execute on functions from public;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.org_role            as enum ('admin', 'manager', 'employee');
create type public.member_status       as enum ('active', 'deactivated');
create type public.org_status          as enum ('active', 'suspended');
create type public.subscription_status as enum ('trialing', 'active', 'past_due', 'halted', 'cancelled', 'expired');
create type public.billing_cycle       as enum ('monthly', 'yearly');
create type public.module_status       as enum ('live', 'coming_soon');
create type public.ticket_status       as enum ('open', 'pending', 'closed');

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function public.try_uuid(p text) returns uuid
language plpgsql immutable set search_path = public as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------
-- Platform tables (written only by the service role / migrations)
-- ---------------------------------------------------------------------
create table public.modules (
  key         text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  name        text not null,
  description text,
  status      public.module_status not null default 'coming_soon',
  sort_order  int not null default 0
);

create table public.plans (
  code                    text primary key check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name                    text not null,
  price_monthly_paise     int  not null check (price_monthly_paise >= 0),
  price_yearly_paise      int  not null check (price_yearly_paise >= 0),
  max_users               int  not null check (max_users > 0),
  max_contacts            int  not null check (max_contacts >= 0),
  max_invoices_per_month  int  check (max_invoices_per_month is null or max_invoices_per_month >= 0), -- null = unlimited
  modules                 text[] not null default '{}',
  features                jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  rzp_plan_monthly        text,
  rzp_plan_yearly         text,
  is_active               boolean not null default true,
  sort_order              int not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);
create trigger plans_updated before update on public.plans for each row execute function public.set_updated_at();

create table public.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.platform_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.webhook_events (
  id           text primary key,            -- provider event id → idempotency
  provider     text not null default 'razorpay',
  event        text not null,
  payload      jsonb not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  error        text
);

-- ---------------------------------------------------------------------
-- People and workspaces
-- ---------------------------------------------------------------------
create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      extensions.citext,
  full_name  text check (full_name is null or char_length(full_name) <= 120),
  phone      text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  locale     text not null default 'en' check (locale in ('en', 'ta')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

create table public.organizations (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (char_length(btrim(name)) between 2 and 120),
  slug                  text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$'),
  phone                 text check (phone is null or phone ~ '^\+?[0-9 ]{7,20}$'),
  email                 extensions.citext check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  gstin                 text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  state_code            text check (state_code is null or state_code ~ '^[0-9]{2}$'),
  address               jsonb not null default '{}'::jsonb check (jsonb_typeof(address) = 'object'),
  logo_path             text,
  timezone              text not null default 'Asia/Kolkata',
  currency              text not null default 'INR' check (currency = 'INR'),
  status                public.org_status not null default 'active',
  deletion_requested_at timestamptz,
  created_by            uuid references auth.users (id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint gstin_matches_state check (gstin is null or state_code is null or left(gstin, 2) = state_code)
);
create trigger organizations_updated before update on public.organizations for each row execute function public.set_updated_at();
create index organizations_created_by_idx on public.organizations (created_by);

create table public.memberships (
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  role       public.org_role not null default 'employee',
  status     public.member_status not null default 'active',
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (org_id, user_id)
);
create trigger memberships_updated before update on public.memberships for each row execute function public.set_updated_at();
-- Direct link to profiles so the API can embed member names (profiles.id = auth.users.id).
alter table public.memberships add constraint memberships_profile_fk
  foreign key (user_id) references public.profiles (id) on delete cascade;
create index memberships_user_idx on public.memberships (user_id, status);

create table public.invitations (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  email       extensions.citext not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        public.org_role not null default 'employee',
  token_hash  text not null unique,
  invited_by  uuid references auth.users (id) on delete set null,
  expires_at  timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index invitations_one_pending on public.invitations (org_id, email) where accepted_at is null and revoked_at is null;
create index invitations_org_idx on public.invitations (org_id, created_at desc);

create table public.role_permissions (
  org_id     uuid references public.organizations (id) on delete cascade, -- null = platform default
  role       public.org_role not null,
  permission text not null check (permission ~ '^[a-z]+(\.[a-z_]+)+$'),
  unique nulls not distinct (org_id, role, permission)
);
create index role_permissions_lookup on public.role_permissions (role, permission, org_id);

create table public.org_settings (
  org_id             uuid primary key references public.organizations (id) on delete cascade,
  invoice_prefix     text not null default 'INV' check (invoice_prefix ~ '^[A-Z0-9/-]{1,12}$'),
  quote_prefix       text not null default 'QT'  check (quote_prefix   ~ '^[A-Z0-9/-]{1,12}$'),
  default_terms_days int  not null default 15 check (default_terms_days between 0 and 365),
  default_tax_rate   numeric(5,2) not null default 18 check (default_tax_rate between 0 and 100),
  upi_id             text check (upi_id is null or upi_id ~ '^[a-zA-Z0-9.\-_]{2,255}@[a-zA-Z]{2,64}$'),
  bank_details       jsonb not null default '{}'::jsonb check (jsonb_typeof(bank_details) = 'object'),
  invoice_notes      text check (invoice_notes is null or char_length(invoice_notes) <= 2000),
  invoice_terms      text check (invoice_terms is null or char_length(invoice_terms) <= 4000),
  updated_at         timestamptz not null default now()
);
create trigger org_settings_updated before update on public.org_settings for each row execute function public.set_updated_at();

create table public.subscriptions (
  org_id               uuid primary key references public.organizations (id) on delete cascade,
  plan_code            text not null references public.plans (code),
  cycle                public.billing_cycle not null default 'monthly',
  status               public.subscription_status not null default 'trialing',
  trial_ends_at        timestamptz,
  current_period_start timestamptz,
  current_period_end   timestamptz,
  cancel_at_period_end boolean not null default false,
  pending_plan_code    text references public.plans (code),
  rzp_subscription_id  text unique,
  rzp_customer_id      text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create trigger subscriptions_updated before update on public.subscriptions for each row execute function public.set_updated_at();

create table public.subscription_payments (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  rzp_payment_id text unique,
  rzp_invoice_id text,
  plan_code      text references public.plans (code),
  amount_paise   int not null check (amount_paise >= 0),
  currency       text not null default 'INR',
  status         text not null check (status in ('captured', 'failed', 'refunded')),
  paid_at        timestamptz,
  created_at     timestamptz not null default now()
);
create index subscription_payments_org_idx on public.subscription_payments (org_id, created_at desc);

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  kind       text not null check (kind ~ '^[a-z_.]{2,60}$'),
  title      text not null check (char_length(title) <= 200),
  body       text check (body is null or char_length(body) <= 2000),
  link       text check (link is null or link ~ '^/'),
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'), -- params for the translated message
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, org_id, created_at desc);

-- No FK on org_id: rows written while an org is being deleted must not fail.
create table public.audit_logs (
  id         bigint generated always as identity primary key,
  org_id     uuid,
  actor_id   uuid,
  action     text not null,
  entity     text not null,
  entity_id  text,
  before     jsonb,
  after      jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_org_idx on public.audit_logs (org_id, created_at desc);
create index audit_logs_entity_idx on public.audit_logs (org_id, entity, entity_id);

create table public.support_tickets (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  created_by uuid references auth.users (id) on delete set null,
  subject    text not null check (char_length(btrim(subject)) between 3 and 200),
  body       text not null check (char_length(btrim(body)) between 3 and 5000),
  status     public.ticket_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger support_tickets_updated before update on public.support_tickets for each row execute function public.set_updated_at();
create index support_tickets_org_idx on public.support_tickets (org_id, created_at desc);

-- Tell the inviter when someone joins through their invitation.
create or replace function public.notify_member_joined() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.invited_by is not null and new.invited_by <> new.user_id
     and exists (select 1 from memberships where org_id = new.org_id and user_id = new.invited_by and status = 'active') then
    insert into notifications (org_id, user_id, kind, title, link, data)
    select new.org_id, new.invited_by, 'team.member_joined',
           coalesce(p.full_name, p.email::text, 'A teammate') || ' joined ' || o.name,
           '/' || o.slug || '/team',
           jsonb_build_object('name', coalesce(p.full_name, p.email::text), 'org', o.name, 'role', new.role)
    from organizations o left join profiles p on p.id = new.user_id
    where o.id = new.org_id;
  end if;
  return new;
end $$;
create trigger memberships_notify_joined after insert on public.memberships
  for each row execute function public.notify_member_joined();

-- ---------------------------------------------------------------------
-- Profiles follow auth.users
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, nullif(left(btrim(new.raw_user_meta_data ->> 'full_name'), 120), ''))
  on conflict (id) do nothing;
  return new;
end $$;

create or replace function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email) execute function public.handle_user_email_change();

-- ---------------------------------------------------------------------
-- Security helpers (used by RLS policies, RPCs and Edge Functions)
-- ---------------------------------------------------------------------
create or replace function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = auth.uid());
$$;

create or replace function public.org_role(p_org uuid) returns public.org_role
language sql stable security definer set search_path = public as $$
  select m.role from memberships m
  where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'active';
$$;

create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m
    where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'active'
  );
$$;

-- Org-specific rows (custom roles, Business plan later) replace the defaults for that role.
create or replace function public.role_has_permission(p_org uuid, p_role public.org_role, p_perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from role_permissions where org_id = p_org and role = p_role)
      then exists (select 1 from role_permissions where org_id = p_org and role = p_role and permission = p_perm)
    else exists (select 1 from role_permissions where org_id is null and role = p_role and permission = p_perm)
  end;
$$;

create or replace function public.has_permission(p_org uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.role_has_permission(p_org, public.org_role(p_org), p_perm), false);
$$;

create or replace function public.org_has_module(p_org uuid, p_module text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from organizations o
    join subscriptions s on s.org_id = o.id
    join plans p on p.code = s.plan_code
    join modules m on m.key = p_module
    where o.id = p_org and o.status = 'active' and m.status = 'live' and p_module = any (p.modules)
  );
$$;

create or replace function public.org_has_feature(p_org uuid, p_feature text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select (p.features ->> p_feature)::boolean
    from subscriptions s join plans p on p.code = s.plan_code
    where s.org_id = p_org
  ), false);
$$;

-- False when the subscription is expired/halted, the trial is over, the org is
-- suspended or deletion was requested. Read access is never affected.
create or replace function public.org_is_writable(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organizations o join subscriptions s on s.org_id = o.id
    where o.id = p_org
      and o.status = 'active'
      and o.deletion_requested_at is null
      and (
        s.status in ('active', 'past_due')
        or (s.status = 'trialing'  and s.trial_ends_at      > now())
        or (s.status = 'cancelled' and s.current_period_end > now())
      )
  );
$$;

create or replace function public.shares_org_with(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships me join memberships them on them.org_id = me.org_id
    where me.user_id = auth.uid() and me.status = 'active' and them.user_id = p_user
  );
$$;

create or replace function public.org_seats_used(p_org uuid) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*) from memberships where org_id = p_org and status = 'active')::int
       + (select count(*) from invitations where org_id = p_org and accepted_at is null
            and revoked_at is null and expires_at > now())::int;
$$;

create or replace function public.org_max_users(p_org uuid) returns int
language sql stable security definer set search_path = public as $$
  select p.max_users from subscriptions s join plans p on p.code = s.plan_code where s.org_id = p_org;
$$;

-- ---------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------
-- A workspace must always keep at least one active admin.
create or replace function public.memberships_keep_an_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'admin' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'admin' or new.status <> 'active')
     and exists (select 1 from organizations where id = old.org_id)
     and not exists (
       select 1 from memberships
       where org_id = old.org_id and user_id <> old.user_id and role = 'admin' and status = 'active'
     ) then
    raise exception using message = 'last_admin', errcode = 'P0001',
      hint = 'Make another member an admin first.';
  end if;
  return coalesce(new, old);
end $$;
create trigger memberships_keep_an_admin before update or delete on public.memberships
  for each row execute function public.memberships_keep_an_admin();

-- Reactivating a member takes a seat.
create or replace function public.memberships_seat_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and old.status <> 'active'
     and (select count(*) from memberships where org_id = new.org_id and status = 'active') >= public.org_max_users(new.org_id) then
    raise exception using message = 'seat_limit_reached', errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger memberships_seat_check before update of status on public.memberships
  for each row execute function public.memberships_seat_check();

-- ---------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb;
  v_after  jsonb;
  v_row    jsonb;
  v_org    uuid;
begin
  if tg_op <> 'INSERT' then v_before := to_jsonb(old) - 'token_hash' - 'updated_at'; end if;
  if tg_op <> 'DELETE' then v_after  := to_jsonb(new) - 'token_hash' - 'updated_at'; end if;
  if tg_op = 'UPDATE' and v_before = v_after then return new; end if;
  v_row := coalesce(v_after, v_before);
  v_org := coalesce(public.try_uuid(v_row ->> 'org_id'),
                    case when tg_table_name = 'organizations' then public.try_uuid(v_row ->> 'id') end);
  insert into audit_logs (org_id, actor_id, action, entity, entity_id, before, after)
  values (v_org, auth.uid(), lower(tg_op), tg_table_name, v_row ->> coalesce(tg_argv[0], 'id'), v_before, v_after);
  return coalesce(new, old);
end $$;

create trigger audit_organizations after insert or update or delete on public.organizations for each row execute function public.audit_row();
create trigger audit_memberships   after insert or update or delete on public.memberships   for each row execute function public.audit_row('user_id');
create trigger audit_invitations   after insert or update or delete on public.invitations   for each row execute function public.audit_row();
create trigger audit_org_settings  after insert or update or delete on public.org_settings  for each row execute function public.audit_row('org_id');
create trigger audit_subscriptions after insert or update or delete on public.subscriptions for each row execute function public.audit_row('org_id');

-- ---------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------
create or replace function public.slugify(p text) returns text
language sql immutable set search_path = public as $$
  select left(trim(both '-' from regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g')), 40);
$$;

create or replace function public.unique_org_slug(p_name text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  base text := public.slugify(p_name);
  candidate text;
  reserved text[] := array['login','signup','logout','onboarding','invite','auth','reset','forgot','verify',
                           'api','admin','app','settings','help','status','www','new','account','w'];
begin
  if char_length(base) < 3 then base := 'workspace'; end if;
  candidate := base;
  while candidate = any (reserved) or exists (select 1 from organizations where slug = candidate) loop
    candidate := left(base, 33) || '-' || substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6);
  end loop;
  return candidate;
end $$;

create or replace function public.create_organization(
  p_name       text,
  p_phone      text default null,
  p_state_code text default null,
  p_gstin      text default null,
  p_timezone   text default 'Asia/Kolkata'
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

  v_slug := public.unique_org_slug(p_name);
  insert into organizations (name, slug, phone, state_code, gstin, timezone, created_by)
  values (btrim(p_name), v_slug, nullif(btrim(p_phone), ''), nullif(p_state_code, ''),
          nullif(upper(btrim(p_gstin)), ''), p_timezone, v_uid)
  returning id into v_org;

  insert into memberships (org_id, user_id, role, status) values (v_org, v_uid, 'admin', 'active');
  insert into org_settings (org_id) values (v_org);
  insert into subscriptions (org_id, plan_code, status, trial_ends_at)
  values (v_org, v_plan, 'trialing', now() + make_interval(days => v_days));

  return jsonb_build_object('id', v_org, 'slug', v_slug);
end $$;

-- Everything the app needs to know about the caller's access to one workspace.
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
      'status', s.status, 'plan_code', s.plan_code, 'plan_name', p.name, 'cycle', s.cycle,
      'trial_ends_at', s.trial_ends_at, 'current_period_end', s.current_period_end,
      'cancel_at_period_end', s.cancel_at_period_end),
    'modules', coalesce((select jsonb_agg(m.key order by m.sort_order) from modules m
                         where m.status = 'live' and m.key = any (p.modules) and o.status = 'active'), '[]'::jsonb),
    'features', p.features,
    'limits', jsonb_build_object('max_users', p.max_users, 'max_contacts', p.max_contacts,
                                 'max_invoices_per_month', p.max_invoices_per_month),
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

-- Returns the raw token exactly once; only its SHA-256 hash is stored.
-- Called by the invite-member Edge Function (with the admin's JWT) which emails the link.
create or replace function public.create_invitation(p_org uuid, p_email text, p_role public.org_role default 'employee')
returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_id uuid;
begin
  if not public.has_permission(p_org, 'team.manage') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if not public.org_is_writable(p_org) then
    raise exception using message = 'workspace_read_only', errcode = 'P0001';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception using message = 'invalid_email', errcode = '22023';
  end if;
  if exists (select 1 from memberships m join profiles pr on pr.id = m.user_id
             where m.org_id = p_org and m.status = 'active' and pr.email = v_email) then
    raise exception using message = 'already_member', errcode = 'P0001';
  end if;

  -- Re-inviting replaces the earlier pending invitation (frees its seat first).
  update invitations set revoked_at = now()
  where org_id = p_org and email = v_email and accepted_at is null and revoked_at is null;

  if public.org_seats_used(p_org) >= public.org_max_users(p_org) then
    raise exception using message = 'seat_limit_reached', errcode = 'P0001';
  end if;

  insert into invitations (org_id, email, role, token_hash, invited_by)
  values (p_org, v_email, p_role, encode(extensions.digest(v_token, 'sha256'), 'hex'), auth.uid())
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'token', v_token, 'email', v_email, 'role', p_role,
                            'org_name', (select name from organizations where id = p_org));
end $$;

create or replace function public.revoke_invitation(p_invitation uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from invitations where id = p_invitation;
  if v_org is null or not public.has_permission(v_org, 'team.manage') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  update invitations set revoked_at = now()
  where id = p_invitation and accepted_at is null and revoked_at is null;
end $$;

-- Public preview of an invitation (org name, role, masked email) before sign-in.
create or replace function public.invitation_preview(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'org_name', o.name, 'role', i.role,
    'email_hint', regexp_replace(i.email::text, '^(.)[^@]*', '\1•••'),
    'valid', i.accepted_at is null and i.revoked_at is null and i.expires_at > now())
  from invitations i join organizations o on o.id = i.org_id
  where i.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex');
$$;

create or replace function public.accept_invitation(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  inv invitations%rowtype;
begin
  if v_uid is null then
    raise exception using message = 'not_authenticated', errcode = '28000';
  end if;
  select * into inv from invitations
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;
  if not found or inv.revoked_at is not null then
    raise exception using message = 'invitation_invalid', errcode = 'P0001';
  end if;
  if inv.accepted_at is not null then
    raise exception using message = 'invitation_used', errcode = 'P0001';
  end if;
  if inv.expires_at <= now() then
    raise exception using message = 'invitation_expired', errcode = 'P0001';
  end if;
  if lower(inv.email) <> v_email then
    raise exception using message = 'invitation_wrong_account', errcode = 'P0001';
  end if;

  insert into memberships (org_id, user_id, role, status, invited_by)
  values (inv.org_id, v_uid, inv.role, 'active', inv.invited_by)
  on conflict (org_id, user_id) do update set role = excluded.role, status = 'active';

  update invitations set accepted_at = now() where id = inv.id;
  return jsonb_build_object('org_id', inv.org_id, 'slug', (select slug from organizations where id = inv.org_id));
end $$;

create or replace function public.leave_organization(p_org uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_org_member(p_org) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  update memberships set status = 'deactivated' where org_id = p_org and user_id = auth.uid();
end $$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.modules               enable row level security;
alter table public.plans                 enable row level security;
alter table public.platform_admins       enable row level security;
alter table public.platform_settings     enable row level security;
alter table public.webhook_events        enable row level security;
alter table public.profiles              enable row level security;
alter table public.organizations         enable row level security;
alter table public.memberships           enable row level security;
alter table public.invitations           enable row level security;
alter table public.role_permissions      enable row level security;
alter table public.org_settings          enable row level security;
alter table public.subscriptions         enable row level security;
alter table public.subscription_payments enable row level security;
alter table public.notifications         enable row level security;
alter table public.audit_logs            enable row level security;
alter table public.support_tickets       enable row level security;

-- Catalogue: readable by everyone (pricing page), never writable from a client.
create policy modules_read on public.modules for select to anon, authenticated using (true);
create policy plans_read   on public.plans   for select to anon, authenticated using (is_active);

-- platform_admins, platform_settings, webhook_events: no policies → no client access.

create policy role_permissions_read on public.role_permissions for select to authenticated
  using (org_id is null or public.is_org_member(org_id));

create policy profiles_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.shares_org_with(id));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy organizations_read on public.organizations for select to authenticated
  using (public.is_org_member(id));
create policy organizations_update on public.organizations for update to authenticated
  using (public.has_permission(id, 'org.settings.manage') and public.org_is_writable(id))
  with check (public.has_permission(id, 'org.settings.manage'));

create policy memberships_read on public.memberships for select to authenticated
  using (public.is_org_member(org_id));
create policy memberships_update on public.memberships for update to authenticated
  using (public.has_permission(org_id, 'team.manage') and public.org_is_writable(org_id) and user_id <> auth.uid())
  with check (public.has_permission(org_id, 'team.manage') and user_id <> auth.uid());

create policy invitations_read on public.invitations for select to authenticated
  using (public.has_permission(org_id, 'team.manage'));

create policy org_settings_read on public.org_settings for select to authenticated
  using (public.is_org_member(org_id));
create policy org_settings_update on public.org_settings for update to authenticated
  using (public.has_permission(org_id, 'org.settings.manage') and public.org_is_writable(org_id))
  with check (public.has_permission(org_id, 'org.settings.manage'));

create policy subscriptions_read on public.subscriptions for select to authenticated
  using (public.is_org_member(org_id));
create policy subscription_payments_read on public.subscription_payments for select to authenticated
  using (public.has_permission(org_id, 'org.billing.manage'));

create policy notifications_read on public.notifications for select to authenticated
  using (user_id = auth.uid() and public.is_org_member(org_id));
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = auth.uid());

create policy audit_logs_read on public.audit_logs for select to authenticated
  using (org_id is not null and public.has_permission(org_id, 'audit.view'));

-- Support is reachable even when the workspace is read-only (people need help to renew).
create policy support_tickets_read on public.support_tickets for select to authenticated
  using (public.is_org_member(org_id) and (created_by = auth.uid() or public.org_role(org_id) = 'admin'));
create policy support_tickets_insert on public.support_tickets for insert to authenticated
  with check (public.is_org_member(org_id) and created_by = auth.uid() and status = 'open');

-- ---------------------------------------------------------------------
-- Privileges (defence in depth on top of RLS)
-- ---------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

grant select on public.modules, public.plans to anon, authenticated;
grant select on public.role_permissions, public.profiles, public.organizations, public.memberships,
                public.invitations, public.org_settings, public.subscriptions, public.subscription_payments,
                public.notifications, public.audit_logs, public.support_tickets to authenticated;

grant update (full_name, phone, locale) on public.profiles to authenticated;
grant update (name, phone, email, gstin, state_code, address, logo_path, timezone) on public.organizations to authenticated;
grant update (role, status) on public.memberships to authenticated;
grant update (invoice_prefix, quote_prefix, default_terms_days, default_tax_rate, upi_id, bank_details,
              invoice_notes, invoice_terms) on public.org_settings to authenticated;
grant update (read_at) on public.notifications to authenticated;
grant delete on public.notifications to authenticated;
grant insert (org_id, created_by, subject, body) on public.support_tickets to authenticated;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_platform_admin(), public.org_role(uuid), public.is_org_member(uuid),
  public.role_has_permission(uuid, public.org_role, text), public.has_permission(uuid, text),
  public.org_has_module(uuid, text), public.org_has_feature(uuid, text), public.org_is_writable(uuid),
  public.shares_org_with(uuid), public.org_seats_used(uuid), public.org_max_users(uuid),
  public.create_organization(text, text, text, text, text), public.org_access(uuid),
  public.create_invitation(uuid, text, public.org_role), public.revoke_invitation(uuid),
  public.accept_invitation(text), public.leave_organization(uuid)
  to authenticated;
grant execute on function public.invitation_preview(text) to anon, authenticated;
grant execute on all functions in schema public to service_role;
