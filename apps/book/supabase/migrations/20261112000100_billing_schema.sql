-- =====================================================================
-- UXONIC Billing — quotations, invoices, payments, expenses, numbering, reports
--
-- Money: numeric(14,2). All tax/total arithmetic happens here (triggers) — the
-- browser only previews it. Issued documents are locked; invoices are never hard
-- deleted once issued (void keeps the number). Numbers are assigned when a
-- document is issued, per workspace / kind / Indian financial year, with a row
-- lock so there are no gaps or duplicates.
-- =====================================================================

create type public.invoice_status  as enum ('draft', 'sent', 'partially_paid', 'paid', 'overdue', 'void');
create type public.quote_status    as enum ('draft', 'sent', 'accepted', 'rejected', 'expired');
create type public.payment_method  as enum ('upi', 'bank_transfer', 'cash', 'card', 'cheque', 'other');
create type public.expense_status  as enum ('submitted', 'approved', 'rejected');

-- Billing settings additions.
alter table public.org_settings
  add column auto_reminders boolean not null default false,
  add column reminder_every_days int not null default 7 check (reminder_every_days between 1 and 60),
  add column quote_valid_days int not null default 15 check (quote_valid_days between 1 and 365);
grant update (auto_reminders, reminder_every_days, quote_valid_days) on public.org_settings to authenticated;

-- Companies carry a state for place of supply.
alter table public.companies add column state_code text check (state_code is null or state_code ~ '^[0-9]{2}$');
grant insert (state_code) on public.companies to authenticated;
grant update (state_code) on public.companies to authenticated;

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.fy_label(d date) returns text
language sql immutable set search_path = public as $$
  select case when extract(month from d) >= 4
              then extract(year from d)::int || '-' || lpad(((extract(year from d)::int + 1) % 100)::text, 2, '0')
              else (extract(year from d)::int - 1) || '-' || lpad((extract(year from d)::int % 100)::text, 2, '0') end;
$$;

create or replace function public.billing_today(p_org uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select timezone from organizations where id = p_org), 'Asia/Kolkata'))::date;
$$;

create or replace function public.billing_can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_member(p_org) and public.org_has_module(p_org, 'billing') and public.org_is_writable(p_org);
$$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.number_sequences (
  org_id     uuid not null references public.organizations (id) on delete cascade,
  kind       text not null check (kind in ('invoice', 'quotation')),
  fy         text not null check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  next_value int  not null default 1 check (next_value > 0),
  primary key (org_id, kind, fy)
);

-- Common header columns for quotations and invoices.
create table public.quotations (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations (id) on delete cascade,
  number               text,
  seq                  int,
  fy                   text,
  status               public.quote_status not null default 'draft',
  contact_id           uuid,
  company_id           uuid,
  deal_id              uuid,
  bill_to              jsonb not null default '{}'::jsonb check (jsonb_typeof(bill_to) = 'object'),
  place_of_supply      text not null check (place_of_supply ~ '^[0-9]{2}$'),
  issue_date           date not null,
  valid_until          date not null,
  notes                text check (notes is null or char_length(notes) <= 2000),
  terms                text check (terms is null or char_length(terms) <= 4000),
  subtotal             numeric(14,2) not null default 0,
  discount_total       numeric(14,2) not null default 0,
  taxable_total        numeric(14,2) not null default 0,
  cgst                 numeric(14,2) not null default 0,
  sgst                 numeric(14,2) not null default 0,
  igst                 numeric(14,2) not null default 0,
  round_off            numeric(6,2)  not null default 0,
  total                numeric(14,2) not null default 0,
  converted_invoice_id uuid,
  share_token          text unique default encode(extensions.gen_random_bytes(18), 'hex'),
  owner_id             uuid not null,
  created_by           uuid references auth.users (id) on delete set null,
  issued_at            timestamptz,
  sent_at              timestamptz,
  decided_at           timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, number),
  check (valid_until >= issue_date),
  foreign key (org_id, contact_id) references public.contacts (org_id, id) on delete set null (contact_id),
  foreign key (org_id, company_id) references public.companies (org_id, id) on delete set null (company_id),
  foreign key (org_id, deal_id) references public.deals (org_id, id) on delete set null (deal_id),
  foreign key (org_id, owner_id) references public.memberships (org_id, user_id)
);

create table public.invoices (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations (id) on delete cascade,
  number           text,
  seq              int,
  fy               text,
  status           public.invoice_status not null default 'draft',
  contact_id       uuid,
  company_id       uuid,
  deal_id          uuid,
  quotation_id     uuid,
  bill_to          jsonb not null default '{}'::jsonb check (jsonb_typeof(bill_to) = 'object'),
  place_of_supply  text not null check (place_of_supply ~ '^[0-9]{2}$'),
  issue_date       date not null,
  due_date         date not null,
  notes            text check (notes is null or char_length(notes) <= 2000),
  terms            text check (terms is null or char_length(terms) <= 4000),
  subtotal         numeric(14,2) not null default 0,
  discount_total   numeric(14,2) not null default 0,
  taxable_total    numeric(14,2) not null default 0,
  cgst             numeric(14,2) not null default 0,
  sgst             numeric(14,2) not null default 0,
  igst             numeric(14,2) not null default 0,
  round_off        numeric(6,2)  not null default 0,
  total            numeric(14,2) not null default 0,
  amount_paid      numeric(14,2) not null default 0,
  balance          numeric(14,2) generated always as (total - amount_paid) stored,
  share_token      text unique default encode(extensions.gen_random_bytes(18), 'hex'),
  owner_id         uuid not null,
  created_by       uuid references auth.users (id) on delete set null,
  issued_at        timestamptz,
  sent_at          timestamptz,
  last_reminded_at timestamptz,
  voided_at        timestamptz,
  void_reason      text check (void_reason is null or char_length(void_reason) <= 500),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, number),
  check (due_date >= issue_date),
  check (amount_paid >= 0 and amount_paid <= total),
  foreign key (org_id, contact_id) references public.contacts (org_id, id) on delete set null (contact_id),
  foreign key (org_id, company_id) references public.companies (org_id, id) on delete set null (company_id),
  foreign key (org_id, deal_id) references public.deals (org_id, id) on delete set null (deal_id),
  foreign key (org_id, quotation_id) references public.quotations (org_id, id) on delete set null (quotation_id),
  foreign key (org_id, owner_id) references public.memberships (org_id, user_id)
);

