-- =====================================================================
-- Sizes & colours (variants) and MRP — for clothing, footwear and the like.
--
-- A product with variants is a parent ("Cotton shirt") that is not sold or
-- stocked itself. Each variant ("Cotton shirt — M / Blue") is an ordinary
-- product row with its own price, MRP, SKU, barcode and stock, so invoices,
-- purchase orders, stock, labels and reports work for variants unchanged.
-- =====================================================================

alter table public.products
  add column mrp           numeric(14,2) check (mrp is null or mrp >= 0),
  add column parent_id     uuid,
  add column variant_attrs jsonb check (variant_attrs is null or jsonb_typeof(variant_attrs) = 'object'),
  add column has_variants  boolean not null default false,
  add constraint products_parent_fk foreign key (org_id, parent_id) references public.products (org_id, id) on delete cascade,
  add constraint products_variant_shape check (
    (parent_id is null or (variant_attrs is not null and not has_variants))
    and (not has_variants or not track_stock));
create index products_parent_idx on public.products (parent_id) where parent_id is not null;
create unique index products_variant_uq on public.products (parent_id, variant_attrs) where parent_id is not null;

-- MRP is edited like the other product fields; the variant columns only through the functions below.
grant insert (mrp) on public.products to authenticated;
grant update (mrp) on public.products to authenticated;

-- "M / Blue" from {"size":"M","colour":"Blue"} (size first)
create or replace function public.variant_label(p jsonb) returns text
language sql immutable set search_path = public as $$
  select string_agg(v, ' / ' order by case k when 'size' then 0 when 'colour' then 1 else 2 end, k)
  from jsonb_each_text(coalesce(p, '{}'::jsonb)) as e(k, v) where btrim(v) <> '';
$$;

-- Adds variants to a product. p_variants: [{ "attrs": {"size":"M","colour":"Blue"}, "sale_price": 499,
--   "mrp": 799, "purchase_price": 250, "sku": null, "barcode": null, "opening_qty": 10 }, …]
-- A product that already has stock movements can't become a parent (its stock would be lost).
create or replace function public.add_product_variants(p_parent uuid, p_variants jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  par products%rowtype; v jsonb; v_attrs jsonb; v_id uuid; v_code text; v_sku text; v_label text; v_qty numeric;
  v_wh uuid; v_ids uuid[] := '{}';
begin
  select * into par from products where id = p_parent for update;
  if not found or not public.erp_can_write(par.org_id) or not public.has_permission(par.org_id, 'erp.products.manage') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if par.parent_id is not null or par.type <> 'goods' then raise exception using message = 'invalid_input', errcode = '22023', hint = 'parent'; end if;
  if jsonb_typeof(p_variants) <> 'array' or jsonb_array_length(p_variants) = 0 or jsonb_array_length(p_variants) > 200 then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'variants';
  end if;
  if not par.has_variants then
    if exists (select 1 from stock_movements where product_id = par.id) then
      raise exception using message = 'has_stock', errcode = 'P0001';
    end if;
    update products set has_variants = true, track_stock = false, barcode = null where id = par.id;
  end if;
  select id into v_wh from warehouses where org_id = par.org_id order by is_default desc, created_at limit 1;

  for v in select * from jsonb_array_elements(p_variants) loop
    v_attrs := (select coalesce(jsonb_object_agg(lower(k), btrim(val)), '{}'::jsonb)
                from jsonb_each_text(coalesce(v -> 'attrs', '{}'::jsonb)) e(k, val)
                where lower(k) in ('size', 'colour') and btrim(val) <> '' and char_length(btrim(val)) <= 30);
    if v_attrs = '{}'::jsonb then raise exception using message = 'invalid_input', errcode = '22023', hint = 'attrs'; end if;
    v_label := public.variant_label(v_attrs);
    if exists (select 1 from products where parent_id = par.id and variant_attrs = v_attrs) then
      raise exception using message = 'duplicate_variant', errcode = 'P0001', hint = v_label;
    end if;
    v_sku := nullif(btrim(v ->> 'sku'), '');
    if v_sku is null and par.sku is not null then
      v_sku := left(par.sku || '-' || upper(regexp_replace(v_label, '[^A-Za-z0-9]+', '-', 'g')), 40);
      v_sku := regexp_replace(v_sku, '-+$', '');
    end if;
    v_code := nullif(btrim(v ->> 'barcode'), '');
    if v_code is null then v_code := public.next_barcode(par.org_id); end if;
    insert into products (org_id, type, name, sku, barcode, category_id, unit, hsn_sac, tax_rate, sale_price, purchase_price, mrp,
                          track_stock, reorder_level, description, created_by, parent_id, variant_attrs)
    values (par.org_id, 'goods', left(par.name || ' — ' || v_label, 160), v_sku, v_code, par.category_id, par.unit, par.hsn_sac, par.tax_rate,
            coalesce((v ->> 'sale_price')::numeric, par.sale_price), coalesce((v ->> 'purchase_price')::numeric, par.purchase_price),
            coalesce((v ->> 'mrp')::numeric, par.mrp), true, par.reorder_level, par.description, auth.uid(), par.id, v_attrs)
    returning id into v_id;
    v_ids := v_ids || v_id;
    v_qty := coalesce((v ->> 'opening_qty')::numeric, 0);
    if v_qty > 0 and v_wh is not null then
      insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, unit_cost, source_type, note, created_by)
      values (par.org_id, v_id, v_wh, 'opening', v_qty, coalesce((v ->> 'purchase_price')::numeric, par.purchase_price), 'manual', 'Opening stock', auth.uid());
    end if;
  end loop;
  return jsonb_build_object('ids', to_jsonb(v_ids));
end $$;

-- Keep variants in step with their parent: name, category, HSN, GST, unit; archive together.
create or replace function public.products_sync_variants() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.has_variants and (new.name, new.category_id, new.hsn_sac, new.tax_rate, new.unit, new.is_active)
       is distinct from (old.name, old.category_id, old.hsn_sac, old.tax_rate, old.unit, old.is_active) then
    update products set
      name = left(new.name || ' — ' || public.variant_label(variant_attrs), 160),
      category_id = new.category_id, hsn_sac = new.hsn_sac, tax_rate = new.tax_rate, unit = new.unit,
      is_active = case when new.is_active is distinct from old.is_active then new.is_active else is_active end
    where parent_id = new.id;
  end if;
  return new;
end $$;
create trigger products_sync_variants after update on public.products for each row execute function public.products_sync_variants();

revoke execute on function public.variant_label(jsonb), public.add_product_variants(uuid, jsonb) from public;
grant execute on function public.variant_label(jsonb) to authenticated, service_role;
grant execute on function public.add_product_variants(uuid, jsonb) to authenticated;
