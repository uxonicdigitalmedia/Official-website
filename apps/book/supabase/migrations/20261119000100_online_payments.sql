-- =====================================================================
-- Online payments with Razorpay (one payment per month or year).
--
-- The billing-checkout Edge Function creates a Razorpay order for a plan and
-- records it here; after Checkout it verifies Razorpay's signature and calls
-- checkout_complete(). The razorpay-webhook function calls the same function
-- for payment.captured, so a closed browser tab never loses a payment.
-- checkout_complete() is idempotent (one payment per order / Razorpay id).
-- Until the Razorpay keys are set, the app keeps showing manual UPI / bank.
-- =====================================================================

create table public.checkout_orders (
  id            text primary key,                 -- Razorpay order id (order_…)
  org_id        uuid not null references public.organizations (id) on delete cascade,
  plan_code     text not null references public.plans (code),
  cycle         public.billing_cycle not null,
  amount_paise  int not null check (amount_paise > 0),
  created_by    uuid references auth.users (id) on delete set null,
  status        text not null default 'created' check (status in ('created', 'paid')),
  payment_id    uuid references public.subscription_payments (id) on delete set null,
  created_at    timestamptz not null default now(),
  paid_at       timestamptz
);
create index checkout_orders_org_idx on public.checkout_orders (org_id, created_at desc);
alter table public.checkout_orders enable row level security; -- server only
grant all on public.checkout_orders to service_role;

-- Shared by manual and online payments: start or extend the paid period.
create or replace function public.subscription_extend(p_org uuid, p_plan text, p_cycle public.billing_cycle) returns timestamptz
language plpgsql volatile security definer set search_path = public as $$
declare s public.subscriptions; v_start timestamptz; v_end timestamptz;
begin
  select * into s from subscriptions where org_id = p_org for update;
  -- Paying early adds to the end of the current paid period; otherwise the period starts now.
  v_start := case when s.status in ('active', 'past_due', 'cancelled') and s.current_period_end > now()
                  then s.current_period_end else now() end;
  v_end := v_start + case p_cycle when 'yearly' then interval '1 year' else interval '1 month' end;
  update subscriptions set plan_code = p_plan, cycle = p_cycle, status = 'active',
    current_period_start = v_start, current_period_end = v_end, cancel_at_period_end = false, pending_plan_code = null
  where org_id = p_org;
  return v_end;
end $$;

create or replace function public.checkout_create(p_order text, p_org uuid, p_plan text, p_cycle text, p_amount int, p_user uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  insert into checkout_orders (id, org_id, plan_code, cycle, amount_paise, created_by)
  values (p_order, p_org, p_plan, p_cycle::public.billing_cycle, p_amount, p_user);
end $$;

create or replace function public.checkout_complete(p_order text, p_rzp_payment text, p_amount int default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare o public.checkout_orders; v_pay uuid; v_end timestamptz;
begin
  select * into o from checkout_orders where id = p_order for update;
  if not found then raise exception using message = 'invalid_input', errcode = '22023', hint = 'order'; end if;
  if o.status = 'paid' then
    return jsonb_build_object('already', true, 'current_period_end', (select current_period_end from subscriptions where org_id = o.org_id));
  end if;
  if p_amount is not null and p_amount <> o.amount_paise then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'amount';
  end if;
  insert into subscription_payments (org_id, rzp_payment_id, plan_code, amount_paise, status, paid_at, method, cycle, reference)
  values (o.org_id, p_rzp_payment, o.plan_code, o.amount_paise, 'captured', now(), 'razorpay', o.cycle, o.id)
  on conflict (rzp_payment_id) do nothing
  returning id into v_pay;
  if v_pay is null then  -- the same Razorpay payment came in through the other path first
    select id into v_pay from subscription_payments where rzp_payment_id = p_rzp_payment;
  else
    v_end := public.subscription_extend(o.org_id, o.plan_code, o.cycle);
  end if;
  update checkout_orders set status = 'paid', paid_at = now(), payment_id = v_pay where id = o.id;
  return jsonb_build_object('already', false, 'current_period_end',
    coalesce(v_end, (select current_period_end from subscriptions where org_id = o.org_id)));
end $$;

-- Manual payments use the same period logic.
create or replace function public.platform_record_payment(
  p_org uuid, p_amount_paise int, p_plan text, p_cycle text, p_method text,
  p_reference text default null, p_note text default null, p_paid_at timestamptz default null, p_extend boolean default true
) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_end timestamptz;
begin
  perform public.platform_guard();
  if not exists (select 1 from subscriptions where org_id = p_org) then raise exception using message = 'invalid_input', errcode = '22023', hint = 'org'; end if;
  if p_amount_paise is null or p_amount_paise <= 0 then raise exception using message = 'invalid_input', errcode = '22023', hint = 'amount'; end if;
  if not exists (select 1 from plans where code = p_plan) then raise exception using message = 'invalid_input', errcode = '22023', hint = 'plan'; end if;
  if p_cycle not in ('monthly', 'yearly') then raise exception using message = 'invalid_input', errcode = '22023', hint = 'cycle'; end if;
  if p_method not in ('upi', 'bank', 'cash', 'cheque', 'other') then raise exception using message = 'invalid_input', errcode = '22023', hint = 'method'; end if;
  if p_paid_at > now() + interval '1 day' then raise exception using message = 'payment_in_future', errcode = 'P0001'; end if;

  insert into subscription_payments (org_id, plan_code, amount_paise, status, paid_at, method, cycle, reference, note, recorded_by)
  values (p_org, p_plan, p_amount_paise, 'captured', coalesce(p_paid_at, now()), p_method, p_cycle::public.billing_cycle,
          nullif(btrim(p_reference), ''), nullif(btrim(p_note), ''), auth.uid())
  returning id into v_id;
  if p_extend then v_end := public.subscription_extend(p_org, p_plan, p_cycle::public.billing_cycle); end if;
  return jsonb_build_object('payment_id', v_id, 'current_period_end', v_end);
end $$;

-- New functions are server-only (the Edge Functions use the secret key).
revoke execute on function public.subscription_extend(uuid, text, public.billing_cycle),
  public.checkout_create(text, uuid, text, text, int, uuid), public.checkout_complete(text, text, int) from public, anon, authenticated;
grant execute on function public.subscription_extend(uuid, text, public.billing_cycle),
  public.checkout_create(text, uuid, text, text, int, uuid), public.checkout_complete(text, text, int) to service_role;