alter table public.quotations add foreign key (org_id, converted_invoice_id) references public.invoices (org_id, id) on delete set null (converted_invoice_id);

-- Line items: the same shape for both documents. Each line keeps its own snapshot
-- (description, rate, tax) so issued documents never change when prices do.
create table public.quotation_items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  document_id  uuid not null,
  position     int  not null default 0,
  description  text not null check (char_length(btrim(description)) between 1 and 500),
  hsn_sac      text check (hsn_sac is null or hsn_sac ~ '^[0-9]{4,8}$'),
  quantity     numeric(12,3) not null check (quantity > 0),
  unit         text check (unit is null or char_length(unit) <= 12),
  rate         numeric(14,2) not null check (rate >= 0),
  discount_pct numeric(5,2)  not null default 0 check (discount_pct between 0 and 100),
  tax_rate     numeric(5,2)  not null default 18 check (tax_rate in (0, 0.25, 3, 5, 12, 18, 28)),
  product_id   uuid,          -- reserved for UXONIC ERP products
  gross        numeric(14,2) not null default 0,
  discount     numeric(14,2) not null default 0,
  taxable      numeric(14,2) not null default 0,
  cgst         numeric(14,2) not null default 0,
  sgst         numeric(14,2) not null default 0,
  igst         numeric(14,2) not null default 0,
  amount       numeric(14,2) not null default 0,
  foreign key (org_id, document_id) references public.quotations (org_id, id) on delete cascade
);
create table public.invoice_items (like public.quotation_items including defaults including constraints);
alter table public.invoice_items add primary key (id);
alter table public.invoice_items add foreign key (org_id, document_id) references public.invoices (org_id, id) on delete cascade;

create table public.payments (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  invoice_id  uuid not null,
  amount      numeric(14,2) not null check (amount > 0),
  paid_on     date not null,
  method      public.payment_method not null default 'upi',
  reference   text check (reference is null or char_length(reference) <= 100),
  notes       text check (notes is null or char_length(notes) <= 500),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  foreign key (org_id, invoice_id) references public.invoices (org_id, id) on delete cascade
);

create table public.expense_categories (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  is_active  boolean not null default true,
  sort_order int not null default 0,
  unique (org_id, id)
);
create unique index expense_categories_name_uq on public.expense_categories (org_id, lower(name));

create table public.expenses (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  expense_date   date not null,
  category_id    uuid not null,
  vendor         text check (vendor is null or char_length(vendor) <= 160),
  amount         numeric(14,2) not null check (amount > 0),
  tax_amount     numeric(14,2) not null default 0 check (tax_amount >= 0),
  total          numeric(14,2) generated always as (amount + tax_amount) stored,
  payment_method public.payment_method not null default 'upi',
  reference      text check (reference is null or char_length(reference) <= 100),
  notes          text check (notes is null or char_length(notes) <= 1000),
  receipt_path   text,
  status         public.expense_status not null default 'submitted',
  submitted_by   uuid not null,
  decided_by     uuid references auth.users (id) on delete set null,
  decided_at     timestamptz,
  reject_reason  text check (reject_reason is null or char_length(reject_reason) <= 300),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (org_id, category_id) references public.expense_categories (org_id, id),
  foreign key (org_id, submitted_by) references public.memberships (org_id, user_id)
);

create index quotations_org_list on public.quotations (org_id, issue_date desc);
create index quotations_org_status on public.quotations (org_id, status);
create index quotations_contact on public.quotations (org_id, contact_id);
create index quotations_company on public.quotations (org_id, company_id);
create index invoices_org_list on public.invoices (org_id, issue_date desc);
create index invoices_org_status on public.invoices (org_id, status, due_date);
create index invoices_contact on public.invoices (org_id, contact_id);
create index invoices_company on public.invoices (org_id, company_id);
create index quotation_items_doc on public.quotation_items (document_id, position);
create index invoice_items_doc on public.invoice_items (document_id, position);
create index payments_invoice on public.payments (invoice_id);
create index payments_org_date on public.payments (org_id, paid_on desc);
create index expenses_org_date on public.expenses (org_id, expense_date desc);
create index expenses_org_status on public.expenses (org_id, status);

create trigger quotations_updated before update on public.quotations for each row execute function public.set_updated_at();
create trigger invoices_updated   before update on public.invoices   for each row execute function public.set_updated_at();
create trigger expenses_updated   before update on public.expenses   for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Calculation (mirrors packages/shared/src/billing.ts)
-- ---------------------------------------------------------------------
create or replace function public.billing_is_inter_state(p_org uuid, p_pos text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select o.state_code is not null and o.state_code <> p_pos from organizations o where o.id = p_org), false);
$$;

-- Per-line values (BEFORE INSERT/UPDATE on items).
create or replace function public.billing_line_values() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_pos text;
  v_inter boolean;
  v_half numeric;
begin
  if tg_table_name = 'invoice_items' then
    select place_of_supply into v_pos from invoices where id = new.document_id;
  else
    select place_of_supply into v_pos from quotations where id = new.document_id;
  end if;
  v_inter := public.billing_is_inter_state(new.org_id, v_pos);
  new.gross    := round(new.quantity * new.rate, 2);
  new.discount := round(new.gross * new.discount_pct / 100, 2);
  new.taxable  := new.gross - new.discount;
  v_half       := case when v_inter then 0 else round(new.taxable * new.tax_rate / 200, 2) end;
  new.cgst     := v_half;
  new.sgst     := v_half;
  new.igst     := case when v_inter then round(new.taxable * new.tax_rate / 100, 2) else 0 end;
  new.amount   := new.taxable + new.cgst + new.sgst + new.igst;
  return new;
end $$;
create trigger quotation_items_values before insert or update on public.quotation_items for each row execute function public.billing_line_values();
create trigger invoice_items_values   before insert or update on public.invoice_items   for each row execute function public.billing_line_values();

