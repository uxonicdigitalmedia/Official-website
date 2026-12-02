-- Instant bill (counter billing) is a business feature: on for shops, off for services.
create or replace function public.clean_product_features(p jsonb) returns jsonb
language sql immutable set search_path = public as $$
  select coalesce(jsonb_object_agg(k, to_jsonb(v::text = 'true')), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb)) as e(k, v)
  where k in ('instant_bill', 'variants', 'auto_barcode', 'labels', 'mrp', 'batch_expiry', 'loose_weight', 'serial_numbers', 'unit_conversion', 'track_stock');
$$;

update public.business_types set features = features || '{"instant_bill":true}'::jsonb
where code in ('clothing', 'supermarket', 'pharmacy', 'electronics', 'hardware', 'general');
update public.business_types set features = features || '{"instant_bill":false}'::jsonb where code = 'services';

-- Workspaces that haven't picked a type get the general-store set.
create or replace function public.org_business(p_org uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'business_type', s.business_type,
    'business_type_name', bt.name,
    'features', coalesce(s.product_features, bt.features, '{"instant_bill":true,"auto_barcode":true,"labels":true,"track_stock":true}'::jsonb),
    'customised', s.product_features is not null)
  from org_settings s left join business_types bt on bt.code = s.business_type
  where s.org_id = p_org and public.is_org_member(p_org);
$$;

-- The counter screen only works where the feature is on.
create or replace function public.instant_bill_allowed(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.org_business(p_org) -> 'features' ->> 'instant_bill')::boolean, false);
$$;
revoke execute on function public.instant_bill_allowed(uuid) from public, anon;
grant execute on function public.instant_bill_allowed(uuid) to authenticated;

-- Refuse instant bills where the feature is off (Settings → Business & features).
create or replace function public.instant_bill(p_org uuid, p_bill jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  v_today date := public.billing_today(p_org);
  v_id uuid; v_number text; v_total numeric; v_method text := coalesce(p_bill ->> 'method', 'cash');
  v_bill_to jsonb := coalesce(p_bill -> 'bill_to', '{}'::jsonb);
begin
  if not public.has_permission(p_org, 'billing.documents.create') or not public.has_permission(p_org, 'billing.payments.record') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if not public.instant_bill_allowed(p_org) then
    raise exception using message = 'feature_off', errcode = 'P0001', hint = 'instant_bill';
  end if;
  if v_method not in ('cash', 'upi', 'card', 'other') then raise exception using message = 'invalid_input', errcode = '22023', hint = 'method'; end if;
  if jsonb_typeof(p_bill -> 'items') <> 'array' or jsonb_array_length(p_bill -> 'items') = 0 then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'items';
  end if;
  if coalesce(btrim(v_bill_to ->> 'name'), '') = '' then v_bill_to := v_bill_to || '{"name":"Cash customer"}'::jsonb; end if;

  v_id := public.save_billing_document('invoice', null, jsonb_build_object(
    'org_id', p_org, 'bill_to', v_bill_to,
    'place_of_supply', coalesce(nullif(p_bill ->> 'place_of_supply', ''), (select state_code from organizations where id = p_org), '33'),
    'issue_date', v_today, 'due_date', v_today,
    'notes', p_bill ->> 'notes', 'warehouse_id', nullif(p_bill ->> 'warehouse_id', '')), p_bill -> 'items');
  v_number := public.issue_document('invoice', v_id);
  select total into v_total from invoices where id = v_id;
  if v_total > 0 then
    insert into payments (org_id, invoice_id, amount, paid_on, method, reference, notes, created_by)
    values (p_org, v_id, v_total, v_today, v_method::payment_method, nullif(btrim(p_bill ->> 'reference'), ''), 'Instant bill', auth.uid());
  end if;
  return jsonb_build_object('id', v_id, 'number', v_number, 'total', v_total,
    'change', greatest(0, coalesce((p_bill ->> 'tendered')::numeric, v_total) - v_total));
end $$;

