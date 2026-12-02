-- =====================================================================
-- UXONIC ERP — products & services, godowns/branches, stock, suppliers, purchase orders
--
-- Stock is a ledger: every change is a row in stock_movements (never edited or
-- deleted; corrections are new adjustment rows). stock_levels is kept in step by
-- a trigger. Issuing an invoice takes stock out of its godown; voiding puts it back.
-- Line items keep their own description/rate snapshot, so old invoices never change.
-- =====================================================================

create type public.product_type     as enum ('goods', 'service');
create type public.movement_type    as enum ('opening', 'purchase_in', 'sale_out', 'sale_return', 'adjustment_in', 'adjustment_out', 'transfer_in', 'transfer_out');
create type public.po_status        as enum ('draft', 'ordered', 'partially_received', 'received', 'cancelled');

alter table public.org_settings add column po_prefix text not null default 'PO' check (po_prefix ~ '^[A-Z0-9/-]{1,12}$');
grant update (po_prefix) on public.org_settings to authenticated;

alter table public.number_sequences drop constraint number_sequences_kind_check;
alter table public.number_sequences add constraint number_sequences_kind_check check (kind in ('invoice', 'quotation', 'purchase_order'));

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.product_categories (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create unique index product_categories_name_uq on public.product_categories (org_id, lower(name));

create table public.warehouses (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  code       text check (code is null or code ~ '^[A-Z0-9-]{1,10}$'),
  address    jsonb not null default '{}'::jsonb check (jsonb_typeof(address) = 'object'),
  state_code text check (state_code is null or state_code ~ '^[0-9]{2}$'),
  is_default boolean not null default false,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create unique index warehouses_one_default on public.warehouses (org_id) where is_default;
create unique index warehouses_name_uq on public.warehouses (org_id, lower(name));

create table public.products (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  type           public.product_type not null default 'goods',
  name           text not null check (char_length(btrim(name)) between 1 and 160),
  sku            text check (sku is null or sku ~ '^[A-Za-z0-9._/-]{1,40}$'),
  barcode        text check (barcode is null or barcode ~ '^[0-9A-Za-z-]{4,40}$'),
  category_id    uuid,
  unit           text not null default 'nos' check (char_length(unit) between 1 and 12),
  hsn_sac        text check (hsn_sac is null or hsn_sac ~ '^[0-9]{4,8}$'),
  tax_rate       numeric(5,2) not null default 18 check (tax_rate in (0, 0.25, 3, 5, 12, 18, 28)),
  sale_price     numeric(14,2) not null default 0 check (sale_price >= 0),
  purchase_price numeric(14,2) not null default 0 check (purchase_price >= 0),
  track_stock    boolean not null default true,
  reorder_level  numeric(14,3) not null default 0 check (reorder_level >= 0),
  description    text check (description is null or char_length(description) <= 2000),
  is_active      boolean not null default true,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, category_id) references public.product_categories (org_id, id) on delete set null (category_id),
  check (type = 'goods' or not track_stock)
);
create unique index products_sku_uq on public.products (org_id, lower(sku)) where sku is not null;
create unique index products_barcode_uq on public.products (org_id, barcode) where barcode is not null;
create index products_org_name on public.products (org_id, name);
create index products_name_trgm on public.products using gin (name extensions.gin_trgm_ops);

create table public.stock_levels (
  org_id       uuid not null,
  product_id   uuid not null,
  warehouse_id uuid not null,
  quantity     numeric(14,3) not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (product_id, warehouse_id),
  foreign key (org_id, product_id) references public.products (org_id, id) on delete cascade,
  foreign key (org_id, warehouse_id) references public.warehouses (org_id, id) on delete cascade
);
create index stock_levels_org on public.stock_levels (org_id, warehouse_id);

create table public.stock_movements (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  product_id   uuid not null,
  warehouse_id uuid not null,
  type         public.movement_type not null,
  quantity     numeric(14,3) not null check (quantity > 0),     -- always positive; the type gives the direction
  unit_cost    numeric(14,2) check (unit_cost is null or unit_cost >= 0),
  source_type  text check (source_type in ('invoice', 'purchase_order', 'transfer', 'manual')),
  source_id    uuid,
  transfer_id  uuid,
  note         text check (note is null or char_length(note) <= 500),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  foreign key (org_id, product_id) references public.products (org_id, id) on delete cascade,
  foreign key (org_id, warehouse_id) references public.warehouses (org_id, id) on delete cascade
);
create index stock_movements_product on public.stock_movements (org_id, product_id, created_at desc);
create index stock_movements_org_date on public.stock_movements (org_id, created_at desc);
create index stock_movements_source on public.stock_movements (source_type, source_id);

create table public.suppliers (
  id             uuid primary key default gen_random_uuid(),
  org_id         uuid not null references public.organizations (id) on delete cascade,
  name           text not null check (char_length(btrim(name)) between 1 and 160),
  contact_person text check (contact_person is null or char_length(contact_person) <= 120),
  phone          text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  email          extensions.citext check (email is null or email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  gstin          text check (gstin is null or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'),
  state_code     text check (state_code is null or state_code ~ '^[0-9]{2}$'),
  address        jsonb not null default '{}'::jsonb check (jsonb_typeof(address) = 'object'),
  notes          text check (notes is null or char_length(notes) <= 2000),
  is_active      boolean not null default true,
  created_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (org_id, id)
);
create index suppliers_org_name on public.suppliers (org_id, name);

create table public.purchase_orders (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  number        text,
  seq           int,
  fy            text,
  status        public.po_status not null default 'draft',
  supplier_id   uuid not null,
  warehouse_id  uuid not null,
  order_date    date not null,
  expected_date date,
  notes         text check (notes is null or char_length(notes) <= 2000),
  subtotal      numeric(14,2) not null default 0,
  tax_total     numeric(14,2) not null default 0,
  total         numeric(14,2) not null default 0,
  created_by    uuid references auth.users (id) on delete set null,
  ordered_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, number),
  check (expected_date is null or expected_date >= order_date),
  foreign key (org_id, supplier_id) references public.suppliers (org_id, id),
  foreign key (org_id, warehouse_id) references public.warehouses (org_id, id)
);
create index purchase_orders_org on public.purchase_orders (org_id, order_date desc);

create table public.purchase_order_items (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null,
  po_id        uuid not null,
  position     int not null default 0,
  product_id   uuid not null,
  description  text not null check (char_length(btrim(description)) between 1 and 500),
  quantity     numeric(14,3) not null check (quantity > 0),
  received_qty numeric(14,3) not null default 0 check (received_qty >= 0),
  rate         numeric(14,2) not null check (rate >= 0),
  tax_rate     numeric(5,2) not null default 18 check (tax_rate in (0, 0.25, 3, 5, 12, 18, 28)),
  amount       numeric(14,2) generated always as (round(quantity * rate * (1 + tax_rate / 100), 2)) stored,
  foreign key (org_id, po_id) references public.purchase_orders (org_id, id) on delete cascade,
  foreign key (org_id, product_id) references public.products (org_id, id),
  check (received_qty <= quantity)
);
create index purchase_order_items_po on public.purchase_order_items (po_id, position);

-- Billing lines can point at a product (same workspace), and an invoice can say which godown it ships from.
alter table public.invoice_items   add foreign key (org_id, product_id) references public.products (org_id, id) on delete set null (product_id);
alter table public.quotation_items add foreign key (org_id, product_id) references public.products (org_id, id) on delete set null (product_id);
alter table public.invoices add column warehouse_id uuid;
alter table public.invoices add foreign key (org_id, warehouse_id) references public.warehouses (org_id, id) on delete set null (warehouse_id);
grant insert (product_id) on public.invoice_items, public.quotation_items to authenticated;
grant update (product_id) on public.invoice_items, public.quotation_items to authenticated;
grant insert (warehouse_id) on public.invoices to authenticated;
grant update (warehouse_id) on public.invoices to authenticated;

create trigger products_updated        before update on public.products        for each row execute function public.set_updated_at();
create trigger suppliers_updated       before update on public.suppliers       for each row execute function public.set_updated_at();
create trigger purchase_orders_updated before update on public.purchase_orders for each row execute function public.set_updated_at();
create trigger audit_products        after insert or update or delete on public.products        for each row execute function public.audit_row();
create trigger audit_purchase_orders after insert or update or delete on public.purchase_orders for each row execute function public.audit_row();

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.erp_can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_member(p_org) and public.org_has_module(p_org, 'erp') and public.org_is_writable(p_org);
$$;

create or replace function public.erp_default_warehouse(p_org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from warehouses where org_id = p_org and is_default limit 1;
$$;

-- ---------------------------------------------------------------------
-- Stock ledger
-- ---------------------------------------------------------------------
create or replace function public.stock_movement_applied() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_sign int := case when new.type in ('opening', 'purchase_in', 'sale_return', 'adjustment_in', 'transfer_in') then 1 else -1 end;
  v_now numeric;
  v_track boolean;
begin
  select track_stock into v_track from products where id = new.product_id;
  if not v_track then
    raise exception using message = 'not_stock_item', errcode = 'P0001';
  end if;
  insert into stock_levels as sl (org_id, product_id, warehouse_id, quantity)
  values (new.org_id, new.product_id, new.warehouse_id, v_sign * new.quantity)
  on conflict (product_id, warehouse_id) do update set quantity = sl.quantity + v_sign * new.quantity, updated_at = now()
  returning quantity into v_now;
  -- Manual stock-out and transfers can't take more than is there; sales may go negative (stock not entered yet).
  if v_now < 0 and new.type in ('adjustment_out', 'transfer_out') then
    raise exception using message = 'insufficient_stock', errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger stock_movements_apply after insert on public.stock_movements for each row execute function public.stock_movement_applied();

create or replace function public.stock_movement_immutable() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' and not exists (select 1 from organizations where id = old.org_id) then return old; end if; -- workspace deletion
  raise exception using message = 'stock_ledger_locked', errcode = 'P0001', hint = 'Record an adjustment instead';
end $$;
create trigger stock_movements_immutable before update or delete on public.stock_movements for each row execute function public.stock_movement_immutable();

-- Manual stock change: in / out / adjust to a counted quantity / transfer between godowns.
create or replace function public.record_stock(
  p_product uuid, p_warehouse uuid, p_kind text, p_quantity numeric, p_note text default null, p_to_warehouse uuid default null, p_unit_cost numeric default null
) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  p products%rowtype;
  v_have numeric;
  v_diff numeric;
  v_transfer uuid := gen_random_uuid();
begin
  select * into p from products where id = p_product;
  if not found or not public.erp_can_write(p.org_id) or not public.has_permission(p.org_id, 'erp.stock.adjust') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if not exists (select 1 from warehouses where id = p_warehouse and org_id = p.org_id)
     or (p_to_warehouse is not null and not exists (select 1 from warehouses where id = p_to_warehouse and org_id = p.org_id)) then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  if p_quantity is null or p_quantity < 0 or (p_kind <> 'count' and p_quantity = 0) then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;

  if p_kind = 'in' then
    insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, unit_cost, source_type, note, created_by)
    values (p.org_id, p.id, p_warehouse, 'adjustment_in', p_quantity, p_unit_cost, 'manual', p_note, auth.uid());
  elsif p_kind = 'opening' then
    insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, unit_cost, source_type, note, created_by)
    values (p.org_id, p.id, p_warehouse, 'opening', p_quantity, coalesce(p_unit_cost, p.purchase_price), 'manual', p_note, auth.uid());
  elsif p_kind = 'out' then
    insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, source_type, note, created_by)
    values (p.org_id, p.id, p_warehouse, 'adjustment_out', p_quantity, 'manual', p_note, auth.uid());
  elsif p_kind = 'count' then
    select coalesce((select quantity from stock_levels where product_id = p.id and warehouse_id = p_warehouse), 0) into v_have;
    v_diff := p_quantity - v_have;
    if v_diff > 0 then
      insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, source_type, note, created_by)
      values (p.org_id, p.id, p_warehouse, 'adjustment_in', v_diff, 'manual', coalesce(p_note, 'Stock count'), auth.uid());
    elsif v_diff < 0 then
      insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, source_type, note, created_by)
      values (p.org_id, p.id, p_warehouse, 'adjustment_out', -v_diff, 'manual', coalesce(p_note, 'Stock count'), auth.uid());
    end if;
  elsif p_kind = 'transfer' then
    if p_to_warehouse is null or p_to_warehouse = p_warehouse then raise exception using message = 'invalid_input', errcode = '22023'; end if;
    insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, source_type, transfer_id, note, created_by)
    values (p.org_id, p.id, p_warehouse, 'transfer_out', p_quantity, 'transfer', v_transfer, p_note, auth.uid()),
           (p.org_id, p.id, p_to_warehouse, 'transfer_in', p_quantity, 'transfer', v_transfer, p_note, auth.uid());
  else
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
end $$;

