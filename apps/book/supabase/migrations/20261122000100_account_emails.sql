-- =====================================================================
-- Account emails: a welcome email after someone first gets into a
-- workspace, and an invoice + thank-you email for every subscription
-- payment (online or recorded by UXONIC).
--
-- • subscription_payments.invoice_no  UXB/2026-27/0001 — numbered per Indian
--   financial year (Apr–Mar), given to every captured payment.
-- • period_start / period_end         the paid period the payment bought.
-- • receipt_sent_at                    claimed by the sender, so the browser and
--   the Razorpay webhook never email the same payment twice.
-- • email_log                          one welcome email per user.
-- =====================================================================

create table public.invoice_counters (
  fy   text primary key check (fy ~ '^[0-9]{4}-[0-9]{2}$'),
  last int  not null default 0
);
alter table public.invoice_counters enable row level security; -- server only

alter table public.subscription_payments
  add column invoice_no      text unique,
  add column period_start    timestamptz,
  add column period_end      timestamptz,
  add column receipt_sent_at timestamptz;

-- Indian financial year of a moment, e.g. 2026-11-20 → '2026-27'
create or replace function public.financial_year(p_at timestamptz) returns text
language sql immutable set search_path = public as $$
  select to_char(y, 'FM0000') || '-' || to_char((y + 1) % 100, 'FM00')
  from (select case when extract(month from (p_at at time zone 'Asia/Kolkata')) >= 4
                    then extract(year from (p_at at time zone 'Asia/Kolkata'))::int
                    else extract(year from (p_at at time zone 'Asia/Kolkata'))::int - 1 end as y) s
$$;

create or replace function public.next_subscription_invoice_no(p_at timestamptz) returns text
language plpgsql volatile security definer set search_path = public as $$
declare v_fy text := public.financial_year(coalesce(p_at, now())); v_n int;
begin
  insert into invoice_counters (fy, last) values (v_fy, 1)
  on conflict (fy) do update set last = invoice_counters.last + 1
  returning last into v_n;
  return 'UXB/' || v_fy || '/' || lpad(v_n::text, 4, '0');
end $$;

create or replace function public.subscription_payment_number() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'captured' and new.invoice_no is null then
    new.invoice_no := public.next_subscription_invoice_no(coalesce(new.paid_at, now()));
  end if;
  return new;
end $$;
create trigger subscription_payments_number before insert or update of status on public.subscription_payments
  for each row execute function public.subscription_payment_number();

-- Number the payments made so far, oldest first.
do $$
declare r record;
begin
  for r in select id, coalesce(paid_at, created_at) as at from subscription_payments
           where status = 'captured' and invoice_no is null order by coalesce(paid_at, created_at), created_at loop
    update subscription_payments set invoice_no = public.next_subscription_invoice_no(r.at) where id = r.id;
  end loop;
end $$;

-- Remember which period each payment paid for (shown on the invoice).
create or replace function public.subscription_payment_period(p_pay uuid, p_end timestamptz, p_cycle public.billing_cycle) returns void
language sql volatile security definer set search_path = public as $$
  update subscription_payments
  set period_end = p_end, period_start = p_end - case p_cycle when 'yearly' then interval '1 year' else interval '1 month' end
  where id = p_pay and p_end is not null;
$$;

create or replace function public.checkout_complete(p_order text, p_rzp_payment text, p_amount int default null) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare o public.checkout_orders; v_pay uuid; v_end timestamptz;
begin
  select * into o from checkout_orders where id = p_order for update;
  if not found then raise exception using message = 'invalid_input', errcode = '22023', hint = 'order'; end if;
  if o.status = 'paid' then
    return jsonb_build_object('already', true, 'payment_id', o.payment_id,
      'current_period_end', (select current_period_end from subscriptions where org_id = o.org_id));
  end if;
  if p_amount is not null and p_amount <> o.amount_paise then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'amount';
  end if;
  insert into subscription_payments (org_id, rzp_payment_id, plan_code, amount_paise, status, paid_at, method, cycle, reference, recorded_by)
  values (o.org_id, p_rzp_payment, o.plan_code, o.amount_paise, 'captured', now(), 'razorpay', o.cycle, o.id, o.created_by)
  on conflict (rzp_payment_id) do nothing
  returning id into v_pay;
  if v_pay is null then  -- the same Razorpay payment came in through the other path first
    select id into v_pay from subscription_payments where rzp_payment_id = p_rzp_payment;
  else
    v_end := public.subscription_extend(o.org_id, o.plan_code, o.cycle);
    perform public.subscription_payment_period(v_pay, v_end, o.cycle);
  end if;
  update checkout_orders set status = 'paid', paid_at = now(), payment_id = v_pay where id = o.id;
  return jsonb_build_object('already', false, 'payment_id', v_pay, 'current_period_end',
    coalesce(v_end, (select current_period_end from subscriptions where org_id = o.org_id)));
end $$;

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
  if p_extend then
    v_end := public.subscription_extend(p_org, p_plan, p_cycle::public.billing_cycle);
    perform public.subscription_payment_period(v_id, v_end, p_cycle::public.billing_cycle);
  end if;
  return jsonb_build_object('payment_id', v_id, 'current_period_end', v_end);
end $$;

-- Lets the owner's server (x-platform-key) prove who it is before asking for a receipt email.
create or replace function public.platform_check() returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.platform_guard();
  return true;
end $$;

-- ---------------------------------------------------------------------
-- One welcome email per user (and room for other one-off emails).
-- ---------------------------------------------------------------------
create table public.email_log (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind    text not null check (kind ~ '^[a-z_]{2,40}$'),
  ref     text not null default '',
  sent_at timestamptz not null default now(),
  primary key (user_id, kind, ref)
);
alter table public.email_log enable row level security; -- server only

-- ---------------------------------------------------------------------
-- Grants (only the new functions; earlier anon grants stay as they are)
-- ---------------------------------------------------------------------
grant all on public.invoice_counters, public.email_log to service_role;
revoke execute on function public.next_subscription_invoice_no(timestamptz), public.subscription_payment_number(),
  public.subscription_payment_period(uuid, timestamptz, public.billing_cycle), public.financial_year(timestamptz)
  from public, anon, authenticated;
grant execute on function public.next_subscription_invoice_no(timestamptz),
  public.subscription_payment_period(uuid, timestamptz, public.billing_cycle), public.financial_year(timestamptz) to service_role;
revoke execute on function public.checkout_complete(text, text, int) from public, anon, authenticated;
grant execute on function public.checkout_complete(text, text, int) to service_role;
revoke execute on function public.platform_check() from public;
grant execute on function public.platform_check() to anon, authenticated, service_role;
