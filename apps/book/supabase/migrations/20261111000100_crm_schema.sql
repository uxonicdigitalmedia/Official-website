-- =====================================================================
-- UXONIC CRM — leads, contacts, companies, pipelines, deals, tasks, activities
--
-- Visibility: contacts and companies are shared inside a workspace (by design);
-- leads, deals and tasks are visible to their owner/assignee/creator, and to
-- roles with crm.leads.read_all (managers, admins).
-- Cross-references always stay inside one workspace (composite foreign keys).
-- Deletes are soft (deleted_at) and go through crm_soft_delete().
-- =====================================================================

create type public.lead_status   as enum ('new', 'contacted', 'qualified', 'unqualified', 'converted', 'lost');
create type public.crm_priority  as enum ('low', 'medium', 'high');
create type public.task_status   as enum ('todo', 'in_progress', 'done');
create type public.stage_kind    as enum ('open', 'won', 'lost');
create type public.activity_kind as enum ('note', 'call', 'email', 'meeting', 'status_change', 'task', 'system');

-- Last 10 digits of a phone number, for duplicate checks (+91 98430 21717 = 9843021717).
create or replace function public.phone_key(p text) returns text
language sql immutable set search_path = public as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 10), '');
$$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.lead_sources (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  sort_order int  not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create unique index lead_sources_name_uq on public.lead_sources (org_id, lower(name));

create table public.tags (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 40),
  color      text not null default 'brand' check (color in ('brand', 'success', 'warning', 'danger', 'neutral', 'accent')),
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create unique index tags_name_uq on public.tags (org_id, lower(name));

create table public.companies (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 160),
  industry   text check (industry is null or char_length(industry) <= 80),
  phone      text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  email      extensions.citext check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  website    text check (website is null or char_length(website) <= 200),
  gstin      text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  address    jsonb not null default '{}'::jsonb check (jsonb_typeof(address) = 'object'),
  notes      text check (notes is null or char_length(notes) <= 5000),
  owner_id   uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (org_id, id),
  foreign key (org_id, owner_id) references public.memberships (org_id, user_id)
);

create table public.contacts (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  company_id   uuid,
  name         text not null check (char_length(btrim(name)) between 1 and 160),
  email        extensions.citext check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone        text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  phone_key    text generated always as (public.phone_key(phone)) stored,
  designation  text check (designation is null or char_length(designation) <= 80),
  notes        text check (notes is null or char_length(notes) <= 5000),
  owner_id     uuid,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  unique (org_id, id),
  foreign key (org_id, company_id) references public.companies (org_id, id) on delete set null (company_id),
  foreign key (org_id, owner_id) references public.memberships (org_id, user_id)
);

create table public.leads (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations (id) on delete cascade,
  name                 text not null check (char_length(btrim(name)) between 1 and 160),
  phone                text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  phone_key            text generated always as (public.phone_key(phone)) stored,
  email                extensions.citext check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  company_name         text check (company_name is null or char_length(company_name) <= 160),
  source_id            uuid,
  status               public.lead_status not null default 'new',
  priority             public.crm_priority not null default 'medium',
  owner_id             uuid not null,
  follow_up_at         timestamptz,
  follow_up_notified_at timestamptz,
  notes                text check (notes is null or char_length(notes) <= 5000),
  converted_contact_id uuid,
  converted_at         timestamptz,
  created_by           uuid references auth.users (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz,
  unique (org_id, id),
  foreign key (org_id, source_id) references public.lead_sources (org_id, id) on delete set null (source_id),
  foreign key (org_id, owner_id) references public.memberships (org_id, user_id),
  foreign key (org_id, converted_contact_id) references public.contacts (org_id, id) on delete set null (converted_contact_id)
);

create table public.lead_tags (
  org_id  uuid not null,
  lead_id uuid not null,
  tag_id  uuid not null,
  primary key (lead_id, tag_id),
  foreign key (org_id, lead_id) references public.leads (org_id, id) on delete cascade,
  foreign key (org_id, tag_id) references public.tags (org_id, id) on delete cascade
);

create table public.pipelines (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  is_default boolean not null default false,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create unique index pipelines_one_default on public.pipelines (org_id) where is_default;

create table public.pipeline_stages (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null,
  pipeline_id uuid not null,
  name        text not null check (char_length(btrim(name)) between 1 and 40),
  position    int  not null,
  kind        public.stage_kind not null default 'open',
  probability int  not null default 0 check (probability between 0 and 100),
  unique (org_id, id),
  unique (org_id, pipeline_id, id),
  foreign key (org_id, pipeline_id) references public.pipelines (org_id, id) on delete cascade
);
create index pipeline_stages_order on public.pipeline_stages (pipeline_id, position);

create table public.deals (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  pipeline_id    uuid not null,
  stage_id       uuid not null,
  title          text not null check (char_length(btrim(title)) between 1 and 160),
  value          numeric(14,2) not null default 0 check (value >= 0),
  contact_id     uuid,
  company_id     uuid,
  lead_id        uuid,
  owner_id       uuid not null,
  expected_close date,
  probability    int check (probability is null or probability between 0 and 100),
  lost_reason    text check (lost_reason is null or char_length(lost_reason) <= 500),
  won_at         timestamptz,
  lost_at        timestamptz,
  position       double precision not null default 0,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deleted_at     timestamptz,
  unique (org_id, id),
  foreign key (org_id, pipeline_id, stage_id) references public.pipeline_stages (org_id, pipeline_id, id),
  foreign key (org_id, contact_id) references public.contacts (org_id, id) on delete set null (contact_id),
  foreign key (org_id, company_id) references public.companies (org_id, id) on delete set null (company_id),
  foreign key (org_id, lead_id) references public.leads (org_id, id) on delete set null (lead_id),
  foreign key (org_id, owner_id) references public.memberships (org_id, user_id)
);

create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 1 and 200),
  description  text check (description is null or char_length(description) <= 5000),
  assignee_id  uuid not null,
  due_at       timestamptz,
  remind_at    timestamptz,
  reminded_at  timestamptz,
  priority     public.crm_priority not null default 'medium',
  status       public.task_status not null default 'todo',
  completed_at timestamptz,
  lead_id      uuid,
  contact_id   uuid,
  deal_id      uuid,
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  deleted_at   timestamptz,
  unique (org_id, id),
  foreign key (org_id, assignee_id) references public.memberships (org_id, user_id),
  foreign key (org_id, lead_id) references public.leads (org_id, id) on delete set null (lead_id),
  foreign key (org_id, contact_id) references public.contacts (org_id, id) on delete set null (contact_id),
  foreign key (org_id, deal_id) references public.deals (org_id, id) on delete set null (deal_id)
);

