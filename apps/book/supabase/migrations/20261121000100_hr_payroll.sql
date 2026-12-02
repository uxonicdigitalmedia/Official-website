-- =====================================================================
-- UXONIC HR: salary and monthly payroll.
--
--  * employee_pay: monthly salary and an optional fixed deduction per
--    absent day, per employee. Only HR admins (hr.employees.manage) can see
--    or change pay; an employee sees only their own.
--  * payslips: one per employee per month, worked out from attendance,
--    leave, holidays and weekly offs:
--      present = paid · half day = half lost · absent / not marked = lost
--      approved paid leave = paid · unpaid leave (LOP) = lost
--      holidays and weekly offs are not working days
--      days after today (current month) are not counted as lost
--    With a fixed rate: salary for the days employed − rate × lost days.
--    Without: salary × paid days ÷ working days.
--    Allowances, bonus and other deductions are added by hand. Drafts can be
--    regenerated (manual amounts are kept); paid payslips are locked.
-- =====================================================================

create table public.employee_pay (
  org_id           uuid not null,
  employee_id      uuid primary key,
  monthly_salary   numeric(12,2) not null default 0 check (monthly_salary >= 0),
  absent_deduction numeric(12,2) check (absent_deduction is null or absent_deduction >= 0),
  updated_at       timestamptz not null default now(),
  foreign key (org_id, employee_id) references public.employees (org_id, id) on delete cascade
);
create trigger employee_pay_updated before update on public.employee_pay for each row execute function public.set_updated_at();