-- Billing → stock: issuing an invoice takes goods out; voiding brings them back. Only when the workspace has ERP.
create or replace function public.erp_invoice_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_wh uuid;
begin
  if not public.org_has_module(new.org_id, 'erp') then return new; end if;
  if old.status = 'draft' and new.status <> 'draft' and new.status <> 'void' then
    v_wh := coalesce(new.warehouse_id, public.erp_default_warehouse(new.org_id));
    if v_wh is null then return new; end if;
    insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, unit_cost, source_type, source_id, note, created_by)
    select new.org_id, ii.product_id, v_wh, 'sale_out', sum(ii.quantity), null, 'invoice', new.id, new.number, auth.uid()
    from invoice_items ii join products pr on pr.id = ii.product_id
    where ii.document_id = new.id and pr.track_stock
    group by ii.product_id;
  elsif new.status = 'void' and old.status <> 'void' then
    insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, source_type, source_id, note, created_by)
    select org_id, product_id, warehouse_id, 'sale_return', quantity, 'invoice', new.id, 'Void ' || coalesce(new.number, ''), auth.uid()
    from stock_movements where source_type = 'invoice' and source_id = new.id and type = 'sale_out';
  end if;
  return new;
end $$;
create trigger invoices_erp_stock after update of status on public.invoices for each row execute function public.erp_invoice_stock();