create table public.activities (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  kind       public.activity_kind not null,
  body       text check (body is null or char_length(body) <= 5000),
  data       jsonb not null default '{}'::jsonb check (jsonb_typeof(data) = 'object'),
  lead_id    uuid,
  contact_id uuid,
  company_id uuid,
  deal_id    uuid,
  actor_id   uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (org_id, lead_id) references public.leads (org_id, id) on delete cascade,
  foreign key (org_id, contact_id) references public.contacts (org_id, id) on delete cascade,
  foreign key (org_id, company_id) references public.companies (org_id, id) on delete cascade,
  foreign key (org_id, deal_id) references public.deals (org_id, id) on delete cascade,
  check (num_nonnulls(lead_id, contact_id, company_id, deal_id) >= 1)
);

-- ---------------------------------------------------------------------
-- Indexes (every list filter / sort in the UI starts with org_id)
-- ---------------------------------------------------------------------
create index leads_org_created   on public.leads (org_id, created_at desc) where deleted_at is null;
create index leads_org_owner     on public.leads (org_id, owner_id, status) where deleted_at is null;
create index leads_org_status    on public.leads (org_id, status) where deleted_at is null;
create index leads_org_followup  on public.leads (org_id, follow_up_at) where deleted_at is null and follow_up_at is not null;
create index leads_org_phone     on public.leads (org_id, phone_key) where deleted_at is null;
create index leads_org_email     on public.leads (org_id, email) where deleted_at is null;
create index leads_name_trgm     on public.leads using gin (name extensions.gin_trgm_ops);
create index contacts_org_name   on public.contacts (org_id, name) where deleted_at is null;
create index contacts_org_phone  on public.contacts (org_id, phone_key) where deleted_at is null;
create index contacts_org_email  on public.contacts (org_id, email) where deleted_at is null;
create index contacts_company    on public.contacts (org_id, company_id);
create index contacts_name_trgm  on public.contacts using gin (name extensions.gin_trgm_ops);
create index companies_org_name  on public.companies (org_id, name) where deleted_at is null;
create index companies_name_trgm on public.companies using gin (name extensions.gin_trgm_ops);
create index deals_org_stage     on public.deals (org_id, pipeline_id, stage_id, position) where deleted_at is null;
create index deals_org_owner     on public.deals (org_id, owner_id) where deleted_at is null;
create index deals_contact       on public.deals (org_id, contact_id);
create index deals_company       on public.deals (org_id, company_id);
create index tasks_org_assignee  on public.tasks (org_id, assignee_id, status, due_at) where deleted_at is null;
create index tasks_org_due       on public.tasks (org_id, due_at) where deleted_at is null and status <> 'done';
create index tasks_remind        on public.tasks (remind_at) where reminded_at is null and status <> 'done' and deleted_at is null;
create index activities_lead     on public.activities (org_id, lead_id, created_at desc);
create index activities_contact  on public.activities (org_id, contact_id, created_at desc);
create index activities_company  on public.activities (org_id, company_id, created_at desc);
create index activities_deal     on public.activities (org_id, deal_id, created_at desc);
create index activities_org      on public.activities (org_id, created_at desc);

create trigger companies_updated before update on public.companies for each row execute function public.set_updated_at();
create trigger contacts_updated  before update on public.contacts  for each row execute function public.set_updated_at();
create trigger leads_updated     before update on public.leads     for each row execute function public.set_updated_at();
create trigger deals_updated     before update on public.deals     for each row execute function public.set_updated_at();
create trigger tasks_updated     before update on public.tasks     for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.crm_can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_member(p_org) and public.org_has_module(p_org, 'crm') and public.org_is_writable(p_org);
$$;

create or replace function public.crm_reads_all(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.has_permission(p_org, 'crm.leads.read_all');
$$;

create or replace function public.crm_can_read_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from leads l
    where l.id = p_lead and l.deleted_at is null and public.is_org_member(l.org_id)
      and (public.crm_reads_all(l.org_id) or l.owner_id = auth.uid() or l.created_by = auth.uid()));
$$;

create or replace function public.crm_can_edit_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from leads l
    where l.id = p_lead and l.deleted_at is null and public.crm_can_write(l.org_id)
      and (public.has_permission(l.org_id, 'crm.leads.update_any') or l.owner_id = auth.uid() or l.created_by = auth.uid()));
$$;

create or replace function public.crm_can_read_deal(p_deal uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from deals d
    where d.id = p_deal and d.deleted_at is null and public.is_org_member(d.org_id)
      and (public.crm_reads_all(d.org_id) or d.owner_id = auth.uid() or d.created_by = auth.uid()));
$$;

-- Leads + contacts that count towards plans.max_contacts.
create or replace function public.crm_contact_usage(p_org uuid) returns int
language sql stable security definer set search_path = public as $$
  select (select count(*) from contacts where org_id = p_org and deleted_at is null)::int
       + (select count(*) from leads where org_id = p_org and deleted_at is null and status <> 'converted')::int;
$$;