-- Header totals (AFTER any change to items).
create or replace function public.billing_recalc(p_kind text, p_doc uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  s record;
  v_exact numeric;
begin
  if p_kind = 'invoice' then
    select coalesce(sum(gross), 0) g, coalesce(sum(discount), 0) d, coalesce(sum(taxable), 0) t,
           coalesce(sum(cgst), 0) c, coalesce(sum(sgst), 0) sg, coalesce(sum(igst), 0) i
      into s from invoice_items where document_id = p_doc;
  else
    select coalesce(sum(gross), 0) g, coalesce(sum(discount), 0) d, coalesce(sum(taxable), 0) t,
           coalesce(sum(cgst), 0) c, coalesce(sum(sgst), 0) sg, coalesce(sum(igst), 0) i
      into s from quotation_items where document_id = p_doc;
  end if;
  v_exact := s.t + s.c + s.sg + s.i;
  perform set_config('app.billing_recalc', 'on', true);
  if p_kind = 'invoice' then
    update invoices set subtotal = s.g, discount_total = s.d, taxable_total = s.t, cgst = s.c, sgst = s.sg, igst = s.i,
                        total = round(v_exact, 0), round_off = round(v_exact, 0) - v_exact
    where id = p_doc;
  else
    update quotations set subtotal = s.g, discount_total = s.d, taxable_total = s.t, cgst = s.c, sgst = s.sg, igst = s.i,
                          total = round(v_exact, 0), round_off = round(v_exact, 0) - v_exact
    where id = p_doc;
  end if;
  perform set_config('app.billing_recalc', 'off', true);
end $$;

create or replace function public.billing_items_changed() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_kind text := case when tg_table_name = 'invoice_items' then 'invoice' else 'quotation' end;
begin
  if tg_op in ('UPDATE', 'DELETE') then perform public.billing_recalc(v_kind, old.document_id); end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.document_id <> old.document_id) then
    perform public.billing_recalc(v_kind, new.document_id);
  end if;
  return null;
end $$;
create trigger quotation_items_changed after insert or update or delete on public.quotation_items for each row execute function public.billing_items_changed();
create trigger invoice_items_changed   after insert or update or delete on public.invoice_items   for each row execute function public.billing_items_changed();

-- Changing the place of supply re-taxes every line.
create or replace function public.billing_pos_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'invoices' then
    update invoice_items set tax_rate = tax_rate where document_id = new.id;
  else
    update quotation_items set tax_rate = tax_rate where document_id = new.id;
  end if;
  return null;
end $$;
create trigger invoices_pos_changed after update of place_of_supply on public.invoices
  for each row when (old.place_of_supply is distinct from new.place_of_supply) execute function public.billing_pos_changed();
create trigger quotations_pos_changed after update of place_of_supply on public.quotations
  for each row when (old.place_of_supply is distinct from new.place_of_supply) execute function public.billing_pos_changed();

-- ---------------------------------------------------------------------
-- Locking: issued documents keep their content; only workflow columns move.
-- ---------------------------------------------------------------------
create or replace function public.billing_lock_document() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  allowed text[] := array['status', 'amount_paid', 'balance', 'sent_at', 'last_reminded_at', 'voided_at', 'void_reason',
                          'decided_at', 'converted_invoice_id', 'updated_at', 'share_token'];
  totals  text[] := array['subtotal', 'discount_total', 'taxable_total', 'cgst', 'sgst', 'igst', 'round_off', 'total'];
  diff jsonb;
  k text;
begin
  if new.org_id <> old.org_id or (to_jsonb(new) ->> 'created_by') is distinct from (to_jsonb(old) ->> 'created_by') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  -- Totals are written only by billing_recalc.
  if current_setting('app.billing_recalc', true) is distinct from 'on' then
    foreach k in array totals loop
      if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        raise exception using message = 'forbidden', errcode = '42501', hint = 'totals are calculated';
      end if;
    end loop;
  end if;
  if old.status::text <> 'draft' then
    for k in select key from jsonb_each(to_jsonb(new)) loop
      if not (k = any (allowed) or k = any (totals)) and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        raise exception using message = 'document_locked', errcode = 'P0001', hint = k;
      end if;
    end loop;
  end if;
  if auth.uid() is not null and new.owner_id is distinct from old.owner_id and not public.has_permission(new.org_id, 'billing.documents.manage') then
    raise exception using message = 'cannot_reassign', errcode = '42501';
  end if;
  return new;
end $$;
create trigger invoices_lock   before update on public.invoices   for each row execute function public.billing_lock_document();
create trigger quotations_lock before update on public.quotations for each row execute function public.billing_lock_document();

create or replace function public.billing_lock_items() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status text; v_doc uuid := coalesce(new.document_id, old.document_id);
begin
  if tg_table_name = 'invoice_items' then select status into v_status from invoices where id = v_doc;
  else select status into v_status from quotations where id = v_doc; end if;
  -- Re-taxing a draft (place of supply change) is the only item update allowed after creation by the system.
  if v_status is not null and v_status <> 'draft' then
    raise exception using message = 'document_locked', errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' and (new.org_id <> old.org_id or new.document_id <> old.document_id) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  return coalesce(new, old);
end $$;
create trigger quotation_items_lock before insert or update or delete on public.quotation_items for each row execute function public.billing_lock_items();
create trigger invoice_items_lock   before insert or update or delete on public.invoice_items   for each row execute function public.billing_lock_items();

-- Issued invoices are never deleted.
create or replace function public.billing_no_delete_issued() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.status::text <> 'draft' and exists (select 1 from organizations where id = old.org_id) then
    raise exception using message = 'document_locked', errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger invoices_no_delete   before delete on public.invoices   for each row execute function public.billing_no_delete_issued();
create trigger quotations_no_delete before delete on public.quotations for each row execute function public.billing_no_delete_issued();

