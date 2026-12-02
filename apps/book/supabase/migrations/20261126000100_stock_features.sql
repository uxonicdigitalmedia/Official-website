-- =====================================================================
-- Batch & expiry (pharmacy, supermarket) and box ↔ piece units (hardware).
--
-- Batch & expiry: stock coming in (opening, stock in, goods received) can carry
-- a batch number and expiry date. Sales don't pick batches; we assume the
-- earliest-expiring batch in hand goes first (FEFO). stock_batches() replays
-- the movements and shows the batches still in hand; expiry alerts come from that.
--
-- Box ↔ piece: a product sold in pieces can be bought in a bigger unit
-- ("box" of 12). Stock always counts the selling unit; the purchase order
-- screen converts.
-- =====================================================================

alter table public.stock_movements
  add column batch_no    text check (batch_no is null or batch_no ~ '^[A-Za-z0-9._/-]{1,30}$'),
  add column expiry_date date;
create index stock_movements_batch_idx on public.stock_movements (product_id, warehouse_id, expiry_date) where batch_no is not null or expiry_date is not null;

alter table public.products
  add column purchase_unit      text check (purchase_unit is null or char_length(purchase_unit) between 1 and 12),
  add column units_per_purchase numeric(12,3) check (units_per_purchase is null or units_per_purchase > 0);
grant insert (purchase_unit, units_per_purchase) on public.products to authenticated;
grant update (purchase_unit, units_per_purchase) on public.products to authenticated;

-- Opening stock / stock in with a batch and expiry (Update stock dialog).
create or replace function public.record_stock_batch(
  p_product uuid, p_warehouse uuid, p_kind text, p_quantity numeric, p_batch text, p_expiry date,
  p_note text default null, p_unit_cost numeric default null
) returns void
language plpgsql volatile security definer set search_path = public as $$
declare p products%rowtype;
begin
  select * into p from products where id = p_product;
  if not found or not public.erp_can_write(p.org_id) or not public.has_permission(p.org_id, 'erp.stock.adjust') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if p_kind not in ('in', 'opening') or p_quantity is null or p_quantity <= 0 or not p.track_stock
     or not exists (select 1 from warehouses where id = p_warehouse and org_id = p.org_id)
     or (nullif(btrim(p_batch), '') is null and p_expiry is null) then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, unit_cost, source_type, note, created_by, batch_no, expiry_date)
  values (p.org_id, p.id, p_warehouse, case p_kind when 'opening' then 'opening' else 'adjustment_in' end::movement_type, p_quantity,
          case p_kind when 'opening' then coalesce(p_unit_cost, p.purchase_price) else p_unit_cost end, 'manual', p_note, auth.uid(),
          nullif(upper(btrim(p_batch)), ''), p_expiry);
end $$;

-- Goods received: each line may carry batch_no / expiry_date.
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
      insert into stock_movements (org_id, product_id, warehouse_id, type, quantity, unit_cost, source_type, source_id, note, created_by, batch_no, expiry_date)
      values (po.org_id, it.product_id, po.warehouse_id, 'purchase_in', v_qty, it.rate, 'purchase_order', po.id, po.number, auth.uid(),
              nullif(upper(btrim(l ->> 'batch_no')), ''), nullif(l ->> 'expiry_date', '')::date);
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

-- Batches still in hand. Movements are replayed in order: stock in adds to its batch; every
-- stock out takes from the earliest-expiring batch that was in hand at that moment (FEFO),
-- unbatched stock last. p_product limits to one product; p_days to batches expiring within
-- that many days (or already expired).
create or replace function public.stock_batches(p_org uuid, p_product uuid default null, p_days int default null)
returns table (product_id uuid, product_name text, unit text, warehouse_id uuid, warehouse_name text, batch_no text, expiry_date date, quantity numeric)
language plpgsql volatile security definer set search_path = public as $$
declare m record; b record; v_need numeric; v_take numeric;
begin
  if not (public.is_org_member(p_org) and public.org_has_module(p_org, 'erp')) then return; end if;
  create temp table if not exists _sb (pid uuid, wid uuid, batch text, expiry date, qty numeric) on commit drop;
  truncate _sb;
  for m in
    select sm.product_id, sm.warehouse_id, sm.type, sm.quantity, sm.batch_no, sm.expiry_date
    from stock_movements sm
    where sm.org_id = p_org and (p_product is null or sm.product_id = p_product)
      and sm.product_id in (select x.product_id from stock_movements x
                            where x.org_id = p_org and (x.batch_no is not null or x.expiry_date is not null))
    order by sm.created_at, sm.id
  loop
    if m.type in ('opening', 'purchase_in', 'adjustment_in', 'transfer_in', 'sale_return') then
      update _sb set qty = qty + m.quantity
      where pid = m.product_id and wid = m.warehouse_id and batch is not distinct from m.batch_no and expiry is not distinct from m.expiry_date;
      if not found then insert into _sb values (m.product_id, m.warehouse_id, m.batch_no, m.expiry_date, m.quantity); end if;
    else
      v_need := m.quantity;
      for b in select ctid, qty from _sb
               where pid = m.product_id and wid = m.warehouse_id and qty > 0
               order by (batch is null and expiry is null), expiry nulls last, batch nulls last
      loop
        exit when v_need <= 0;
        v_take := least(b.qty, v_need);
        update _sb set qty = qty - v_take where ctid = b.ctid;
        v_need := v_need - v_take;
      end loop;
    end if;
  end loop;
  return query
    select s.pid, p.name, p.unit, s.wid, w.name, s.batch, s.expiry, s.qty
    from _sb s join products p on p.id = s.pid join warehouses w on w.id = s.wid
    where s.qty > 0 and (s.batch is not null or s.expiry is not null)
      and (p_days is null or (s.expiry is not null and s.expiry <= current_date + p_days))
    order by s.expiry nulls last, p.name, s.batch;
end $$;

revoke execute on function public.record_stock_batch(uuid, uuid, text, numeric, text, date, text, numeric), public.stock_batches(uuid, uuid, int) from public, anon;
grant execute on function public.record_stock_batch(uuid, uuid, text, numeric, text, date, text, numeric), public.stock_batches(uuid, uuid, int) to authenticated;