-- ---------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------
-- org_id / created_by never change; changing the owner needs crm.assign.
create or replace function public.crm_guard_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  col text := coalesce(tg_argv[0], 'owner_id');
  old_owner uuid := (to_jsonb(old) ->> col)::uuid;
  new_owner uuid := (to_jsonb(new) ->> col)::uuid;
begin
  if new.org_id <> old.org_id then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if (to_jsonb(new) ->> 'created_by') is distinct from (to_jsonb(old) ->> 'created_by') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if auth.uid() is not null and new_owner is distinct from old_owner
     and not public.has_permission(new.org_id, 'crm.assign') then
    raise exception using message = 'cannot_reassign', errcode = '42501';
  end if;
  return new;
end $$;

create trigger companies_guard before update on public.companies for each row execute function public.crm_guard_update('owner_id');
create trigger contacts_guard  before update on public.contacts  for each row execute function public.crm_guard_update('owner_id');
create trigger leads_guard     before update on public.leads     for each row execute function public.crm_guard_update('owner_id');
create trigger deals_guard     before update on public.deals     for each row execute function public.crm_guard_update('owner_id');
create trigger tasks_guard     before update on public.tasks     for each row execute function public.crm_guard_update('assignee_id');

-- Plan limit: leads (not yet converted) + contacts ≤ plans.max_contacts.
create or replace function public.crm_contact_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_max int;
begin
  select p.max_contacts into v_max from subscriptions s join plans p on p.code = s.plan_code where s.org_id = new.org_id;
  if v_max is not null and public.crm_contact_usage(new.org_id) >= v_max then
    raise exception using message = 'contact_limit_reached', errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger leads_contact_limit    before insert on public.leads    for each row execute function public.crm_contact_limit();
create trigger contacts_contact_limit before insert on public.contacts for each row execute function public.crm_contact_limit();

-- Deals follow their stage: probability default, won/lost timestamps, lost needs a reason.
create or replace function public.deals_stage_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare st pipeline_stages%rowtype;
begin
  select * into st from pipeline_stages where id = new.stage_id;
  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id then
    if st.kind = 'lost' and coalesce(btrim(new.lost_reason), '') = '' then
      raise exception using message = 'lost_reason_required', errcode = 'P0001';
    end if;
    new.won_at  := case when st.kind = 'won'  then coalesce(new.won_at, now()) end;
    new.lost_at := case when st.kind = 'lost' then coalesce(new.lost_at, now()) end;
    if st.kind <> 'lost' then new.lost_reason := null; end if;
    if tg_op = 'INSERT' and new.probability is null then new.probability := st.probability; end if;
    if tg_op = 'UPDATE' and new.probability is not distinct from old.probability then new.probability := st.probability; end if;
  end if;
  return new;
end $$;
create trigger deals_stage_rules before insert or update of stage_id, lost_reason on public.deals
  for each row execute function public.deals_stage_rules();

create or replace function public.tasks_completion() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then new.completed_at := now(); end if;
  if new.status <> 'done' then new.completed_at := null; end if;
  if tg_op = 'UPDATE' and new.remind_at is distinct from old.remind_at then new.reminded_at := null; end if;
  return new;
end $$;
create trigger tasks_completion before insert or update on public.tasks for each row execute function public.tasks_completion();

create or replace function public.leads_followup_reset() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.follow_up_at is distinct from old.follow_up_at then new.follow_up_notified_at := null; end if;
  return new;
end $$;
create trigger leads_followup_reset before update of follow_up_at on public.leads for each row execute function public.leads_followup_reset();

-- Timeline entries written by the system.
create or replace function public.crm_log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'leads' then
    if tg_op = 'INSERT' then
      insert into activities (org_id, kind, lead_id, actor_id, data) values (new.org_id, 'system', new.id, auth.uid(), jsonb_build_object('event', 'created'));
    elsif new.status is distinct from old.status then
      insert into activities (org_id, kind, lead_id, actor_id, data)
      values (new.org_id, 'status_change', new.id, auth.uid(), jsonb_build_object('from', old.status, 'to', new.status));
    elsif new.owner_id is distinct from old.owner_id then
      insert into activities (org_id, kind, lead_id, actor_id, data)
      values (new.org_id, 'system', new.id, auth.uid(), jsonb_build_object('event', 'reassigned', 'to', new.owner_id));
    end if;
  elsif tg_table_name = 'deals' then
    if tg_op = 'INSERT' then
      insert into activities (org_id, kind, deal_id, contact_id, company_id, actor_id, data)
      values (new.org_id, 'system', new.id, new.contact_id, new.company_id, auth.uid(), jsonb_build_object('event', 'deal_created', 'title', new.title));
    elsif new.stage_id is distinct from old.stage_id then
      insert into activities (org_id, kind, deal_id, contact_id, company_id, actor_id, data)
      select new.org_id, 'status_change', new.id, new.contact_id, new.company_id, auth.uid(),
             jsonb_build_object('from', (select name from pipeline_stages where id = old.stage_id),
                                'to', s.name, 'kind', s.kind, 'title', new.title, 'reason', new.lost_reason)
      from pipeline_stages s where s.id = new.stage_id;
    end if;
  elsif tg_table_name = 'tasks' then
    if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') and num_nonnulls(new.lead_id, new.contact_id, new.deal_id) > 0 then
      insert into activities (org_id, kind, lead_id, contact_id, deal_id, actor_id, data)
      values (new.org_id, 'task', new.lead_id, new.contact_id, new.deal_id, auth.uid(), jsonb_build_object('event', 'completed', 'title', new.title));
    end if;
  end if;
  return new;
end $$;
create trigger leads_log after insert or update on public.leads for each row execute function public.crm_log_activity();
create trigger deals_log after insert or update on public.deals for each row execute function public.crm_log_activity();
create trigger tasks_log after insert or update on public.tasks for each row execute function public.crm_log_activity();