-- ---------------------------------------------------------------------
-- Invoice status from payments and dates
-- ---------------------------------------------------------------------
create or replace function public.invoice_refresh(p_invoice uuid) returns void
language plpgsql security definer set search_path = public as $$
declare inv invoices%rowtype; v_paid numeric;
begin
  select * into inv from invoices where id = p_invoice for update;
  if not found or inv.status in ('draft', 'void') then return; end if;
  select coalesce(sum(amount), 0) into v_paid from payments where invoice_id = p_invoice;
  update invoices set
    amount_paid = v_paid,
    status = case
      when v_paid >= total then 'paid'
      when due_date < public.billing_today(org_id) then 'overdue'
      when v_paid > 0 then 'partially_paid'
      else 'sent' end::invoice_status
  where id = p_invoice;
end $$;

create or replace function public.payments_rules() returns trigger
language plpgsql security definer set search_path = public as $$
declare inv invoices%rowtype;
begin
  if tg_op in ('INSERT', 'UPDATE') then
    select * into inv from invoices where id = new.invoice_id for update;
    if inv.status in ('draft', 'void') then
      raise exception using message = 'invoice_not_payable', errcode = 'P0001';
    end if;
    if new.amount > inv.total - inv.amount_paid + (case when tg_op = 'UPDATE' then old.amount else 0 end) then
      raise exception using message = 'payment_exceeds_balance', errcode = 'P0001';
    end if;
    if new.paid_on > public.billing_today(new.org_id) then
      raise exception using message = 'payment_in_future', errcode = 'P0001';
    end if;
  end if;
  return coalesce(new, old);
end $$;
create trigger payments_rules before insert or update on public.payments for each row execute function public.payments_rules();

create or replace function public.payments_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.invoice_refresh(coalesce(new.invoice_id, old.invoice_id));
  return null;
end $$;
create trigger payments_changed after insert or update or delete on public.payments for each row execute function public.payments_changed();

-- Expenses: managers' own expenses are approved at once; only approvers decide.
create or replace function public.expenses_rules() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if public.has_permission(new.org_id, 'billing.expenses.approve') then
      new.status := 'approved'; new.decided_by := auth.uid(); new.decided_at := now();
    else
      new.status := 'submitted'; new.decided_by := null; new.decided_at := null;
    end if;
    return new;
  end if;
  if new.org_id <> old.org_id or new.submitted_by <> old.submitted_by then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if new.status is distinct from old.status then
    if auth.uid() is not null and not public.has_permission(new.org_id, 'billing.expenses.approve') then
      raise exception using message = 'forbidden', errcode = '42501';
    end if;
    new.decided_by := auth.uid(); new.decided_at := now();
    if new.status = 'rejected' and coalesce(btrim(new.reject_reason), '') = '' then
      raise exception using message = 'reject_reason_required', errcode = 'P0001';
    end if;
  elsif old.status <> 'submitted' and auth.uid() is not null and not public.has_permission(new.org_id, 'billing.expenses.approve') then
    raise exception using message = 'document_locked', errcode = 'P0001'; -- decided expenses are final for the submitter
  end if;
  return new;
end $$;
create trigger expenses_rules before insert or update on public.expenses for each row execute function public.expenses_rules();

-- Audit: invoices, payments (prompt §5.9), quotations.
create trigger audit_invoices   after insert or update or delete on public.invoices   for each row execute function public.audit_row();
create trigger audit_payments   after insert or update or delete on public.payments   for each row execute function public.audit_row();
create trigger audit_quotations after insert or update or delete on public.quotations for each row execute function public.audit_row();

-- ---------------------------------------------------------------------
-- Default expense categories
-- ---------------------------------------------------------------------
create or replace function public.billing_setup_org(p_org uuid) returns void
language sql security definer set search_path = public as $$
  insert into expense_categories (org_id, name, sort_order)
  select p_org, n, i from unnest(array['Rent', 'Salaries', 'Software & subscriptions', 'Internet & phone', 'Travel',
                                       'Marketing', 'Office supplies', 'Electricity', 'Professional fees', 'Other'])
    with ordinality as t(n, i)
  on conflict do nothing;
$$;
create or replace function public.billing_on_org_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.billing_setup_org(new.id); return new; end $$;
create trigger organizations_billing_setup after insert on public.organizations for each row execute function public.billing_on_org_created();
select public.billing_setup_org(id) from public.organizations;

-- ---------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------
-- Atomic save of a draft (header + all lines). SECURITY INVOKER: RLS applies to every row.
create or replace function public.save_billing_document(p_kind text, p_id uuid, p_header jsonb, p_items jsonb) returns uuid
language plpgsql volatile security invoker set search_path = public as $$
declare
  v_id uuid := p_id;
  v_org uuid := (p_header ->> 'org_id')::uuid;
  it jsonb;
  i int := 0;
