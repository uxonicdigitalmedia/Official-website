-- =====================================================================
-- Instant billing (counter / POS): one call saves the invoice, issues it
-- (number, stock out) and records the payment, all or nothing.
-- p_bill: { bill_to: {name, phone}, place_of_supply?, warehouse_id?, notes?,
--           items: [{product_id, description, hsn_sac, quantity, unit, rate, discount_pct, tax_rate}],
--           method: cash|upi|card|other, reference?, tendered? }
-- =====================================================================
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

revoke execute on function public.instant_bill(uuid, jsonb) from public, anon;
grant execute on function public.instant_bill(uuid, jsonb) to authenticated;