-- Audit (prompt §5.9): leads, contacts, deals.
create trigger audit_leads    after insert or update or delete on public.leads    for each row execute function public.audit_row();
create trigger audit_contacts after insert or update or delete on public.contacts for each row execute function public.audit_row();
create trigger audit_deals    after insert or update or delete on public.deals    for each row execute function public.audit_row();

-- Multiple pipelines / custom stages are a plan feature.
create or replace function public.crm_pipeline_gate() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid := coalesce(new.org_id, old.org_id);
begin
  -- System paths: migrations / service role (no user) and default workspace setup.
  if auth.uid() is null or current_setting('app.crm_setup', true) = 'on' then return coalesce(new, old); end if;
  if not public.org_has_feature(v_org, 'multi_pipeline') then
    raise exception using message = 'feature_not_in_plan', errcode = 'P0001', hint = 'multi_pipeline';
  end if;
  return coalesce(new, old);
end $$;
create trigger pipelines_gate before insert or delete on public.pipelines for each row execute function public.crm_pipeline_gate();
create trigger stages_gate before insert or delete on public.pipeline_stages for each row execute function public.crm_pipeline_gate();

-- ---------------------------------------------------------------------
-- Default CRM data for every workspace
-- ---------------------------------------------------------------------
create or replace function public.crm_setup_org(p_org uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_pipe uuid;
begin
  if exists (select 1 from pipelines where org_id = p_org) then return; end if;
  perform set_config('app.crm_setup', 'on', true);
  insert into pipelines (org_id, name, is_default) values (p_org, 'Sales pipeline', true) returning id into v_pipe;
  insert into pipeline_stages (org_id, pipeline_id, name, position, kind, probability) values
    (p_org, v_pipe, 'New', 1, 'open', 10), (p_org, v_pipe, 'Contacted', 2, 'open', 20),
    (p_org, v_pipe, 'Qualified', 3, 'open', 40), (p_org, v_pipe, 'Proposal Sent', 4, 'open', 60),
    (p_org, v_pipe, 'Negotiation', 5, 'open', 80), (p_org, v_pipe, 'Won', 6, 'won', 100),
    (p_org, v_pipe, 'Lost', 7, 'lost', 0);
  insert into lead_sources (org_id, name, sort_order)
  select p_org, s, i from unnest(array['Website', 'Referral', 'Instagram', 'Facebook', 'WhatsApp', 'Google', 'Walk-in', 'Cold call', 'Other'])
    with ordinality as t(s, i)
  on conflict do nothing;
  perform set_config('app.crm_setup', 'off', true);
end $$;

create or replace function public.crm_on_org_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.crm_setup_org(new.id);
  return new;
end $$;
create trigger organizations_crm_setup after insert on public.organizations for each row execute function public.crm_on_org_created();

-- Workspaces created before this migration.
select public.crm_setup_org(id) from public.organizations;

-- ---------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------
-- Soft delete (managers/admins). Issued invoices etc. will have their own rules.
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
  if not (public.crm_can_write(v_org) and public.has_permission(v_org, 'crm.leads.delete')) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  execute format('update public.%I set deleted_at = now() where id = any($1) and org_id = $2 and deleted_at is null', p_table)
    using p_ids, v_org;
  get diagnostics n = row_count;
  return n;
end $$;

-- Convert a lead into a contact (+ optional company and deal). History stays linked.
create or replace function public.convert_lead(
  p_lead uuid, p_create_company boolean default true, p_deal_title text default null, p_deal_value numeric default null
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  l leads%rowtype;
  v_company uuid;
  v_contact uuid;
  v_deal uuid;
  v_pipe uuid;
  v_stage uuid;
begin
  select * into l from leads where id = p_lead for update;
  if not found or not public.crm_can_edit_lead(p_lead) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if l.status = 'converted' then
    raise exception using message = 'already_converted', errcode = 'P0001';
  end if;

  if p_create_company and coalesce(btrim(l.company_name), '') <> '' then
    select id into v_company from companies
    where org_id = l.org_id and deleted_at is null and lower(name) = lower(btrim(l.company_name)) limit 1;
    if v_company is null then
      insert into companies (org_id, name, owner_id, created_by) values (l.org_id, btrim(l.company_name), l.owner_id, auth.uid())
      returning id into v_company;
    end if;
  end if;

  insert into contacts (org_id, company_id, name, email, phone, owner_id, notes, created_by)
  values (l.org_id, v_company, l.name, l.email, l.phone, l.owner_id, l.notes, auth.uid())
  returning id into v_contact;

  if coalesce(btrim(p_deal_title), '') <> '' then
    select p.id, s.id into v_pipe, v_stage from pipelines p
    join pipeline_stages s on s.pipeline_id = p.id and s.kind = 'open'
    where p.org_id = l.org_id and p.is_default order by s.position limit 1;
    insert into deals (org_id, pipeline_id, stage_id, title, value, contact_id, company_id, lead_id, owner_id, created_by)
    values (l.org_id, v_pipe, v_stage, btrim(p_deal_title), coalesce(p_deal_value, 0), v_contact, v_company, l.id, l.owner_id, auth.uid())
    returning id into v_deal;
  end if;

  update leads set status = 'converted', converted_contact_id = v_contact, converted_at = now() where id = l.id;
  -- Carry the lead's timeline over to the new contact.
  update activities set contact_id = v_contact, company_id = coalesce(company_id, v_company) where lead_id = l.id;
  update tasks set contact_id = v_contact where lead_id = l.id and contact_id is null;
  insert into activities (org_id, kind, lead_id, contact_id, company_id, deal_id, actor_id, data)
  values (l.org_id, 'system', l.id, v_contact, v_company, v_deal, auth.uid(), jsonb_build_object('event', 'converted'));

  return jsonb_build_object('contact_id', v_contact, 'company_id', v_company, 'deal_id', v_deal);
end $$;

-- CSV import. Rows: [{name, phone, email, company_name, source, status, priority, notes}]
-- Duplicates (same phone or email as an existing lead/contact, or earlier in the file) are skipped.
create or replace function public.import_leads(p_org uuid, p_rows jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  r jsonb;
  i int := 0;
  inserted int := 0;
  skipped jsonb := '[]'::jsonb;
  v_name text; v_phone text; v_email text; v_key text;
  v_source uuid;
  v_status lead_status; v_priority crm_priority;
  seen_phones text[] := '{}';
  seen_emails text[] := '{}';
  v_max int;
begin
  if not (public.crm_can_write(p_org) and public.has_permission(p_org, 'crm.import')) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception using message = 'import_too_large', errcode = '22023';
  end if;
  select p.max_contacts into v_max from subscriptions s join plans p on p.code = s.plan_code where s.org_id = p_org;

  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    v_name := nullif(btrim(r ->> 'name'), '');
    v_phone := nullif(btrim(r ->> 'phone'), '');
    v_email := nullif(lower(btrim(r ->> 'email')), '');
    v_key := public.phone_key(v_phone);
    if v_name is null then
      skipped := skipped || jsonb_build_object('row', i, 'reason', 'missing_name'); continue;
    end if;
    if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      skipped := skipped || jsonb_build_object('row', i, 'reason', 'invalid_email'); continue;
    end if;
    if v_phone is not null and v_phone !~ '^\+?[0-9 ()-]{7,20}$' then
      skipped := skipped || jsonb_build_object('row', i, 'reason', 'invalid_phone'); continue;
    end if;
    if (v_key is not null and (v_key = any (seen_phones)
          or exists (select 1 from leads where org_id = p_org and deleted_at is null and phone_key = v_key)
          or exists (select 1 from contacts where org_id = p_org and deleted_at is null and phone_key = v_key)))
       or (v_email is not null and (v_email = any (seen_emails)
          or exists (select 1 from leads where org_id = p_org and deleted_at is null and email = v_email)
          or exists (select 1 from contacts where org_id = p_org and deleted_at is null and email = v_email))) then
      skipped := skipped || jsonb_build_object('row', i, 'reason', 'duplicate'); continue;
    end if;
    if v_max is not null and public.crm_contact_usage(p_org) >= v_max then
      skipped := skipped || jsonb_build_object('row', i, 'reason', 'contact_limit_reached'); continue;
    end if;

    select id into v_source from lead_sources where org_id = p_org and lower(name) = lower(btrim(r ->> 'source'));
    begin v_status := coalesce(nullif(lower(r ->> 'status'), ''), 'new')::lead_status; exception when others then v_status := 'new'; end;
    if v_status = 'converted' then v_status := 'new'; end if;
    begin v_priority := coalesce(nullif(lower(r ->> 'priority'), ''), 'medium')::crm_priority; exception when others then v_priority := 'medium'; end;

    insert into leads (org_id, name, phone, email, company_name, source_id, status, priority, notes, owner_id, created_by)
    values (p_org, left(v_name, 160), v_phone, v_email, left(nullif(btrim(r ->> 'company_name'), ''), 160), v_source,
            v_status, v_priority, left(nullif(btrim(r ->> 'notes'), ''), 5000), auth.uid(), auth.uid());
    inserted := inserted + 1;
    if v_key is not null then seen_phones := seen_phones || v_key; end if;
    if v_email is not null then seen_emails := seen_emails || v_email; end if;
  end loop;

  return jsonb_build_object('inserted', inserted, 'skipped', skipped);
end $$;

-- Export is a plan feature (Business) and a permission (managers/admins). Returns what the caller can see.
create or replace function public.export_leads(p_org uuid) returns setof jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  if not (public.has_permission(p_org, 'data.export') and public.org_has_feature(p_org, 'export')) then
    raise exception using message = 'feature_not_in_plan', errcode = 'P0001', hint = 'export';
  end if;
  return query
    select jsonb_build_object('name', l.name, 'phone', l.phone, 'email', l.email, 'company_name', l.company_name,
             'source', s.name, 'status', l.status, 'priority', l.priority, 'owner', p.full_name,
             'follow_up_at', l.follow_up_at, 'created_at', l.created_at, 'notes', l.notes)
    from leads l
    left join lead_sources s on s.id = l.source_id
    left join profiles p on p.id = l.owner_id
    where l.org_id = p_org
    order by l.created_at desc;
end $$;

create or replace function public.export_contacts(p_org uuid) returns setof jsonb
language plpgsql stable security invoker set search_path = public as $$
begin
  if not (public.has_permission(p_org, 'data.export') and public.org_has_feature(p_org, 'export')) then
    raise exception using message = 'feature_not_in_plan', errcode = 'P0001', hint = 'export';
  end if;
  return query
    select jsonb_build_object('name', c.name, 'phone', c.phone, 'email', c.email, 'designation', c.designation,
             'company', co.name, 'owner', p.full_name, 'created_at', c.created_at, 'notes', c.notes)
    from contacts c
    left join companies co on co.id = c.company_id
    left join profiles p on p.id = c.owner_id
    where c.org_id = p_org
    order by c.name;
end $$;

-- Global search across leads, contacts, companies. SECURITY INVOKER → RLS decides what is returned.
create or replace function public.crm_search(p_org uuid, p_q text) returns table (kind text, id uuid, title text, subtitle text)
language sql stable security invoker set search_path = public as $$
  with q as (select btrim(p_q) as t, public.phone_key(p_q) as k)
  (select 'lead'::text, l.id, l.name, coalesce(l.company_name, l.email::text, l.phone)
   from leads l, q where l.org_id = p_org and char_length(q.t) >= 2
     and (l.name ilike '%' || q.t || '%' or l.email ilike '%' || q.t || '%' or l.company_name ilike '%' || q.t || '%'
          or (q.k is not null and char_length(q.k) >= 4 and l.phone_key like '%' || q.k || '%'))
   order by l.created_at desc limit 6)
  union all
  (select 'contact', c.id, c.name, coalesce(c.email::text, c.phone)
   from contacts c, q where c.org_id = p_org and char_length(q.t) >= 2
     and (c.name ilike '%' || q.t || '%' or c.email ilike '%' || q.t || '%'
          or (q.k is not null and char_length(q.k) >= 4 and c.phone_key like '%' || q.k || '%'))
   order by c.name limit 6)
  union all
  (select 'company', co.id, co.name, co.industry
   from companies co, q where co.org_id = p_org and char_length(q.t) >= 2 and co.name ilike '%' || q.t || '%'
   order by co.name limit 4);
$$;

-- Dashboard numbers (only what the caller can see — SECURITY INVOKER).
create or replace function public.crm_overview(p_org uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'total_leads', (select count(*) from leads where org_id = p_org),
    'new_leads_month', (select count(*) from leads where org_id = p_org and created_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'converted_month', (select count(*) from leads where org_id = p_org and converted_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'customers', (select count(*) from contacts where org_id = p_org),
    'active_deals', (select count(*) from deals d join pipeline_stages s on s.id = d.stage_id where d.org_id = p_org and s.kind = 'open'),
    'pipeline_value', (select coalesce(sum(d.value), 0) from deals d join pipeline_stages s on s.id = d.stage_id where d.org_id = p_org and s.kind = 'open'),
    'won_value_month', (select coalesce(sum(value), 0) from deals where org_id = p_org and won_at >= date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'),
    'my_open_tasks', (select count(*) from tasks where org_id = p_org and assignee_id = auth.uid() and status <> 'done'),
    'overdue_tasks', (select count(*) from tasks where org_id = p_org and assignee_id = auth.uid() and status <> 'done' and due_at < now()),
    'followups_due', (select count(*) from leads where org_id = p_org and owner_id = auth.uid() and status not in ('converted', 'lost', 'unqualified') and follow_up_at < now() + interval '1 day'),
    'funnel', (select coalesce(jsonb_agg(jsonb_build_object('status', s, 'count', (select count(*) from leads where org_id = p_org and status = s))), '[]'::jsonb)
               from unnest(array['new','contacted','qualified','converted']::lead_status[]) s),
    'by_source', (select coalesce(jsonb_agg(x order by x->>'count' desc), '[]'::jsonb) from (
                   select jsonb_build_object('source', coalesce(ls.name, 'Unknown'), 'count', count(*)) x
                   from leads l left join lead_sources ls on ls.id = l.source_id where l.org_id = p_org group by ls.name) t),
    'by_stage', (select coalesce(jsonb_agg(jsonb_build_object('stage', s.name, 'kind', s.kind, 'count', coalesce(d.n, 0), 'value', coalesce(d.v, 0)) order by s.position), '[]'::jsonb)
                 from pipeline_stages s join pipelines p on p.id = s.pipeline_id and p.is_default
                 left join (select stage_id, count(*) n, sum(value) v from deals where org_id = p_org group by stage_id) d on d.stage_id = s.id
                 where s.org_id = p_org)
  );
$$;

-- Reports for a period. Employees automatically get their own numbers (RLS).
create or replace function public.crm_report(p_org uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security invoker set search_path = public as $$
  with l as (select * from leads where org_id = p_org and created_at >= p_from and created_at < p_to),
       d as (select * from deals where org_id = p_org),
       t as (select * from tasks where org_id = p_org and due_at >= p_from and due_at < p_to)
  select jsonb_build_object(
    'leads', (select count(*) from l),
    'converted', (select count(*) from l where status = 'converted'),
    'by_source', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(ls.name, 'Unknown'), 'count', c) order by c desc), '[]'::jsonb)
                  from (select source_id, count(*) c from l group by source_id) x left join lead_sources ls on ls.id = x.source_id),
    'by_status', (select coalesce(jsonb_agg(jsonb_build_object('name', status, 'count', c)), '[]'::jsonb)
                  from (select status, count(*) c from l group by status) x),
    'won', (select jsonb_build_object('count', count(*), 'value', coalesce(sum(value), 0)) from d where won_at >= p_from and won_at < p_to),
    'lost', (select jsonb_build_object('count', count(*), 'value', coalesce(sum(value), 0)) from d where lost_at >= p_from and lost_at < p_to),
    'won_by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'won', w, 'lost', lo) order by m), '[]'::jsonb) from (
                      select to_char(date_trunc('month', coalesce(won_at, lost_at) at time zone 'Asia/Kolkata'), 'YYYY-MM') m,
                             coalesce(sum(value) filter (where won_at is not null), 0) w,
                             coalesce(sum(value) filter (where lost_at is not null), 0) lo
                      from d where coalesce(won_at, lost_at) >= p_from and coalesce(won_at, lost_at) < p_to group by 1) x),
    'followups', (select jsonb_build_object('due', count(*), 'on_time', count(*) filter (where completed_at <= due_at),
                                            'late', count(*) filter (where completed_at > due_at),
                                            'open_overdue', count(*) filter (where completed_at is null and due_at < now()))
                  from t),
    'team', (select coalesce(jsonb_agg(row_to_json(x) order by x.value_won desc), '[]'::jsonb) from (
               select m.user_id, coalesce(p.full_name, p.email::text) as name,
                      (select count(*) from l where owner_id = m.user_id) as leads,
                      (select count(*) from d where owner_id = m.user_id and won_at >= p_from and won_at < p_to) as deals_won,
                      (select coalesce(sum(value), 0) from d where owner_id = m.user_id and won_at >= p_from and won_at < p_to) as value_won,
                      (select count(*) from tasks where org_id = p_org and assignee_id = m.user_id and completed_at >= p_from and completed_at < p_to) as tasks_done
               from memberships m left join profiles p on p.id = m.user_id
               where m.org_id = p_org and m.status = 'active'
                 and (public.has_permission(p_org, 'reports.view_team') or m.user_id = auth.uid())) x)
  );
$$;

-- Reminders: in-app notifications for due tasks and lead follow-ups. Returns what was sent so the
-- task-reminders Edge Function can email it. Service role only.
create or replace function public.crm_process_reminders() returns table (user_id uuid, email text, kind text, title text, due_at timestamptz, link text, org_name text)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
begin
  return query
  with due_tasks as (
    update tasks t set reminded_at = now()
    where t.reminded_at is null and t.status <> 'done' and t.deleted_at is null
      and coalesce(t.remind_at, t.due_at - interval '30 minutes') <= now()
      and t.due_at > now() - interval '1 day'
    returning t.*
  ), due_leads as (
    update leads l set follow_up_notified_at = now()
    where l.follow_up_notified_at is null and l.deleted_at is null and l.follow_up_at <= now() + interval '15 minutes'
      and l.status not in ('converted', 'lost', 'unqualified') and l.follow_up_at > now() - interval '1 day'
    returning l.*
  ), items as (
    select dt.org_id, dt.assignee_id as uid, 'task.reminder'::text as kind, dt.title, dt.due_at, 'tasks'::text as path from due_tasks dt
    union all
    select dl.org_id, dl.owner_id, 'lead.follow_up', dl.name, dl.follow_up_at, 'leads/' || dl.id from due_leads dl
  ), notified as (
    insert into notifications (org_id, user_id, kind, title, link, data)
    select i.org_id, i.uid, i.kind, left(i.title, 200), '/' || o.slug || '/crm/' || i.path,
           jsonb_build_object('title', i.title, 'due_at', i.due_at)
    from items i join organizations o on o.id = i.org_id
    join memberships m on m.org_id = i.org_id and m.user_id = i.uid and m.status = 'active'
    returning notifications.org_id, notifications.user_id, notifications.kind, notifications.data, notifications.link
  )
  select n.user_id, p.email::text, n.kind, n.data ->> 'title', (n.data ->> 'due_at')::timestamptz, n.link, o.name
  from notified n join profiles p on p.id = n.user_id join organizations o on o.id = n.org_id;
end $$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.lead_sources    enable row level security;
alter table public.tags            enable row level security;
alter table public.companies       enable row level security;
alter table public.contacts        enable row level security;
alter table public.leads           enable row level security;
alter table public.lead_tags       enable row level security;
alter table public.pipelines       enable row level security;
alter table public.pipeline_stages enable row level security;
alter table public.deals           enable row level security;
alter table public.tasks           enable row level security;
alter table public.activities      enable row level security;

-- Settings-like tables: everyone in the workspace reads; pipeline managers write.
create policy lead_sources_read  on public.lead_sources for select to authenticated using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm'));
create policy lead_sources_write on public.lead_sources for all to authenticated
  using (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'))
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'));
create policy tags_read  on public.tags for select to authenticated using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm'));
create policy tags_write on public.tags for all to authenticated
  using (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'))
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'));
create policy pipelines_read  on public.pipelines for select to authenticated using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm'));
create policy pipelines_write on public.pipelines for all to authenticated
  using (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'))
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'));
create policy stages_read  on public.pipeline_stages for select to authenticated using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm'));
create policy stages_write on public.pipeline_stages for all to authenticated
  using (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'))
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.pipeline.manage'));

-- Shared records: contacts & companies.
create policy companies_read on public.companies for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm') and deleted_at is null);
create policy companies_insert on public.companies for insert to authenticated
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.records.create') and created_by = auth.uid()
              and deleted_at is null and (owner_id is null or owner_id = auth.uid() or public.has_permission(org_id, 'crm.assign')));
create policy companies_update on public.companies for update to authenticated
  using (public.crm_can_write(org_id) and deleted_at is null
         and (public.has_permission(org_id, 'crm.leads.update_any') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.crm_can_write(org_id) and deleted_at is null);

create policy contacts_read on public.contacts for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm') and deleted_at is null);
create policy contacts_insert on public.contacts for insert to authenticated
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.records.create') and created_by = auth.uid()
              and deleted_at is null and (owner_id is null or owner_id = auth.uid() or public.has_permission(org_id, 'crm.assign')));
create policy contacts_update on public.contacts for update to authenticated
  using (public.crm_can_write(org_id) and deleted_at is null
         and (public.has_permission(org_id, 'crm.leads.update_any') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.crm_can_write(org_id) and deleted_at is null);

-- Owned records: leads, deals, tasks.
create policy leads_read on public.leads for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm') and deleted_at is null
         and (public.crm_reads_all(org_id) or owner_id = auth.uid() or created_by = auth.uid()));
create policy leads_insert on public.leads for insert to authenticated
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.records.create') and created_by = auth.uid()
              and deleted_at is null and status <> 'converted'
              and (owner_id = auth.uid() or public.has_permission(org_id, 'crm.assign')));
create policy leads_update on public.leads for update to authenticated
  using (public.crm_can_write(org_id) and deleted_at is null
         and (public.has_permission(org_id, 'crm.leads.update_any') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.crm_can_write(org_id) and deleted_at is null);

create policy deals_read on public.deals for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm') and deleted_at is null
         and (public.crm_reads_all(org_id) or owner_id = auth.uid() or created_by = auth.uid()));
create policy deals_insert on public.deals for insert to authenticated
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.records.create') and created_by = auth.uid()
              and deleted_at is null and (owner_id = auth.uid() or public.has_permission(org_id, 'crm.assign')));
create policy deals_update on public.deals for update to authenticated
  using (public.crm_can_write(org_id) and deleted_at is null
         and (public.has_permission(org_id, 'crm.leads.update_any') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.crm_can_write(org_id) and deleted_at is null);

create policy tasks_read on public.tasks for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm') and deleted_at is null
         and (public.crm_reads_all(org_id) or assignee_id = auth.uid() or created_by = auth.uid()));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (public.crm_can_write(org_id) and public.has_permission(org_id, 'crm.records.create') and created_by = auth.uid()
              and deleted_at is null and (assignee_id = auth.uid() or public.has_permission(org_id, 'crm.assign')));
create policy tasks_update on public.tasks for update to authenticated
  using (public.crm_can_write(org_id) and deleted_at is null
         and (public.has_permission(org_id, 'crm.leads.update_any') or assignee_id = auth.uid() or created_by = auth.uid()))
  with check (public.crm_can_write(org_id) and deleted_at is null);

create policy lead_tags_read on public.lead_tags for select to authenticated using (public.crm_can_read_lead(lead_id));
create policy lead_tags_write on public.lead_tags for all to authenticated
  using (public.crm_can_edit_lead(lead_id)) with check (public.crm_can_edit_lead(lead_id));

create policy activities_read on public.activities for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'crm')
         and (lead_id is null or public.crm_can_read_lead(lead_id))
         and (deal_id is null or public.crm_can_read_deal(deal_id)));