begin
  if p_kind not in ('invoice', 'quotation') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200 then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;

  if p_kind = 'invoice' then
    if v_id is null then
      insert into invoices (org_id, contact_id, company_id, deal_id, quotation_id, bill_to, place_of_supply, issue_date, due_date, notes, terms, owner_id, created_by)
      values (v_org, (p_header ->> 'contact_id')::uuid, (p_header ->> 'company_id')::uuid, (p_header ->> 'deal_id')::uuid, (p_header ->> 'quotation_id')::uuid,
              coalesce(p_header -> 'bill_to', '{}'), p_header ->> 'place_of_supply', (p_header ->> 'issue_date')::date, (p_header ->> 'due_date')::date,
              p_header ->> 'notes', p_header ->> 'terms', coalesce((p_header ->> 'owner_id')::uuid, auth.uid()), auth.uid())
      returning id into v_id;
    else
      update invoices set contact_id = (p_header ->> 'contact_id')::uuid, company_id = (p_header ->> 'company_id')::uuid,
        bill_to = coalesce(p_header -> 'bill_to', '{}'), place_of_supply = p_header ->> 'place_of_supply',
        issue_date = (p_header ->> 'issue_date')::date, due_date = (p_header ->> 'due_date')::date,
        notes = p_header ->> 'notes', terms = p_header ->> 'terms'
      where id = v_id and status = 'draft';
      if not found then raise exception using message = 'document_locked', errcode = 'P0001'; end if;
      delete from invoice_items where document_id = v_id;
    end if;
    for it in select * from jsonb_array_elements(p_items) loop
      i := i + 1;
      insert into invoice_items (org_id, document_id, position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate)
      values ((select org_id from invoices where id = v_id), v_id, i, it ->> 'description', nullif(it ->> 'hsn_sac', ''), (it ->> 'quantity')::numeric,
              nullif(it ->> 'unit', ''), (it ->> 'rate')::numeric, coalesce((it ->> 'discount_pct')::numeric, 0), (it ->> 'tax_rate')::numeric);
    end loop;
  else
    if v_id is null then
      insert into quotations (org_id, contact_id, company_id, deal_id, bill_to, place_of_supply, issue_date, valid_until, notes, terms, owner_id, created_by)
      values (v_org, (p_header ->> 'contact_id')::uuid, (p_header ->> 'company_id')::uuid, (p_header ->> 'deal_id')::uuid,
              coalesce(p_header -> 'bill_to', '{}'), p_header ->> 'place_of_supply', (p_header ->> 'issue_date')::date, (p_header ->> 'due_date')::date,
              p_header ->> 'notes', p_header ->> 'terms', coalesce((p_header ->> 'owner_id')::uuid, auth.uid()), auth.uid())
      returning id into v_id;
    else
      update quotations set contact_id = (p_header ->> 'contact_id')::uuid, company_id = (p_header ->> 'company_id')::uuid,
        bill_to = coalesce(p_header -> 'bill_to', '{}'), place_of_supply = p_header ->> 'place_of_supply',
        issue_date = (p_header ->> 'issue_date')::date, valid_until = (p_header ->> 'due_date')::date,
        notes = p_header ->> 'notes', terms = p_header ->> 'terms'
      where id = v_id and status = 'draft';
      if not found then raise exception using message = 'document_locked', errcode = 'P0001'; end if;
      delete from quotation_items where document_id = v_id;
    end if;
    for it in select * from jsonb_array_elements(p_items) loop
      i := i + 1;
      insert into quotation_items (org_id, document_id, position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate)
      values ((select org_id from quotations where id = v_id), v_id, i, it ->> 'description', nullif(it ->> 'hsn_sac', ''), (it ->> 'quantity')::numeric,
              nullif(it ->> 'unit', ''), (it ->> 'rate')::numeric, coalesce((it ->> 'discount_pct')::numeric, 0), (it ->> 'tax_rate')::numeric);
    end loop;
  end if;
  return v_id;
end $$;

-- Assigns the next number (row-locked, so concurrent issues never collide or skip).
create or replace function public.billing_next_number(p_org uuid, p_kind text, p_date date) returns table (number text, seq int, fy text)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare v_fy text := public.fy_label(p_date); v_seq int; v_prefix text;
begin
  insert into number_sequences as ns (org_id, kind, fy, next_value) values (p_org, p_kind, v_fy, 2)
  on conflict (org_id, kind, fy) do update set next_value = ns.next_value + 1
  returning ns.next_value - 1 into v_seq;
  select case when p_kind = 'invoice' then invoice_prefix else quote_prefix end into v_prefix from org_settings where org_id = p_org;
  return query select coalesce(v_prefix, upper(left(p_kind, 3))) || '/' || v_fy || '/' || lpad(v_seq::text, 4, '0'), v_seq, v_fy;
end $$;