-- ---------------------------------------------------------------------
-- Purchase orders
-- ---------------------------------------------------------------------
create or replace function public.po_recalc() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_po uuid := coalesce(new.po_id, old.po_id);
begin
  update purchase_orders po set
    subtotal = coalesce((select sum(round(quantity * rate, 2)) from purchase_order_items where po_id = v_po), 0),
    total = coalesce((select sum(amount) from purchase_order_items where po_id = v_po), 0),
    tax_total = coalesce((select sum(amount) - sum(round(quantity * rate, 2)) from purchase_order_items where po_id = v_po), 0)
  where po.id = v_po;
  return null;
end $$;
create trigger purchase_order_items_recalc after insert or update or delete on public.purchase_order_items for each row execute function public.po_recalc();

create or replace function public.po_lock_items() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_status po_status;
begin
  select status into v_status from purchase_orders where id = coalesce(new.po_id, old.po_id);
  -- receiving only moves received_qty (done by receive_purchase_order as definer)
  if v_status is not null and v_status <> 'draft' and current_setting('app.po_receive', true) is distinct from 'on' then
    raise exception using message = 'document_locked', errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger purchase_order_items_lock before insert or update or delete on public.purchase_order_items for each row execute function public.po_lock_items();

create or replace function public.save_purchase_order(p_id uuid, p_header jsonb, p_items jsonb) returns uuid
language plpgsql volatile security invoker set search_path = public as $$
declare v_id uuid := p_id; v_org uuid := (p_header ->> 'org_id')::uuid; it jsonb; i int := 0;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200 then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  if v_id is null then
    insert into purchase_orders (org_id, supplier_id, warehouse_id, order_date, expected_date, notes, created_by)
    values (v_org, (p_header ->> 'supplier_id')::uuid, (p_header ->> 'warehouse_id')::uuid, (p_header ->> 'order_date')::date,
            nullif(p_header ->> 'expected_date', '')::date, p_header ->> 'notes', auth.uid())
    returning id into v_id;
  else
    update purchase_orders set supplier_id = (p_header ->> 'supplier_id')::uuid, warehouse_id = (p_header ->> 'warehouse_id')::uuid,
      order_date = (p_header ->> 'order_date')::date, expected_date = nullif(p_header ->> 'expected_date', '')::date, notes = p_header ->> 'notes'
    where id = v_id and status = 'draft';
    if not found then raise exception using message = 'document_locked', errcode = 'P0001'; end if;
    delete from purchase_order_items where po_id = v_id;
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    i := i + 1;
    insert into purchase_order_items (org_id, po_id, position, product_id, description, quantity, rate, tax_rate)
    values ((select org_id from purchase_orders where id = v_id), v_id, i, (it ->> 'product_id')::uuid, it ->> 'description',
            (it ->> 'quantity')::numeric, (it ->> 'rate')::numeric, (it ->> 'tax_rate')::numeric);
  end loop;
  return v_id;