create policy activities_insert on public.activities for insert to authenticated
  with check (public.crm_can_write(org_id) and actor_id = auth.uid() and kind in ('note', 'call', 'email', 'meeting')
              and (lead_id is null or public.crm_can_read_lead(lead_id))
              and (deal_id is null or public.crm_can_read_deal(deal_id)));
create policy activities_delete on public.activities for delete to authenticated
  using (public.crm_can_write(org_id) and kind in ('note', 'call', 'email', 'meeting')
         and (actor_id = auth.uid() or public.has_permission(org_id, 'crm.leads.delete')));

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on public.lead_sources, public.tags, public.companies, public.contacts, public.leads, public.lead_tags,
              public.pipelines, public.pipeline_stages, public.deals, public.tasks, public.activities from anon, authenticated;

grant select on public.lead_sources, public.tags, public.companies, public.contacts, public.leads, public.lead_tags,
                public.pipelines, public.pipeline_stages, public.deals, public.tasks, public.activities to authenticated;
grant insert, update, delete on public.lead_sources, public.tags, public.pipelines, public.pipeline_stages, public.lead_tags to authenticated;
grant insert (org_id, name, industry, phone, email, website, gstin, address, notes, owner_id, created_by) on public.companies to authenticated;
grant update (name, industry, phone, email, website, gstin, address, notes, owner_id) on public.companies to authenticated;
grant insert (org_id, company_id, name, email, phone, designation, notes, owner_id, created_by) on public.contacts to authenticated;
grant update (company_id, name, email, phone, designation, notes, owner_id) on public.contacts to authenticated;
grant insert (org_id, name, phone, email, company_name, source_id, status, priority, owner_id, follow_up_at, notes, created_by) on public.leads to authenticated;
grant update (name, phone, email, company_name, source_id, status, priority, owner_id, follow_up_at, notes) on public.leads to authenticated;
grant insert (org_id, pipeline_id, stage_id, title, value, contact_id, company_id, lead_id, owner_id, expected_close, probability, lost_reason, position, created_by) on public.deals to authenticated;
grant update (pipeline_id, stage_id, title, value, contact_id, company_id, owner_id, expected_close, probability, lost_reason, position) on public.deals to authenticated;
grant insert (org_id, title, description, assignee_id, due_at, remind_at, priority, status, lead_id, contact_id, deal_id, created_by) on public.tasks to authenticated;
grant update (title, description, assignee_id, due_at, remind_at, priority, status, lead_id, contact_id, deal_id) on public.tasks to authenticated;
grant insert (org_id, kind, body, lead_id, contact_id, company_id, deal_id, actor_id) on public.activities to authenticated;
grant delete on public.activities to authenticated;