create or replace function public.issue_document(p_kind text, p_id uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  v_org uuid; v_status text; v_owner uuid; v_creator uuid; v_date date; v_total numeric; v_lines int;
  v_limit int; v_used int; n record;
begin
  if p_kind = 'invoice' then
    select org_id, status, owner_id, created_by, issue_date, total into v_org, v_status, v_owner, v_creator, v_date, v_total from invoices where id = p_id for update;
    select count(*) into v_lines from invoice_items where document_id = p_id;
  elsif p_kind = 'quotation' then
    select org_id, status, owner_id, created_by, issue_date, total into v_org, v_status, v_owner, v_creator, v_date, v_total from quotations where id = p_id for update;
    select count(*) into v_lines from quotation_items where document_id = p_id;
  else
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  if v_org is null or not public.billing_can_write(v_org)
     or not (public.has_permission(v_org, 'billing.documents.manage') or v_owner = auth.uid() or v_creator = auth.uid()) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if v_status <> 'draft' then raise exception using message = 'document_locked', errcode = 'P0001'; end if;
  if v_lines = 0 or v_total <= 0 then raise exception using message = 'document_empty', errcode = 'P0001'; end if;
  if (select state_code from organizations where id = v_org) is null then
    raise exception using message = 'org_state_required', errcode = 'P0001';
  end if;
  if p_kind = 'invoice' then
    select p.max_invoices_per_month into v_limit from subscriptions s join plans p on p.code = s.plan_code where s.org_id = v_org;
    select count(*) into v_used from invoices where org_id = v_org and issued_at >= date_trunc('month', now());
    if v_limit is not null and v_used >= v_limit then
      raise exception using message = 'invoice_limit_reached', errcode = 'P0001';
    end if;
  end if;

  select * into n from public.billing_next_number(v_org, p_kind, v_date);
  if p_kind = 'invoice' then
    update invoices set number = n.number, seq = n.seq, fy = n.fy, status = 'sent', issued_at = now() where id = p_id;
    perform public.invoice_refresh(p_id);
  else
    update quotations set number = n.number, seq = n.seq, fy = n.fy, status = 'sent', issued_at = now() where id = p_id;
  end if;
  return n.number;
end $$;

create or replace function public.decide_quotation(p_id uuid, p_status public.quote_status) returns void
language plpgsql volatile security definer set search_path = public as $$
declare q quotations%rowtype;
begin
  select * into q from quotations where id = p_id for update;
  if not found or not public.billing_can_write(q.org_id)
     or not (public.has_permission(q.org_id, 'billing.documents.manage') or q.owner_id = auth.uid() or q.created_by = auth.uid()) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if p_status not in ('accepted', 'rejected') or q.status not in ('sent', 'expired') then
    raise exception using message = 'invalid_status', errcode = 'P0001';
  end if;
  update quotations set status = p_status, decided_at = now() where id = p_id;
end $$;

-- Quote → draft invoice with the same lines.
create or replace function public.convert_quote_to_invoice(p_id uuid) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare q quotations%rowtype; v_inv uuid; v_terms int;
begin
  select * into q from quotations where id = p_id for update;
  if not found or not public.billing_can_write(q.org_id)
     or not (public.has_permission(q.org_id, 'billing.documents.manage') or q.owner_id = auth.uid() or q.created_by = auth.uid()) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if q.converted_invoice_id is not null then raise exception using message = 'already_converted', errcode = 'P0001'; end if;
  if q.status not in ('sent', 'accepted') then raise exception using message = 'invalid_status', errcode = 'P0001'; end if;
  select default_terms_days into v_terms from org_settings where org_id = q.org_id;
  insert into invoices (org_id, contact_id, company_id, deal_id, quotation_id, bill_to, place_of_supply, issue_date, due_date, notes, terms, owner_id, created_by)
  values (q.org_id, q.contact_id, q.company_id, q.deal_id, q.id, q.bill_to, q.place_of_supply, public.billing_today(q.org_id),
          public.billing_today(q.org_id) + coalesce(v_terms, 15), q.notes, q.terms, q.owner_id, auth.uid())
  returning id into v_inv;
  insert into invoice_items (org_id, document_id, position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate, product_id)
  select org_id, v_inv, position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate, product_id
  from quotation_items where document_id = q.id order by position;
  update quotations set converted_invoice_id = v_inv, status = 'accepted', decided_at = coalesce(decided_at, now()) where id = q.id;
  return v_inv;
end $$;

create or replace function public.void_invoice(p_id uuid, p_reason text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare inv invoices%rowtype;
begin
  select * into inv from invoices where id = p_id for update;
  if not found or not public.billing_can_write(inv.org_id) or not public.has_permission(inv.org_id, 'billing.invoices.void') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if inv.status in ('draft', 'void') then raise exception using message = 'invalid_status', errcode = 'P0001'; end if;
  if inv.amount_paid > 0 then raise exception using message = 'has_payments', errcode = 'P0001'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception using message = 'void_reason_required', errcode = 'P0001'; end if;
  update invoices set status = 'void', voided_at = now(), void_reason = left(btrim(p_reason), 500) where id = p_id;
end $$;

-- Customer statement: invoices (debits) and payments (credits) with a running balance.
create or replace function public.customer_statement(p_org uuid, p_contact uuid, p_company uuid)
returns table (entry_date date, kind text, ref text, invoice_id uuid, debit numeric, credit numeric, balance numeric)
language sql stable security invoker set search_path = public as $$
  with docs as (
    select id from invoices
    where org_id = p_org and status not in ('draft', 'void')
      and ((p_contact is not null and contact_id = p_contact) or (p_company is not null and company_id = p_company))
  ), e as (
    select i.issue_date d, 'invoice'::text k, i.number r, i.id inv, i.total dr, 0::numeric cr, i.issued_at ts from invoices i where i.id in (select id from docs)
    union all
    select p.paid_on, 'payment', coalesce(p.reference, initcap(replace(p.method::text, '_', ' '))), p.invoice_id, 0, p.amount, p.created_at
    from payments p where p.invoice_id in (select id from docs)
  )
  select d, k, r, inv, dr, cr, sum(dr - cr) over (order by d, ts rows unbounded preceding) from e order by d, ts;
$$;

-- Dashboard numbers (SECURITY INVOKER: callers see what RLS allows).
create or replace function public.billing_overview(p_org uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  with today as (select public.billing_today(p_org) t)
  select jsonb_build_object(
    'revenue_month', (select coalesce(sum(total), 0) from invoices, today where org_id = p_org and status <> 'void' and issued_at is not null and issue_date >= date_trunc('month', today.t)),
    'collected_month', (select coalesce(sum(amount), 0) from payments, today where org_id = p_org and paid_on >= date_trunc('month', today.t)),
    'outstanding', (select coalesce(sum(balance), 0) from invoices where org_id = p_org and status in ('sent', 'partially_paid', 'overdue')),
    'unpaid_count', (select count(*) from invoices where org_id = p_org and status in ('sent', 'partially_paid', 'overdue')),
    'overdue_amount', (select coalesce(sum(balance), 0) from invoices where org_id = p_org and status = 'overdue'),
    'overdue_count', (select count(*) from invoices where org_id = p_org and status = 'overdue'),
    'quotes_open', (select count(*) from quotations where org_id = p_org and status = 'sent'),
    'monthly', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m, 'YYYY-MM'),
                  'invoiced', (select coalesce(sum(total), 0) from invoices where org_id = p_org and status <> 'void' and issued_at is not null and date_trunc('month', issue_date) = m),
                  'collected', (select coalesce(sum(amount), 0) from payments where org_id = p_org and date_trunc('month', paid_on) = m)) order by m), '[]'::jsonb)
                from today, generate_series(date_trunc('month', today.t) - interval '11 months', date_trunc('month', today.t), interval '1 month') m),
    'overdue', (select coalesce(jsonb_agg(x order by x->>'due_date'), '[]'::jsonb) from (
                 select jsonb_build_object('id', id, 'number', number, 'customer', bill_to ->> 'name', 'due_date', due_date, 'balance', balance) x
                 from invoices where org_id = p_org and status = 'overdue' order by due_date limit 6) t)
  );
$$;

