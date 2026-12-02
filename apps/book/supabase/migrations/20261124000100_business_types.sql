-- =====================================================================
-- Business types: a clothing store, a supermarket and a pharmacy need
-- different product features. After sign-up the owner picks their type;
-- the type switches on its features. Owners can fine-tune features in
-- Settings → Business & features, and UXONIC (owner's panel) manages the
-- types, their default features, and any workspace's type/features.
--
-- Product feature keys (what the app shows):
--   variants         size / colour variants, each with its own stock and barcode
--   auto_barcode     generate a barcode for products that have none
--   labels           print barcode / price labels
--   mrp              MRP printed on labels and invoices (selling price can be lower)
--   batch_expiry     batch number and expiry date on stock, expiry alerts
--   loose_weight     sell by kg / g / litre with decimals (rice, oil…)
--   serial_numbers   serial / IMEI per item, warranty
--   unit_conversion  buy in boxes, sell in pieces
--   track_stock      new products track stock by default
-- =====================================================================

create table public.business_types (
  code        text primary key check (code ~ '^[a-z][a-z0-9_]{1,30}$'),
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  description text check (description is null or char_length(description) <= 200),
  icon        text not null default 'store' check (icon ~ '^[a-z0-9-]{2,30}$'),
  features    jsonb not null default '{}'::jsonb check (jsonb_typeof(features) = 'object'),
  sort_order  int not null default 100,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger business_types_updated before update on public.business_types for each row execute function public.set_updated_at();
alter table public.business_types enable row level security;
create policy business_types_read on public.business_types for select to anon, authenticated using (true);
grant select on public.business_types to anon, authenticated;
grant all on public.business_types to service_role;

insert into public.business_types (code, name, description, icon, sort_order, features) values
  ('clothing',    'Clothing & Footwear',     'Garments, textiles, footwear, boutiques',              'shirt',          10,
   '{"variants":true,"auto_barcode":true,"labels":true,"mrp":true,"track_stock":true}'),
  ('supermarket', 'Supermarket & Kirana',    'Grocery, departmental and provision stores',            'shopping-cart',  20,
   '{"auto_barcode":true,"labels":true,"mrp":true,"batch_expiry":true,"loose_weight":true,"track_stock":true}'),
  ('pharmacy',    'Pharmacy & Medical',      'Medical shops, surgicals, ayurveda',                    'pill',           30,
   '{"auto_barcode":true,"labels":true,"mrp":true,"batch_expiry":true,"track_stock":true}'),
  ('electronics', 'Electronics & Mobiles',   'Mobiles, computers, appliances, accessories',           'smartphone',     40,
   '{"auto_barcode":true,"labels":true,"mrp":true,"serial_numbers":true,"track_stock":true}'),
  ('hardware',    'Hardware & Building',     'Hardware, paints, electricals, plumbing, tiles',        'wrench',         50,
   '{"auto_barcode":true,"labels":true,"unit_conversion":true,"loose_weight":true,"track_stock":true}'),
  ('services',    'Services',                'Agencies, salons, clinics, consultants, repairs',       'briefcase',      60,
   '{"track_stock":false}'),
  ('general',     'Other / General store',   'Any other trading or retail business',                  'store',          90,
   '{"auto_barcode":true,"labels":true,"track_stock":true}');

alter table public.org_settings
  add column business_type     text references public.business_types (code) on delete set null,
  add column product_features  jsonb check (product_features is null or jsonb_typeof(product_features) = 'object');

-- Only these keys are features; anything else is dropped.
create or replace function public.clean_product_features(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(k, to_jsonb(v::text = 'true')), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb)) as e(k, v)
  where k in ('variants', 'auto_barcode', 'labels', 'mrp', 'batch_expiry', 'loose_weight', 'serial_numbers', 'unit_conversion', 'track_stock');
$$;

-- What a workspace has: its type and the features in effect (own overrides, else the type's defaults).
create or replace function public.org_business(p_org uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'business_type', s.business_type,
    'business_type_name', bt.name,
    'features', coalesce(s.product_features, bt.features, '{"auto_barcode":true,"labels":true,"track_stock":true}'::jsonb),
    'customised', s.product_features is not null)
  from org_settings s left join business_types bt on bt.code = s.business_type
  where s.org_id = p_org and public.is_org_member(p_org);
$$;

-- Owner / admin picks the business type (onboarding or Settings). Resets features to that type's defaults.
create or replace function public.set_business_type(p_org uuid, p_type text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.has_permission(p_org, 'org.settings.manage') then raise exception using message = 'forbidden', errcode = '42501'; end if;
  if not exists (select 1 from business_types where code = p_type and is_active) then raise exception using message = 'invalid_input', errcode = '22023', hint = 'type'; end if;
  update org_settings set business_type = p_type, product_features = null where org_id = p_org;
  return public.org_business(p_org);
end $$;

-- Owner / admin switches single features on or off.
create or replace function public.save_product_features(p_org uuid, p_features jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.has_permission(p_org, 'org.settings.manage') then raise exception using message = 'forbidden', errcode = '42501'; end if;
  update org_settings set product_features = public.clean_product_features(p_features) where org_id = p_org;
  return public.org_business(p_org);
end $$;

-- ---------------------------------------------------------------------
-- Owner's panel (x-platform-key)
-- ---------------------------------------------------------------------
create or replace function public.platform_business_types() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.platform_guard();
  return (
    select coalesce(jsonb_agg(to_jsonb(bt) || jsonb_build_object(
      'workspaces', (select count(*) from org_settings s where s.business_type = bt.code)) order by bt.sort_order, bt.name), '[]'::jsonb)
    from business_types bt)
  || jsonb_build_array(jsonb_build_object('code', null, 'name', 'Not chosen yet',
       'workspaces', (select count(*) from org_settings where business_type is null)));
end $$;

create or replace function public.platform_save_business_type(p_code text, p_type jsonb) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if p_code !~ '^[a-z][a-z0-9_]{1,30}$' or coalesce(btrim(p_type ->> 'name'), '') = '' then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  insert into business_types (code, name, description, icon, features, sort_order, is_active)
  values (p_code, btrim(p_type ->> 'name'), nullif(btrim(p_type ->> 'description'), ''), coalesce(nullif(p_type ->> 'icon', ''), 'store'),
          public.clean_product_features(p_type -> 'features'), coalesce((p_type ->> 'sort_order')::int, 100), coalesce((p_type ->> 'is_active')::boolean, true))
  on conflict (code) do update set name = excluded.name, description = excluded.description, icon = excluded.icon,
    features = excluded.features, sort_order = excluded.sort_order, is_active = excluded.is_active;
end $$;

-- A workspace's type and features. p_features null = follow the type's defaults.
create or replace function public.platform_org_business(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.platform_guard();
  return (select jsonb_build_object(
    'business_type', s.business_type, 'business_type_name', bt.name, 'customised', s.product_features is not null,
    'features', coalesce(s.product_features, bt.features, '{}'::jsonb))
    from org_settings s left join business_types bt on bt.code = s.business_type where s.org_id = p_org);
end $$;

create or replace function public.platform_set_org_business(p_org uuid, p_type text, p_features jsonb default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if p_type is not null and not exists (select 1 from business_types where code = p_type) then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'type';
  end if;
  update org_settings set business_type = p_type,
    product_features = case when p_features is null then null else public.clean_product_features(p_features) end
  where org_id = p_org;
  if not found then raise exception using message = 'invalid_input', errcode = '22023', hint = 'org'; end if;
  return public.platform_org_business(p_org);
end $$;

-- ---------------------------------------------------------------------
-- Grants (only the new functions)
-- ---------------------------------------------------------------------
revoke execute on function public.clean_product_features(jsonb), public.org_business(uuid), public.set_business_type(uuid, text),
  public.save_product_features(uuid, jsonb), public.platform_business_types(), public.platform_save_business_type(text, jsonb),
  public.platform_org_business(uuid), public.platform_set_org_business(uuid, text, jsonb) from public;
grant execute on function public.org_business(uuid), public.set_business_type(uuid, text), public.save_product_features(uuid, jsonb) to authenticated;
grant execute on function public.platform_business_types(), public.platform_save_business_type(text, jsonb),
  public.platform_org_business(uuid), public.platform_set_org_business(uuid, text, jsonb) to anon, authenticated; -- platform_guard() checks the key
grant execute on function public.clean_product_features(jsonb) to service_role;

-- ---------------------------------------------------------------------
-- Barcodes for products that have none: EAN-13 in the 2xx "in-store" range
-- (never clashes with manufacturers' barcodes), numbered per workspace.
-- ---------------------------------------------------------------------
alter table public.org_settings add column barcode_seq bigint not null default 0;

create or replace function public.ean13(p12 text) returns text
language sql immutable set search_path = public as $$
  select p12 || ((10 - (sum(substr(p12, i, 1)::int * case when i % 2 = 0 then 3 else 1 end) % 10)) % 10)::text
  from generate_series(1, 12) i;
$$;

create or replace function public.next_barcode(p_org uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare v_seq bigint; v_code text;
begin
  if not public.has_permission(p_org, 'erp.products.manage') then raise exception using message = 'forbidden', errcode = '42501'; end if;
  loop
    update org_settings set barcode_seq = barcode_seq + 1 where org_id = p_org returning barcode_seq into v_seq;
    if v_seq is null then raise exception using message = 'invalid_input', errcode = '22023'; end if;
    v_code := public.ean13('2' || lpad(v_seq::text, 11, '0'));
    exit when not exists (select 1 from products where org_id = p_org and barcode = v_code);
  end loop;
  return v_code;
end $$;
revoke execute on function public.ean13(text), public.next_barcode(uuid) from public;
grant execute on function public.ean13(text) to service_role;
grant execute on function public.next_barcode(uuid) to authenticated;