create table public.payslips (
  id              uuid primary key default gen_random_uuid(),
  org_id          uuid not null,
  employee_id     uuid not null,
  month           date not null check (extract(day from month) = 1),
  working_days    numeric(5,1) not null default 0,
  paid_days       numeric(5,1) not null default 0,
  present_days    numeric(5,1) not null default 0,
  half_days       numeric(5,1) not null default 0,
  leave_days      numeric(5,1) not null default 0,   -- paid leave
  lost_days       numeric(5,1) not null default 0,   -- absent + not marked + unpaid leave + half of half days
  unmarked_days   numeric(5,1) not null default 0,
  monthly_salary  numeric(12,2) not null default 0,
  absent_rate     numeric(12,2),
  absent_amount   numeric(12,2) not null default 0,
  earned          numeric(12,2) not null default 0,
  allowances      numeric(12,2) not null default 0 check (allowances >= 0),
  bonus           numeric(12,2) not null default 0 check (bonus >= 0),
  deductions      numeric(12,2) not null default 0 check (deductions >= 0),
  net_pay         numeric(12,2) not null default 0,
  status          text not null default 'draft' check (status in ('draft', 'paid')),
  paid_on         date,
  payment_method  text check (payment_method is null or char_length(payment_method) <= 40),
  note            text check (note is null or char_length(note) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (employee_id, month),
  foreign key (org_id, employee_id) references public.employees (org_id, id) on delete cascade
);
create index payslips_org_month_idx on public.payslips (org_id, month);
create trigger payslips_updated before update on public.payslips for each row execute function public.set_updated_at();
create trigger audit_payslips after insert or update or delete on public.payslips for each row execute function public.audit_row();

alter table public.employee_pay enable row level security;
alter table public.payslips     enable row level security;
create policy employee_pay_read on public.employee_pay for select to authenticated
  using (public.hr_can_read(org_id) and (public.has_permission(org_id, 'hr.employees.manage') or public.hr_is_mine(employee_id)));
create policy payslips_read on public.payslips for select to authenticated
  using (public.hr_can_read(org_id) and (public.has_permission(org_id, 'hr.employees.manage') or public.hr_is_mine(employee_id)));
grant select on public.employee_pay, public.payslips to authenticated;
grant all on public.employee_pay, public.payslips to service_role;

create or replace function public.hr_payroll_guard(p_org uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.hr_can_write(p_org) and public.has_permission(p_org, 'hr.employees.manage')) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
end $$;

-- Salary and fixed absent deduction for one employee.
create or replace function public.hr_set_pay(p_employee uuid, p_salary numeric, p_absent_deduction numeric default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_org uuid := (select org_id from employees where id = p_employee);
begin
  if v_org is null then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  perform public.hr_payroll_guard(v_org);
  if p_salary is null or p_salary < 0 or (p_absent_deduction is not null and p_absent_deduction < 0) then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  insert into employee_pay (org_id, employee_id, monthly_salary, absent_deduction)
  values (v_org, p_employee, round(p_salary, 2), round(p_absent_deduction, 2))
  on conflict (employee_id) do update set monthly_salary = excluded.monthly_salary, absent_deduction = excluded.absent_deduction;
end $$;

-- Attendance summary and pay for one employee and month (no writes).
create or replace function public.hr_pay_calc(p_employee uuid, p_month date)
returns table (working_days numeric, paid_days numeric, present_days numeric, half_days numeric, leave_days numeric,
               lost_days numeric, unmarked_days numeric, monthly_salary numeric, absent_rate numeric, absent_amount numeric, earned numeric)
language plpgsql stable security definer set search_path = public as $$
declare
  e employees%rowtype;
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_today date;
  v_salary numeric := 0; v_rate numeric;
  v_total numeric := 0; v_window numeric := 0;
  v_present numeric := 0; v_half numeric := 0; v_leave numeric := 0; v_lost numeric := 0; v_unmarked numeric := 0;
  v_base numeric; v_cut numeric;
  d date; a attendance%rowtype; lv record; found_a boolean;
begin
  select * into e from employees where id = p_employee;
  v_today := public.hr_today(e.org_id);
  select ep.monthly_salary, ep.absent_deduction into v_salary, v_rate from employee_pay ep where ep.employee_id = p_employee;
  v_salary := coalesce(v_salary, 0);

  for d in select g::date from generate_series(v_from, v_to, interval '1 day') g loop
    -- holidays and weekly offs are not working days
    if extract(dow from d)::smallint = any (e.weekly_offs) or exists (select 1 from holidays h where h.org_id = e.org_id and h.date = d) then
      continue;
    end if;
    v_total := v_total + 1;
    if d < coalesce(e.date_of_joining, '-infinity'::date) or d > coalesce(e.exit_date, 'infinity'::date) then
      continue;  -- not employed that day: outside the window, not paid
    end if;
    v_window := v_window + 1;
    if d > v_today then continue; end if;  -- not happened yet: not counted as lost

    select * into a from attendance where employee_id = p_employee and date = d;
    found_a := found;
    select r.half_day, t.is_paid into lv from leave_requests r join leave_types t on t.id = r.leave_type_id
      where r.employee_id = p_employee and r.status = 'approved' and d between r.from_date and r.to_date limit 1;

    if found_a and a.status = 'present' then
      v_present := v_present + 1;
    elsif found_a and a.status = 'half_day' then
      v_half := v_half + 1; v_lost := v_lost + 0.5;
    elsif lv is not null and lv.is_paid is not null then
      if lv.is_paid then v_leave := v_leave + 1;
      else v_lost := v_lost + case when lv.half_day then 0.5 else 1 end;
      end if;
    elsif found_a and a.status = 'on_leave' then
      v_leave := v_leave + 1;
    elsif found_a and a.status = 'absent' then
      v_lost := v_lost + 1;
    elsif d < v_today then  -- today is still going on: not marked yet is not absent
      v_unmarked := v_unmarked + 1; v_lost := v_lost + 1;
    end if;
    lv := null;
  end loop;

  v_base := case when v_total > 0 then round(v_salary * v_window / v_total, 2) else 0 end;
  v_cut := case
    when v_rate is not null then least(v_base, round(v_rate * v_lost, 2))
    when v_total > 0 then least(v_base, round(v_salary * v_lost / v_total, 2))
    else 0 end;

  return query select v_total, greatest(v_window - v_lost, 0), v_present, v_half, v_leave, v_lost, v_unmarked,
    round(v_salary, 2), v_rate, v_cut, round(v_base - v_cut, 2);
end $$;

-- Create or refresh the drafts for a month (paid payslips are left alone).
create or replace function public.hr_payroll_generate(p_org uuid, p_month date) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  e record; c record; n int := 0;
begin
  perform public.hr_payroll_guard(p_org);
  if v_from > date_trunc('month', public.hr_today(p_org)) then
    raise exception using message = 'date_in_future', errcode = 'P0001';
  end if;
  for e in
    select emp.id from employees emp
    where emp.org_id = p_org
      and coalesce(emp.date_of_joining, v_from) <= v_to
      and (emp.exit_date is null or emp.exit_date >= v_from)
      and (emp.is_active or emp.exit_date is not null)
      and not exists (select 1 from payslips p where p.employee_id = emp.id and p.month = v_from and p.status = 'paid')
  loop
    select * into c from public.hr_pay_calc(e.id, v_from);
    insert into payslips (org_id, employee_id, month, working_days, paid_days, present_days, half_days, leave_days, lost_days,
                          unmarked_days, monthly_salary, absent_rate, absent_amount, earned, net_pay)
    values (p_org, e.id, v_from, c.working_days, c.paid_days, c.present_days, c.half_days, c.leave_days, c.lost_days,
            c.unmarked_days, c.monthly_salary, c.absent_rate, c.absent_amount, c.earned, c.earned)
    on conflict (employee_id, month) do update set
      working_days = excluded.working_days, paid_days = excluded.paid_days, present_days = excluded.present_days,
      half_days = excluded.half_days, leave_days = excluded.leave_days, lost_days = excluded.lost_days,
      unmarked_days = excluded.unmarked_days, monthly_salary = excluded.monthly_salary, absent_rate = excluded.absent_rate,
      absent_amount = excluded.absent_amount, earned = excluded.earned,
      net_pay = greatest(excluded.earned + payslips.allowances + payslips.bonus - payslips.deductions, 0)
    where payslips.status = 'draft';
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.hr_payslip_update(p_id uuid, p_allowances numeric, p_bonus numeric, p_deductions numeric, p_note text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare s payslips%rowtype;
begin
  select * into s from payslips where id = p_id for update;
  if not found then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  perform public.hr_payroll_guard(s.org_id);
  if s.status = 'paid' then raise exception using message = 'document_locked', errcode = 'P0001'; end if;
  if coalesce(p_allowances, 0) < 0 or coalesce(p_bonus, 0) < 0 or coalesce(p_deductions, 0) < 0 then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  update payslips set allowances = round(coalesce(p_allowances, 0), 2), bonus = round(coalesce(p_bonus, 0), 2),
    deductions = round(coalesce(p_deductions, 0), 2), note = nullif(btrim(coalesce(p_note, '')), ''),
    net_pay = greatest(earned + round(coalesce(p_allowances, 0), 2) + round(coalesce(p_bonus, 0), 2) - round(coalesce(p_deductions, 0), 2), 0)
  where id = p_id;
end $$;

create or replace function public.hr_payslip_status(p_id uuid, p_status text, p_paid_on date default null, p_method text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare s payslips%rowtype;
begin
  select * into s from payslips where id = p_id for update;
  if not found or p_status not in ('draft', 'paid') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  perform public.hr_payroll_guard(s.org_id);
  update payslips set status = p_status,
    paid_on = case when p_status = 'paid' then coalesce(p_paid_on, public.hr_today(s.org_id)) end,
    payment_method = case when p_status = 'paid' then nullif(btrim(coalesce(p_method, '')), '') end
  where id = p_id;
end $$;

revoke execute on function public.hr_payroll_guard(uuid), public.hr_pay_calc(uuid, date) from public, anon, authenticated;
revoke execute on function public.hr_set_pay(uuid, numeric, numeric), public.hr_payroll_generate(uuid, date),
  public.hr_payslip_update(uuid, numeric, numeric, numeric, text), public.hr_payslip_status(uuid, text, date, text) from public, anon;
grant execute on function public.hr_set_pay(uuid, numeric, numeric), public.hr_payroll_generate(uuid, date),
  public.hr_payslip_update(uuid, numeric, numeric, numeric, text), public.hr_payslip_status(uuid, text, date, text) to authenticated;
grant execute on function public.hr_payroll_guard(uuid), public.hr_pay_calc(uuid, date) to service_role;