create or replace function public.billing_report(p_org uuid, p_from date, p_to date) returns jsonb
language sql stable security invoker set search_path = public as $$
  with inv as (select * from invoices where org_id = p_org and status not in ('draft', 'void') and issue_date >= p_from and issue_date < p_to),
       pay as (select * from payments where org_id = p_org and paid_on >= p_from and paid_on < p_to),
       exp as (select e.*, c.name cat from expenses e join expense_categories c on c.id = e.category_id
               where e.org_id = p_org and e.status = 'approved' and e.expense_date >= p_from and e.expense_date < p_to),
       today as (select public.billing_today(p_org) t),
       open as (select balance, (select t from today) - due_date as late from invoices where org_id = p_org and status in ('sent', 'partially_paid', 'overdue'))
  select jsonb_build_object(
    'sales', jsonb_build_object('count', (select count(*) from inv), 'taxable', (select coalesce(sum(taxable_total), 0) from inv), 'total', (select coalesce(sum(total), 0) from inv)),
    'tax', jsonb_build_object('cgst', (select coalesce(sum(cgst), 0) from inv), 'sgst', (select coalesce(sum(sgst), 0) from inv), 'igst', (select coalesce(sum(igst), 0) from inv)),
    'collections', (select coalesce(sum(amount), 0) from pay),
    'collections_by_method', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'amount', a)), '[]'::jsonb) from (select method, sum(amount) a from pay group by method) x),
    'by_month', (select coalesce(jsonb_agg(jsonb_build_object('month', m, 'sales', s, 'collected', c) order by m), '[]'::jsonb) from (
                  select m, coalesce((select sum(total) from inv where to_char(issue_date, 'YYYY-MM') = m), 0) s,
                            coalesce((select sum(amount) from pay where to_char(paid_on, 'YYYY-MM') = m), 0) c
                  from (select distinct to_char(issue_date, 'YYYY-MM') m from inv union select distinct to_char(paid_on, 'YYYY-MM') from pay) months) x),
    'ageing', jsonb_build_object(
       'current', (select coalesce(sum(balance), 0) from open where late <= 0),
       'd1_30', (select coalesce(sum(balance), 0) from open where late between 1 and 30),
       'd31_60', (select coalesce(sum(balance), 0) from open where late between 31 and 60),
       'd61_90', (select coalesce(sum(balance), 0) from open where late between 61 and 90),
       'd90_plus', (select coalesce(sum(balance), 0) from open where late > 90)),
    'expenses', jsonb_build_object('amount', (select coalesce(sum(amount), 0) from exp), 'tax', (select coalesce(sum(tax_amount), 0) from exp),
       'by_category', (select coalesce(jsonb_agg(jsonb_build_object('name', cat, 'amount', a) order by a desc), '[]'::jsonb) from (select cat, sum(amount) a from exp group by cat) x)),
    'profit', (select coalesce(sum(taxable_total), 0) from inv) - (select coalesce(sum(amount), 0) from exp)
  );
$$;

-- Daily job (service role): mark overdue invoices, expire quotes, pick invoices for automatic reminders.
create or replace function public.billing_daily() returns table (invoice_id uuid, org_id uuid, email text)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
begin
  update invoices i set status = 'overdue'
  where i.status in ('sent', 'partially_paid') and i.balance > 0 and i.due_date < public.billing_today(i.org_id);
  update quotations q set status = 'expired'
  where q.status = 'sent' and q.valid_until < public.billing_today(q.org_id);
  return query
  update invoices i set last_reminded_at = now()
  from org_settings s
  where s.org_id = i.org_id and s.auto_reminders and i.status = 'overdue' and i.balance > 0
    and coalesce(i.bill_to ->> 'email', '') <> ''
    and (i.last_reminded_at is null or i.last_reminded_at < now() - make_interval(days => s.reminder_every_days))
  returning i.id, i.org_id, i.bill_to ->> 'email';
end $$;

-- Public share link → document (used by the billing-share Edge Function with the service role).
create or replace function public.document_by_share_token(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('kind', 'invoice', 'id', id, 'org_id', org_id) from invoices where share_token = p_token and status not in ('draft', 'void')),
    (select jsonb_build_object('kind', 'quotation', 'id', id, 'org_id', org_id) from quotations where share_token = p_token and status <> 'draft'));
$$;

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.number_sequences   enable row level security;
alter table public.quotations         enable row level security;
alter table public.invoices           enable row level security;
alter table public.quotation_items    enable row level security;
alter table public.invoice_items      enable row level security;
alter table public.payments           enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expenses           enable row level security;

-- number_sequences: no client access (issue_document only).

-- Documents: managers/admins see all; others see what they own or created.
create policy quotations_read on public.quotations for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'billing')
         and (public.has_permission(org_id, 'billing.documents.manage') or owner_id = auth.uid() or created_by = auth.uid()));
create policy quotations_insert on public.quotations for insert to authenticated
  with check (public.billing_can_write(org_id) and public.org_has_feature(org_id, 'quotations')
              and public.has_permission(org_id, 'billing.documents.create') and created_by = auth.uid() and status = 'draft' and number is null
              and (owner_id = auth.uid() or public.has_permission(org_id, 'billing.documents.manage')));
create policy quotations_update on public.quotations for update to authenticated
  using (public.billing_can_write(org_id) and (public.has_permission(org_id, 'billing.documents.manage') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.billing_can_write(org_id));
create policy quotations_delete on public.quotations for delete to authenticated
  using (public.billing_can_write(org_id) and status = 'draft' and (public.has_permission(org_id, 'billing.documents.manage') or created_by = auth.uid()));

create policy invoices_read on public.invoices for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'billing')
         and (public.has_permission(org_id, 'billing.documents.manage') or owner_id = auth.uid() or created_by = auth.uid()));
create policy invoices_insert on public.invoices for insert to authenticated
  with check (public.billing_can_write(org_id) and public.org_has_feature(org_id, 'invoices')
              and public.has_permission(org_id, 'billing.documents.create') and created_by = auth.uid() and status = 'draft' and number is null
              and amount_paid = 0 and (owner_id = auth.uid() or public.has_permission(org_id, 'billing.documents.manage')));
create policy invoices_update on public.invoices for update to authenticated
  using (public.billing_can_write(org_id) and (public.has_permission(org_id, 'billing.documents.manage') or owner_id = auth.uid() or created_by = auth.uid()))
  with check (public.billing_can_write(org_id));
create policy invoices_delete on public.invoices for delete to authenticated
  using (public.billing_can_write(org_id) and status = 'draft' and (public.has_permission(org_id, 'billing.documents.manage') or created_by = auth.uid()));

-- Items follow their document.
create policy quotation_items_all on public.quotation_items for all to authenticated
  using (exists (select 1 from quotations q where q.id = document_id))
  with check (exists (select 1 from quotations q where q.id = document_id and q.org_id = quotation_items.org_id and public.billing_can_write(q.org_id)));
create policy invoice_items_all on public.invoice_items for all to authenticated
  using (exists (select 1 from invoices i where i.id = document_id))
  with check (exists (select 1 from invoices i where i.id = document_id and i.org_id = invoice_items.org_id and public.billing_can_write(i.org_id)));