end $$;

create or replace function public.order_purchase_order(p_id uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare po purchase_orders%rowtype; n record;
begin
  select * into po from purchase_orders where id = p_id for update;
  if not found or not public.erp_can_write(po.org_id) or not public.has_permission(po.org_id, 'erp.purchases.manage') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if po.status <> 'draft' then raise exception using message = 'document_locked', errcode = 'P0001'; end if;
  if not exists (select 1 from purchase_order_items where po_id = p_id) then raise exception using message = 'document_empty', errcode = 'P0001'; end if;
  select * into n from public.billing_next_number(po.org_id, 'purchase_order', po.order_date);
  update purchase_orders set number = n.number, seq = n.seq, fy = n.fy, status = 'ordered', ordered_at = now() where id = p_id;
  return n.number;
end $$;

-- Goods received: [{ "item_id": "...", "quantity": 5 }]
create or replace function public.receive_purchase_order(p_id uuid, p_lines jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
declare po purchase_orders%rowtype; l jsonb; it purchase_order_items%rowtype; v_qty numeric; v_any boolean := false;
begin
  select * into po from purchase_orders where id = p_id for update;
  if not found or not public.erp_can_write(po.org_id) or not public.has_permission(po.org_id, 'erp.purchases.manage') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if po.status not in ('ordered', 'partially_received') then raise exception using message = 'invalid_status', errcode = 'P0001'; end if;
  perform set_config('app.po_receive', 'on', true);
  for l in select * from jsonb_array_elements(p_lines) loop
    v_qty := (l ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then continue; end if;
    select * into it from purchase_order_items where id = (l ->> 'item_id')::uuid and po_id = p_id for update;
    if not found then raise exception using message = 'invalid_input', errcode = '22023'; end if;
    if it.received_qty + v_qty > it.quantity then raise exception using message = 'over_receipt', errcode = 'P0001'; end if;
    update purchase_order_items set received_qty = received_qty + v_qty where id = it.id;
    if (select track_stock from products where id = it.product_id) then
      insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, unit_cost, source_type, source_id, note, created_by)
      values (po.org_id, it.product_id, po.warehouse_id, 'purchase_in', v_qty, it.rate, 'purchase_order', po.id, po.number, auth.uid());
    end if;
    v_any := true;
  end loop;
  perform set_config('app.po_receive', 'off', true);
  if not v_any then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  update purchase_orders set status = case
      when not exists (select 1 from purchase_order_items where po_id = p_id and received_qty < quantity) then 'received'
      else 'partially_received' end::po_status
  where id = p_id;
end $$;

create or replace function public.cancel_purchase_order(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare po purchase_orders%rowtype;
begin
  select * into po from purchase_orders where id = p_id for update;
  if not found or not public.erp_can_write(po.org_id) or not public.has_permission(po.org_id, 'erp.purchases.manage') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if po.status not in ('draft', 'ordered') then raise exception using message = 'invalid_status', errcode = 'P0001'; end if;
  update purchase_orders set status = 'cancelled' where id = p_id;
end $$;

-- Purchase order numbers: PO/2026-27/0001
create or replace function public.billing_next_number(p_org uuid, p_kind text, p_date date) returns table (number text, seq int, fy text)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare v_fy text := public.fy_label(p_date); v_seq int; v_prefix text;
begin
  insert into number_sequences as ns (org_id, kind, fy, next_value) values (p_org, p_kind, v_fy, 2)
  on conflict (org_id, kind, fy) do update set next_value = ns.next_value + 1
  returning ns.next_value - 1 into v_seq;
  select case p_kind when 'invoice' then invoice_prefix when 'quotation' then quote_prefix else po_prefix end into v_prefix
  from org_settings where org_id = p_org;
  return query select coalesce(v_prefix, upper(left(p_kind, 3))) || '/' || v_fy || '/' || lpad(v_seq::text, 4, '0'), v_seq, v_fy;
end $$;

-- Billing save now carries product_id on lines and the godown on invoices.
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
      insert into invoices (org_id, contact_id, company_id, deal_id, quotation_id, bill_to, place_of_supply, issue_date, due_date, notes, terms, owner_id, created_by, warehouse_id)
      values (v_org, (p_header ->> 'contact_id')::uuid, (p_header ->> 'company_id')::uuid, (p_header ->> 'deal_id')::uuid, (p_header ->> 'quotation_id')::uuid,
              coalesce(p_header -> 'bill_to', '{}'), p_header ->> 'place_of_supply', (p_header ->> 'issue_date')::date, (p_header ->> 'due_date')::date,
              p_header ->> 'notes', p_header ->> 'terms', coalesce((p_header ->> 'owner_id')::uuid, auth.uid()), auth.uid(),
              nullif(p_header ->> 'warehouse_id', '')::uuid)
      returning id into v_id;
    else
      update invoices set contact_id = (p_header ->> 'contact_id')::uuid, company_id = (p_header ->> 'company_id')::uuid,
        bill_to = coalesce(p_header -> 'bill_to', '{}'), place_of_supply = p_header ->> 'place_of_supply',
        issue_date = (p_header ->> 'issue_date')::date, due_date = (p_header ->> 'due_date')::date,
        notes = p_header ->> 'notes', terms = p_header ->> 'terms', warehouse_id = nullif(p_header ->> 'warehouse_id', '')::uuid
      where id = v_id and status = 'draft';
      if not found then raise exception using message = 'document_locked', errcode = 'P0001'; end if;
      delete from invoice_items where document_id = v_id;
    end if;
    for it in select * from jsonb_array_elements(p_items) loop
      i := i + 1;
      insert into invoice_items (org_id, document_id, position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate, product_id)
      values ((select org_id from invoices where id = v_id), v_id, i, it ->> 'description', nullif(it ->> 'hsn_sac', ''), (it ->> 'quantity')::numeric,
              nullif(it ->> 'unit', ''), (it ->> 'rate')::numeric, coalesce((it ->> 'discount_pct')::numeric, 0), (it ->> 'tax_rate')::numeric,
              nullif(it ->> 'product_id', '')::uuid);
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
      insert into quotation_items (org_id, document_id, position, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate, product_id)
      values ((select org_id from quotations where id = v_id), v_id, i, it ->> 'description', nullif(it ->> 'hsn_sac', ''), (it ->> 'quantity')::numeric,
              nullif(it ->> 'unit', ''), (it ->> 'rate')::numeric, coalesce((it ->> 'discount_pct')::numeric, 0), (it ->> 'tax_rate')::numeric,
              nullif(it ->> 'product_id', '')::uuid);
    end loop;
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Dashboards & reports (SECURITY INVOKER: RLS decides)
-- ---------------------------------------------------------------------
create or replace function public.erp_overview(p_org uuid) returns jsonb
language sql stable security invoker set search_path = public as $$
  with lv as (select sl.product_id, sl.warehouse_id, sl.quantity, p.purchase_price, p.reorder_level, p.name, p.unit
              from stock_levels sl join products p on p.id = sl.product_id where sl.org_id = p_org and p.is_active),
       tot as (select product_id, sum(quantity) q from lv group by product_id)
  select jsonb_build_object(
    'products', (select count(*) from products where org_id = p_org and is_active),
    'stock_value', (select coalesce(sum(quantity * purchase_price), 0) from lv where quantity > 0),
    'low_stock_count', (select count(*) from products p left join tot on tot.product_id = p.id
                        where p.org_id = p_org and p.is_active and p.track_stock and p.reorder_level > 0 and coalesce(tot.q, 0) <= p.reorder_level),
    'out_of_stock_count', (select count(*) from products p left join tot on tot.product_id = p.id
                           where p.org_id = p_org and p.is_active and p.track_stock and coalesce(tot.q, 0) <= 0),
    'open_pos', (select count(*) from purchase_orders where org_id = p_org and status in ('ordered', 'partially_received')),
    'low_stock', (select coalesce(jsonb_agg(x order by x->>'qty'), '[]'::jsonb) from (
                   select jsonb_build_object('id', p.id, 'name', p.name, 'unit', p.unit, 'qty', coalesce(tot.q, 0), 'reorder', p.reorder_level) x
                   from products p left join tot on tot.product_id = p.id
                   where p.org_id = p_org and p.is_active and p.track_stock and p.reorder_level > 0 and coalesce(tot.q, 0) <= p.reorder_level
                   order by coalesce(tot.q, 0) - p.reorder_level limit 8) t),
    'by_warehouse', (select coalesce(jsonb_agg(jsonb_build_object('name', w.name, 'value', coalesce(v.val, 0)) order by w.name), '[]'::jsonb)
                     from warehouses w left join (select warehouse_id, sum(quantity * purchase_price) val from lv where quantity > 0 group by warehouse_id) v on v.warehouse_id = w.id
                     where w.org_id = p_org and w.is_active),
    'movements_30d', (select coalesce(jsonb_agg(jsonb_build_object('type', type, 'qty', q)), '[]'::jsonb) from (
                       select type, sum(quantity) q from stock_movements where org_id = p_org and created_at > now() - interval '30 days' group by type) m)
  );
$$;

-- ---------------------------------------------------------------------
-- Default data for every workspace
-- ---------------------------------------------------------------------
create or replace function public.erp_setup_org(p_org uuid) returns void
language sql security definer set search_path = public as $$
  insert into warehouses (org_id, name, code, is_default)
  select p_org, 'Main godown', 'MAIN', true where not exists (select 1 from warehouses where org_id = p_org);
  insert into product_categories (org_id, name) select p_org, n from unnest(array['General', 'Services']) n on conflict do nothing;
$$;
create or replace function public.erp_on_org_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.erp_setup_org(new.id); return new; end $$;
create trigger organizations_erp_setup after insert on public.organizations for each row execute function public.erp_on_org_created();
select public.erp_setup_org(id) from public.organizations;

-- ---------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------
insert into public.role_permissions (org_id, role, permission)
select null, r::public.org_role, p from (values
  ('admin', 'erp.products.manage'), ('manager', 'erp.products.manage'),
  ('admin', 'erp.stock.adjust'),    ('manager', 'erp.stock.adjust'),
  ('admin', 'erp.purchases.manage'),('manager', 'erp.purchases.manage')
) v(r, p) on conflict do nothing;

-- ---------------------------------------------------------------------
-- RLS — everyone in the workspace can see products and stock (shared by design);
-- managing products, stock and purchases needs the ERP permissions.
-- ---------------------------------------------------------------------
alter table public.product_categories   enable row level security;
alter table public.warehouses           enable row level security;
alter table public.products             enable row level security;
alter table public.stock_levels         enable row level security;
alter table public.stock_movements      enable row level security;
alter table public.suppliers            enable row level security;
alter table public.purchase_orders      enable row level security;
alter table public.purchase_order_items enable row level security;

-- Products are also read by Billing (product picker on invoices), so either module grants read access.
create or replace function public.erp_can_read(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_member(p_org) and (public.org_has_module(p_org, 'erp') or public.org_has_module(p_org, 'billing'));
$$;

create policy product_categories_read  on public.product_categories for select to authenticated using (public.erp_can_read(org_id));
create policy product_categories_write on public.product_categories for all to authenticated
  using (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.products.manage'))
  with check (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.products.manage'));
create policy warehouses_read  on public.warehouses for select to authenticated using (public.erp_can_read(org_id));
create policy warehouses_write on public.warehouses for all to authenticated
  using (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.products.manage'))
  with check (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.products.manage'));
create policy products_read  on public.products for select to authenticated using (public.erp_can_read(org_id));
create policy products_write on public.products for insert to authenticated
  with check (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.products.manage') and created_by = auth.uid());
create policy products_update on public.products for update to authenticated
  using (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.products.manage'))
  with check (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.products.manage'));
create policy stock_levels_read on public.stock_levels for select to authenticated using (public.erp_can_read(org_id));
create policy stock_movements_read on public.stock_movements for select to authenticated
  using (public.is_org_member(org_id) and public.org_has_module(org_id, 'erp'));
create policy suppliers_read  on public.suppliers for select to authenticated using (public.is_org_member(org_id) and public.org_has_module(org_id, 'erp'));
create policy suppliers_write on public.suppliers for insert to authenticated
  with check (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.purchases.manage') and created_by = auth.uid());
create policy suppliers_update on public.suppliers for update to authenticated
  using (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.purchases.manage'))
  with check (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.purchases.manage'));
create policy purchase_orders_read on public.purchase_orders for select to authenticated using (public.is_org_member(org_id) and public.org_has_module(org_id, 'erp'));
create policy purchase_orders_insert on public.purchase_orders for insert to authenticated
  with check (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.purchases.manage') and created_by = auth.uid() and status = 'draft' and number is null);
create policy purchase_orders_update on public.purchase_orders for update to authenticated
  using (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.purchases.manage') and status = 'draft')
  with check (public.erp_can_write(org_id) and status = 'draft');
create policy purchase_orders_delete on public.purchase_orders for delete to authenticated
  using (public.erp_can_write(org_id) and public.has_permission(org_id, 'erp.purchases.manage') and status = 'draft');
create policy purchase_order_items_read on public.purchase_order_items for select to authenticated
  using (exists (select 1 from purchase_orders po where po.id = po_id));
create policy purchase_order_items_write on public.purchase_order_items for all to authenticated
  using (exists (select 1 from purchase_orders po where po.id = po_id and po.status = 'draft' and public.has_permission(po.org_id, 'erp.purchases.manage')))
  with check (exists (select 1 from purchase_orders po where po.id = po_id and po.org_id = purchase_order_items.org_id and po.status = 'draft'
                      and public.erp_can_write(po.org_id) and public.has_permission(po.org_id, 'erp.purchases.manage')));

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on public.product_categories, public.warehouses, public.products, public.stock_levels, public.stock_movements,
              public.suppliers, public.purchase_orders, public.purchase_order_items from anon, authenticated;
grant select on public.product_categories, public.warehouses, public.products, public.stock_levels, public.stock_movements,
                public.suppliers, public.purchase_orders, public.purchase_order_items to authenticated;
grant insert, update, delete on public.product_categories, public.warehouses to authenticated;
grant insert (org_id, type, name, sku, barcode, category_id, unit, hsn_sac, tax_rate, sale_price, purchase_price, track_stock, reorder_level, description, created_by) on public.products to authenticated;
grant update (type, name, sku, barcode, category_id, unit, hsn_sac, tax_rate, sale_price, purchase_price, track_stock, reorder_level, description, is_active) on public.products to authenticated;
grant insert (org_id, name, contact_person, phone, email, gstin, state_code, address, notes, created_by) on public.suppliers to authenticated;
grant update (name, contact_person, phone, email, gstin, state_code, address, notes, is_active) on public.suppliers to authenticated;
grant insert (org_id, supplier_id, warehouse_id, order_date, expected_date, notes, created_by) on public.purchase_orders to authenticated;
grant update (supplier_id, warehouse_id, order_date, expected_date, notes) on public.purchase_orders to authenticated;
grant delete on public.purchase_orders to authenticated;
grant insert (org_id, po_id, position, product_id, description, quantity, rate, tax_rate) on public.purchase_order_items to authenticated;
grant delete on public.purchase_order_items to authenticated;
grant all on public.product_categories, public.warehouses, public.products, public.stock_levels, public.stock_movements,
             public.suppliers, public.purchase_orders, public.purchase_order_items to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.invitation_preview(text) to anon;
grant execute on function
  public.erp_can_write(uuid), public.erp_can_read(uuid), public.erp_default_warehouse(uuid),
  public.record_stock(uuid, uuid, text, numeric, text, uuid, numeric), public.save_purchase_order(uuid, jsonb, jsonb),
  public.order_purchase_order(uuid), public.receive_purchase_order(uuid, jsonb), public.cancel_purchase_order(uuid),
  public.erp_overview(uuid), public.save_billing_document(text, uuid, jsonb, jsonb)
  to authenticated;
revoke execute on function public.erp_setup_org(uuid), public.billing_next_number(uuid, text, date) from authenticated;
grant execute on all functions in schema public to service_role;

-- ERP is live, and part of the bundle plans (pricing is finalised with subscriptions).
update public.plans set modules = array(select distinct unnest(modules || array['erp'])) where code in ('growth', 'business');
update public.modules set status = 'live' where key = 'erp';