grant all on public.lead_sources, public.tags, public.companies, public.contacts, public.leads, public.lead_tags,
             public.pipelines, public.pipeline_stages, public.deals, public.tasks, public.activities to service_role;


-- Close everything first (functions are executable by PUBLIC unless revoked), then open what clients need.
revoke execute on function
  public.phone_key(text), public.crm_can_write(uuid), public.crm_reads_all(uuid), public.crm_can_read_lead(uuid),
  public.crm_can_edit_lead(uuid), public.crm_can_read_deal(uuid), public.crm_contact_usage(uuid),
  public.crm_guard_update(), public.crm_contact_limit(), public.deals_stage_rules(), public.tasks_completion(),
  public.leads_followup_reset(), public.crm_log_activity(), public.crm_pipeline_gate(), public.crm_setup_org(uuid),
  public.crm_on_org_created(), public.crm_soft_delete(text, uuid[]), public.convert_lead(uuid, boolean, text, numeric),
  public.import_leads(uuid, jsonb), public.export_leads(uuid), public.export_contacts(uuid), public.crm_search(uuid, text),
  public.crm_overview(uuid), public.crm_report(uuid, timestamptz, timestamptz), public.crm_process_reminders()
  from public, anon;
grant execute on function
  public.phone_key(text), public.crm_can_write(uuid), public.crm_reads_all(uuid), public.crm_can_read_lead(uuid),
  public.crm_can_edit_lead(uuid), public.crm_can_read_deal(uuid), public.crm_contact_usage(uuid),
  public.crm_soft_delete(text, uuid[]), public.convert_lead(uuid, boolean, text, numeric), public.import_leads(uuid, jsonb),
  public.export_leads(uuid), public.export_contacts(uuid), public.crm_search(uuid, text), public.crm_overview(uuid),
  public.crm_report(uuid, timestamptz, timestamptz)
  to authenticated;
revoke execute on function public.crm_process_reminders(), public.crm_setup_org(uuid) from authenticated;
grant execute on all functions in schema public to service_role;

-- CRM is live.
update public.modules set status = 'live' where key = 'crm';