create policy payments_read on public.payments for select to authenticated
  using (exists (select 1 from invoices i where i.id = invoice_id));
create policy payments_insert on public.payments for insert to authenticated
  with check (public.billing_can_write(org_id) and public.has_permission(org_id, 'billing.payments.record') and created_by = auth.uid()
              and exists (select 1 from invoices i where i.id = invoice_id and i.org_id = payments.org_id));
create policy payments_update on public.payments for update to authenticated
  using (public.billing_can_write(org_id) and public.has_permission(org_id, 'billing.payments.record'))
  with check (public.billing_can_write(org_id) and public.has_permission(org_id, 'billing.payments.record'));
create policy payments_delete on public.payments for delete to authenticated
  using (public.billing_can_write(org_id) and public.has_permission(org_id, 'billing.payments.record'));

create policy expense_categories_read on public.expense_categories for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'billing'));
create policy expense_categories_write on public.expense_categories for all to authenticated
  using (public.billing_can_write(org_id) and public.has_permission(org_id, 'billing.settings.manage'))
  with check (public.billing_can_write(org_id) and public.has_permission(org_id, 'billing.settings.manage'));

create policy expenses_read on public.expenses for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'billing')
         and (public.has_permission(org_id, 'billing.expenses.approve') or submitted_by = auth.uid()));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.billing_can_write(org_id) and public.org_has_feature(org_id, 'expenses')
              and public.has_permission(org_id, 'billing.expenses.submit') and submitted_by = auth.uid());
create policy expenses_update on public.expenses for update to authenticated
  using (public.billing_can_write(org_id) and (public.has_permission(org_id, 'billing.expenses.approve') or submitted_by = auth.uid()))
  with check (public.billing_can_write(org_id));
create policy expenses_delete on public.expenses for delete to authenticated
  using (public.billing_can_write(org_id) and (public.has_permission(org_id, 'billing.expenses.approve') or (submitted_by = auth.uid() and status = 'submitted')));

-- ---------------------------------------------------------------------
-- Storage: expense receipts in org-assets under <org>/receipts/<user>/…
-- Readable by approvers and by the uploader; logo rules stay as they were.
-- ---------------------------------------------------------------------
-- The Phase 1 rule let every member read every file in the workspace folder; receipts are private.
drop policy org_assets_read on storage.objects;
create policy org_assets_read on storage.objects for select to authenticated
  using (bucket_id = 'org-assets' and (storage.foldername(name))[2] is distinct from 'receipts'
         and public.is_org_member(public.storage_object_org(name)));
create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'org-assets' and (storage.foldername(name))[2] = 'receipts'
         and public.is_org_member(public.storage_object_org(name))
         and (public.has_permission(public.storage_object_org(name), 'billing.expenses.approve') or (storage.foldername(name))[3] = auth.uid()::text));
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'org-assets' and (storage.foldername(name))[2] = 'receipts' and (storage.foldername(name))[3] = auth.uid()::text
              and public.billing_can_write(public.storage_object_org(name)));
update storage.buckets set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'application/pdf'], file_size_limit = 5242880
where id = 'org-assets';

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on public.number_sequences, public.quotations, public.invoices, public.quotation_items, public.invoice_items,
              public.payments, public.expense_categories, public.expenses from anon, authenticated;
grant select on public.quotations, public.invoices, public.quotation_items, public.invoice_items, public.payments,
                public.expense_categories, public.expenses to authenticated;
grant insert (org_id, contact_id, company_id, deal_id, bill_to, place_of_supply, issue_date, valid_until, notes, terms, owner_id, created_by) on public.quotations to authenticated;
grant update (contact_id, company_id, deal_id, bill_to, place_of_supply, issue_date, valid_until, notes, terms, owner_id, sent_at) on public.quotations to authenticated;
grant insert (org_id, contact_id, company_id, deal_id, quotation_id, bill_to, place_of_supply, issue_date, due_date, notes, terms, owner_id, created_by) on public.invoices to authenticated;
grant update (contact_id, company_id, deal_id, bill_to, place_of_supply, issue_date, due_date, notes, terms, owner_id, sent_at, last_reminded_at) on public.invoices to authenticated;
grant delete on public.quotations, public.invoices to authenticated;
grant insert (org_id, document_id, position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate) on public.quotation_items, public.invoice_items to authenticated;
grant update (position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate) on public.quotation_items, public.invoice_items to authenticated;
grant delete on public.quotation_items, public.invoice_items to authenticated;
grant insert (org_id, invoice_id, amount, paid_on, method, reference, notes, created_by) on public.payments to authenticated;
grant update (amount, paid_on, method, reference, notes) on public.payments to authenticated;
grant delete on public.payments to authenticated;
grant insert, update, delete on public.expense_categories to authenticated;
grant insert (org_id, expense_date, category_id, vendor, amount, tax_amount, payment_method, reference, notes, receipt_path, submitted_by) on public.expenses to authenticated;
grant update (expense_date, category_id, vendor, amount, tax_amount, payment_method, reference, notes, receipt_path, status, reject_reason) on public.expenses to authenticated;
grant delete on public.expenses to authenticated;
grant all on public.number_sequences, public.quotations, public.invoices, public.quotation_items, public.invoice_items,
             public.payments, public.expense_categories, public.expenses to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.invitation_preview(text) to anon;
grant execute on function
  public.fy_label(date), public.billing_today(uuid), public.billing_can_write(uuid), public.billing_is_inter_state(uuid, text),
  public.save_billing_document(text, uuid, jsonb, jsonb), public.issue_document(text, uuid), public.decide_quotation(uuid, public.quote_status),
  public.convert_quote_to_invoice(uuid), public.void_invoice(uuid, text), public.customer_statement(uuid, uuid, uuid),
  public.billing_overview(uuid), public.billing_report(uuid, date, date)
  to authenticated;
revoke execute on function public.billing_daily(), public.document_by_share_token(text), public.billing_next_number(uuid, text, date),
  public.billing_recalc(text, uuid), public.invoice_refresh(uuid), public.billing_setup_org(uuid) from authenticated;
grant execute on all functions in schema public to service_role;

-- Billing is live.
update public.modules set status = 'live' where key = 'billing';
