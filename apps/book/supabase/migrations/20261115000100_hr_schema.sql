-- =====================================================================
-- UXONIC HR — employees, departments, shifts, attendance, holidays, leave
--
-- An employee is not the same as a workspace member: shop staff may never log in.
-- An employee can be linked to a member (user_id) — then that person can check in
-- from their phone, see their own attendance and apply for leave.
-- Attendance and leave decisions only change through the RPCs below.
-- =====================================================================

create type public.employment_type   as enum ('full_time', 'part_time', 'contract', 'intern');
create type public.attendance_status as enum ('present', 'half_day', 'absent', 'on_leave');
create type public.leave_status      as enum ('pending', 'approved', 'rejected', 'cancelled');

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.departments (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 60),
  created_at timestamptz not null default now(),
  unique (org_id, id)
);
create unique index departments_name_uq on public.departments (org_id, lower(name));

create table public.shifts (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null references public.organizations (id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 60),
  start_time    time not null,
  end_time      time not null check (end_time <> start_time),
  grace_minutes int not null default 10 check (grace_minutes between 0 and 240),
  is_default    boolean not null default false,
  created_at    timestamptz not null default now(),
  unique (org_id, id)
);
create unique index shifts_one_default on public.shifts (org_id) where is_default;

create table public.employees (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  user_id           uuid references auth.users (id) on delete set null,
  employee_code     text check (employee_code is null or employee_code ~ '^[A-Za-z0-9/-]{1,20}$'),
  full_name         text not null check (char_length(btrim(full_name)) between 1 and 120),
  email             text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone             text check (phone is null or phone ~ '^\+?[0-9 ()-]{7,20}$'),
  department_id     uuid,
  designation       text check (designation is null or char_length(designation) <= 80),
  shift_id          uuid,
  manager_id        uuid,
  employment_type   public.employment_type not null default 'full_time',
  date_of_joining   date,
  date_of_birth     date check (date_of_birth is null or date_of_birth > '1900-01-01'),
  weekly_offs       smallint[] not null default '{0}' check (weekly_offs <@ '{0,1,2,3,4,5,6}'::smallint[]),
  address           jsonb not null default '{}'::jsonb check (jsonb_typeof(address) = 'object'),
  emergency_contact text check (emergency_contact is null or char_length(emergency_contact) <= 200),
  notes             text check (notes is null or char_length(notes) <= 2000),
  is_active         boolean not null default true,
  exit_date         date,
  created_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (org_id, id),
  foreign key (org_id, department_id) references public.departments (org_id, id) on delete set null (department_id),
  foreign key (org_id, shift_id) references public.shifts (org_id, id) on delete set null (shift_id),
  foreign key (org_id, manager_id) references public.employees (org_id, id) on delete set null (manager_id),
  check (manager_id is null or manager_id <> id)
);
create unique index employees_code_uq on public.employees (org_id, lower(employee_code)) where employee_code is not null;
create unique index employees_user_uq on public.employees (org_id, user_id) where user_id is not null;
create index employees_org_idx on public.employees (org_id, is_active, full_name);
create trigger employees_updated before update on public.employees for each row execute function public.set_updated_at();

create table public.holidays (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  date       date not null,
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (org_id, date)
);

create table public.leave_types (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  code         text not null check (code ~ '^[A-Z]{1,6}$'),
  annual_quota numeric(5,1) not null default 0 check (annual_quota between 0 and 365), -- 0 = no limit
  is_paid      boolean not null default true,
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (org_id, id),
  unique (org_id, code)
);

create table public.attendance (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null,
  employee_id       uuid not null,
  date              date not null,
  check_in          timestamptz,
  check_out         timestamptz,
  status            public.attendance_status not null default 'present',
  late_minutes      int not null default 0,
  worked_minutes    int,
  check_in_location jsonb check (check_in_location is null or jsonb_typeof(check_in_location) = 'object'),
  source            text not null default 'self' check (source in ('self', 'manager')),
  note              text check (note is null or char_length(note) <= 500),
  updated_by        uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  foreign key (org_id, employee_id) references public.employees (org_id, id) on delete cascade,
  unique (employee_id, date),
  check (check_out is null or (check_in is not null and check_out >= check_in))
);
create index attendance_org_date_idx on public.attendance (org_id, date);
create trigger attendance_updated before update on public.attendance for each row execute function public.set_updated_at();

create table public.leave_requests (
  id            uuid primary key default gen_random_uuid(),
  org_id        uuid not null,
  employee_id   uuid not null,
  leave_type_id uuid not null,
  from_date     date not null,
  to_date       date not null,
  half_day      boolean not null default false,
  days          numeric(5,1) not null default 0,
  reason        text check (reason is null or char_length(reason) <= 500),
  status        public.leave_status not null default 'pending',
  decided_by    uuid references auth.users (id) on delete set null,
  decided_at    timestamptz,
  decision_note text check (decision_note is null or char_length(decision_note) <= 500),
  created_by    uuid references auth.users (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  foreign key (org_id, employee_id) references public.employees (org_id, id) on delete cascade,
  foreign key (org_id, leave_type_id) references public.leave_types (org_id, id),
  check (to_date >= from_date and to_date - from_date <= 366),
  check (not half_day or from_date = to_date)
);
create index leave_requests_org_idx on public.leave_requests (org_id, status, from_date);
create index leave_requests_emp_idx on public.leave_requests (employee_id, from_date);
create trigger leave_requests_updated before update on public.leave_requests for each row execute function public.set_updated_at();

create trigger audit_employees      after insert or update or delete on public.employees      for each row execute function public.audit_row();
create trigger audit_attendance     after insert or update or delete on public.attendance     for each row execute function public.audit_row();
create trigger audit_leave_requests after insert or update or delete on public.leave_requests for each row execute function public.audit_row();

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------
create or replace function public.hr_can_read(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_org_member(p_org) and public.org_has_module(p_org, 'hr');
$$;

create or replace function public.hr_can_write(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.hr_can_read(p_org) and public.org_is_writable(p_org);
$$;

/** The signed-in user's own employee record in this workspace (null if none). */
create or replace function public.hr_my_employee(p_org uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from employees where org_id = p_org and user_id = auth.uid() and is_active limit 1;
$$;

create or replace function public.hr_is_mine(p_employee uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where id = p_employee and user_id = auth.uid());
$$;

create or replace function public.hr_today(p_org uuid) returns date
language sql stable security definer set search_path = public as $$
  select (now() at time zone coalesce((select timezone from organizations where id = p_org), 'Asia/Kolkata'))::date;
$$;

/** Working days between two dates for an employee (skips their weekly offs and the workspace's holidays). */
create or replace function public.hr_working_days(p_employee uuid, p_from date, p_to date) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int
  from employees e, generate_series(p_from, p_to, interval '1 day') d
  where e.id = p_employee
    and not (extract(dow from d)::smallint = any (e.weekly_offs))
    and not exists (select 1 from holidays h where h.org_id = e.org_id and h.date = d::date);
$$;

-- ---------------------------------------------------------------------
-- Integrity triggers
-- ---------------------------------------------------------------------
create or replace function public.employees_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and not exists (select 1 from memberships where org_id = new.org_id and user_id = new.user_id) then
    raise exception using message = 'not_a_member', errcode = 'P0001';
  end if;
  if new.exit_date is not null and new.is_active then new.is_active := false; end if;
  return new;
end $$;
create trigger employees_check before insert or update of user_id, exit_date, is_active on public.employees
  for each row execute function public.employees_check();

-- Worked time, late marks and half days are derived, never typed in.
create or replace function public.attendance_compute() returns trigger
language plpgsql security definer set search_path = public as $$
declare s shifts%rowtype; tz text; v_start timestamptz; v_len int; v_late int;
begin
  select o.timezone into tz from organizations o where o.id = new.org_id;
  select sh.* into s from employees e join shifts sh on sh.id = e.shift_id where e.id = new.employee_id;
  if not found then select * into s from shifts where org_id = new.org_id and is_default; end if;

  new.worked_minutes := case when new.check_in is not null and new.check_out is not null
                             then (extract(epoch from new.check_out - new.check_in) / 60)::int end;
  new.late_minutes := 0;
  if new.check_in is not null and s.id is not null and new.status in ('present', 'half_day') then
    v_start := (new.date + s.start_time) at time zone coalesce(tz, 'Asia/Kolkata');
    v_late := (extract(epoch from new.check_in - v_start) / 60)::int;
    if v_late > s.grace_minutes then new.late_minutes := v_late; end if;
  end if;
  -- Self check-out with less than half a shift worked counts as a half day.
  if new.source = 'self' and new.status = 'present' and new.worked_minutes is not null and s.id is not null then
    v_len := (extract(epoch from (s.end_time - s.start_time)) / 60)::int;
    if v_len <= 0 then v_len := v_len + 1440; end if; -- night shift
    if new.worked_minutes < v_len / 2 then new.status := 'half_day'; end if;
  end if;
  if new.status in ('absent', 'on_leave') then new.check_in := null; new.check_out := null; new.worked_minutes := null; end if;
  return new;
end $$;
create trigger attendance_compute before insert or update on public.attendance for each row execute function public.attendance_compute();

-- Leave days, overlaps and balances are checked when a request is made.
create or replace function public.leave_request_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare lt leave_types%rowtype; v_used numeric;
begin
  if tg_op = 'UPDATE' and (new.from_date, new.to_date, new.half_day, new.leave_type_id, new.employee_id)
                       is not distinct from (old.from_date, old.to_date, old.half_day, old.leave_type_id, old.employee_id) then
    return new;
  end if;
  new.days := case when new.half_day then 0.5 else public.hr_working_days(new.employee_id, new.from_date, new.to_date) end;
  if new.half_day and public.hr_working_days(new.employee_id, new.from_date, new.to_date) = 0 then new.days := 0; end if;
  if new.days = 0 then raise exception using message = 'leave_no_working_days', errcode = 'P0001'; end if;
  if exists (select 1 from leave_requests r where r.employee_id = new.employee_id and r.id <> new.id
             and r.status in ('pending', 'approved') and r.from_date <= new.to_date and r.to_date >= new.from_date) then
    raise exception using message = 'leave_overlap', errcode = 'P0001';
  end if;
  select * into lt from leave_types where id = new.leave_type_id;
  if not lt.is_active then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  if lt.is_paid and lt.annual_quota > 0 then
    select coalesce(sum(days), 0) into v_used from leave_requests r
    where r.employee_id = new.employee_id and r.leave_type_id = new.leave_type_id and r.id <> new.id
      and r.status in ('pending', 'approved') and extract(year from r.from_date) = extract(year from new.from_date);
    if v_used + new.days > lt.annual_quota then raise exception using message = 'leave_balance_exceeded', errcode = 'P0001'; end if;
  end if;
  return new;
end $$;
create trigger leave_requests_check before insert or update on public.leave_requests for each row execute function public.leave_request_check();

-- Tell approvers about a new request (not the person who asked).
create or replace function public.leave_request_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (org_id, user_id, kind, title, link, data)
  select new.org_id, m.user_id, 'leave.requested', left(e.full_name, 200), '/' || o.slug || '/hr/leave?status=pending',
         jsonb_build_object('name', e.full_name, 'days', new.days)
  from memberships m
  join employees e on e.id = new.employee_id
  join organizations o on o.id = new.org_id
  where m.org_id = new.org_id and m.status = 'active' and m.user_id is distinct from auth.uid()
    and m.user_id is distinct from e.user_id
    and public.role_has_permission(new.org_id, m.role, 'hr.leave.approve');
  return new;
end $$;
create trigger leave_requests_notify after insert on public.leave_requests for each row execute function public.leave_request_notify();

-- ---------------------------------------------------------------------
-- RPCs: attendance
-- ---------------------------------------------------------------------
create or replace function public.hr_check_in(p_org uuid, p_location jsonb default null) returns public.attendance
language plpgsql volatile security definer set search_path = public as $$
declare v_emp uuid; v_today date; a attendance%rowtype;
begin
  if not public.hr_can_write(p_org) then raise exception using message = 'forbidden', errcode = '42501'; end if;
  v_emp := public.hr_my_employee(p_org);
  if v_emp is null then raise exception using message = 'not_an_employee', errcode = 'P0001'; end if;
  if p_location is not null and (jsonb_typeof(p_location) <> 'object' or pg_column_size(p_location) > 512) then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  v_today := public.hr_today(p_org);
  select * into a from attendance where employee_id = v_emp and date = v_today for update;
  if found and a.check_in is not null then raise exception using message = 'already_checked_in', errcode = 'P0001'; end if;
  if found then
    update attendance set check_in = now(), status = 'present', source = 'self', check_in_location = p_location, updated_by = auth.uid()
    where id = a.id returning * into a;
  else
    insert into attendance (org_id, employee_id, date, check_in, status, source, check_in_location, updated_by)
    values (p_org, v_emp, v_today, now(), 'present', 'self', p_location, auth.uid()) returning * into a;
  end if;
  return a;
end $$;

create or replace function public.hr_check_out(p_org uuid) returns public.attendance
language plpgsql volatile security definer set search_path = public as $$
declare v_emp uuid; a attendance%rowtype;
begin
  if not public.hr_can_write(p_org) then raise exception using message = 'forbidden', errcode = '42501'; end if;
  v_emp := public.hr_my_employee(p_org);
  if v_emp is null then raise exception using message = 'not_an_employee', errcode = 'P0001'; end if;
  -- the open day may be yesterday for a night shift
  select * into a from attendance where employee_id = v_emp and check_in is not null and check_out is null
    and date >= public.hr_today(p_org) - 1 order by date desc limit 1 for update;
  if not found then raise exception using message = 'not_checked_in', errcode = 'P0001'; end if;
  update attendance set check_out = greatest(now(), check_in), updated_by = auth.uid() where id = a.id returning * into a;
  return a;
end $$;

-- Managers correct or mark a day (p_status null clears it).
create or replace function public.hr_set_attendance(p_employee uuid, p_date date, p_status text,
  p_check_in timestamptz default null, p_check_out timestamptz default null, p_note text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare v_org uuid;
begin
  select org_id into v_org from employees where id = p_employee;
  if v_org is null or not public.hr_can_write(v_org) or not public.has_permission(v_org, 'hr.attendance.manage') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if p_date > public.hr_today(v_org) then raise exception using message = 'date_in_future', errcode = 'P0001'; end if;
  if p_status is null then delete from attendance where employee_id = p_employee and date = p_date; return; end if;
  if p_status not in ('present', 'half_day', 'absent', 'on_leave') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  if p_check_out is not null and (p_check_in is null or p_check_out < p_check_in) then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  insert into attendance (org_id, employee_id, date, check_in, check_out, status, source, note, updated_by)
  values (v_org, p_employee, p_date, p_check_in, p_check_out, p_status::attendance_status, 'manager', nullif(btrim(p_note), ''), auth.uid())
  on conflict (employee_id, date) do update set check_in = excluded.check_in, check_out = excluded.check_out, status = excluded.status,
    source = 'manager', note = excluded.note, updated_by = auth.uid();
end $$;

-- ---------------------------------------------------------------------
-- RPCs: leave
-- ---------------------------------------------------------------------
create or replace function public.hr_decide_leave(p_id uuid, p_status text, p_note text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
declare r leave_requests%rowtype; v_owner uuid; v_slug text;
begin
  select * into r from leave_requests where id = p_id for update;
  if not found or not public.hr_can_write(r.org_id) or not public.has_permission(r.org_id, 'hr.leave.approve') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if p_status not in ('approved', 'rejected') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  if r.status <> 'pending' then raise exception using message = 'invalid_status', errcode = 'P0001'; end if;
  select user_id into v_owner from employees where id = r.employee_id;
  if v_owner = auth.uid() and public.org_role(r.org_id) <> 'admin' then
    raise exception using message = 'cannot_approve_own', errcode = 'P0001';
  end if;
  update leave_requests set status = p_status::leave_status, decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(p_note), '')
  where id = p_id;
  if v_owner is not null and v_owner <> auth.uid() then
    select slug into v_slug from organizations where id = r.org_id;
    insert into notifications (org_id, user_id, kind, title, link, data)
    values (r.org_id, v_owner, 'leave.' || p_status, 'Leave ' || p_status, '/' || v_slug || '/hr/leave',
            jsonb_build_object('from', r.from_date, 'days', r.days));
  end if;
end $$;

-- The employee cancels their own request (pending, or approved and not started); approvers can cancel any.
create or replace function public.hr_cancel_leave(p_id uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare r leave_requests%rowtype; v_mine boolean; v_approver boolean;
begin
  select * into r from leave_requests where id = p_id for update;
  if not found or not public.hr_can_write(r.org_id) then raise exception using message = 'forbidden', errcode = '42501'; end if;
  v_mine := public.hr_is_mine(r.employee_id);
  v_approver := public.has_permission(r.org_id, 'hr.leave.approve');
  if not (v_mine or v_approver) then raise exception using message = 'forbidden', errcode = '42501'; end if;
  if r.status not in ('pending', 'approved') then raise exception using message = 'invalid_status', errcode = 'P0001'; end if;
  if r.status = 'approved' and not v_approver and r.from_date <= public.hr_today(r.org_id) then
    raise exception using message = 'invalid_status', errcode = 'P0001';
  end if;
  update leave_requests set status = 'cancelled', decided_by = auth.uid(), decided_at = now() where id = p_id;
end $$;

create or replace function public.hr_leave_balances(p_employee uuid, p_year int default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_org uuid; v_year int;
begin
  select org_id into v_org from employees where id = p_employee;
  if v_org is null or not public.hr_can_read(v_org)
     or not (public.hr_is_mine(p_employee) or public.has_permission(v_org, 'hr.leave.approve') or public.has_permission(v_org, 'hr.attendance.manage')) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  v_year := coalesce(p_year, extract(year from public.hr_today(v_org))::int);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
      'leave_type_id', lt.id, 'name', lt.name, 'code', lt.code, 'paid', lt.is_paid, 'quota', lt.annual_quota,
      'used', coalesce(u.used, 0), 'pending', coalesce(u.pending, 0),
      'balance', case when lt.annual_quota > 0 then lt.annual_quota - coalesce(u.used, 0) - coalesce(u.pending, 0) end
    ) order by lt.name), '[]'::jsonb)
    from leave_types lt
    left join (
      select leave_type_id, sum(days) filter (where status = 'approved') used, sum(days) filter (where status = 'pending') pending
      from leave_requests where employee_id = p_employee and extract(year from from_date) = v_year group by leave_type_id
    ) u on u.leave_type_id = lt.id
    where lt.org_id = v_org and lt.is_active
  );
end $$;

-- ---------------------------------------------------------------------
-- Monthly register and overview
-- ---------------------------------------------------------------------
-- Day codes: P present, H half day, A absent, L leave, HO holiday, WO weekly off, '' not counted (future / before joining).
create or replace function public.hr_month(p_org uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_from date := date_trunc('month', p_month)::date; v_to date; v_today date; v_all boolean;
begin
  if not public.hr_can_read(p_org) then raise exception using message = 'forbidden', errcode = '42501'; end if;
  v_to := (v_from + interval '1 month - 1 day')::date;
  v_today := public.hr_today(p_org);
  v_all := public.has_permission(p_org, 'hr.attendance.manage');
  return jsonb_build_object(
    'from', v_from, 'to', v_to,
    'holidays', (select coalesce(jsonb_agg(jsonb_build_object('date', date, 'name', name) order by date), '[]'::jsonb)
                 from holidays where org_id = p_org and date between v_from and v_to),
    'employees', (
      select coalesce(jsonb_agg(row order by row ->> 'name'), '[]'::jsonb) from (
        select jsonb_build_object(
          'id', e.id, 'name', e.full_name, 'code', e.employee_code,
          'department', (select name from departments where id = e.department_id),
          'cells', jsonb_agg(c.code order by c.d),
          'present', count(*) filter (where c.code = 'P'), 'half', count(*) filter (where c.code = 'H'),
          'absent', count(*) filter (where c.code = 'A'), 'leave', count(*) filter (where c.code = 'L'),
          'late', count(*) filter (where c.late > 0),
          'worked_minutes', coalesce(sum(c.worked), 0)
        ) as row
        from employees e
        cross join lateral (
          select d::date as d, a.late_minutes as late, a.worked_minutes as worked,
            case
              when d::date > v_today or d::date < coalesce(e.date_of_joining, '-infinity'::date) or d::date > coalesce(e.exit_date, 'infinity'::date) then ''
              when a.status = 'present' then 'P'
              when a.status = 'half_day' then 'H'
              when a.status = 'on_leave' then 'L'
              when a.status = 'absent' then 'A'
              when exists (select 1 from leave_requests r where r.employee_id = e.id and r.status = 'approved' and d::date between r.from_date and r.to_date) then 'L'
              when exists (select 1 from holidays h where h.org_id = p_org and h.date = d::date) then 'HO'
              when extract(dow from d)::smallint = any (e.weekly_offs) then 'WO'
              when d::date = v_today then ''
              else 'A'
            end as code
          from generate_series(v_from, v_to, interval '1 day') d
          left join attendance a on a.employee_id = e.id and a.date = d::date
        ) c
        where e.org_id = p_org
          and (e.is_active or e.exit_date >= v_from)
          and coalesce(e.date_of_joining, v_from) <= v_to
          and (v_all or e.user_id = auth.uid())
        group by e.id
      ) x
    )
  );
end $$;

create or replace function public.hr_overview(p_org uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_today date; v_me uuid; v_team jsonb := null;
begin
  if not public.hr_can_read(p_org) then raise exception using message = 'forbidden', errcode = '42501'; end if;
  v_today := public.hr_today(p_org);
  v_me := public.hr_my_employee(p_org);
  if public.has_permission(p_org, 'hr.attendance.manage') then
    with emp as (
      select e.* from employees e where e.org_id = p_org and e.is_active and coalesce(e.date_of_joining, v_today) <= v_today
    ), today as (
      select e.id, a.status, a.check_in, a.late_minutes,
        exists (select 1 from leave_requests r where r.employee_id = e.id and r.status = 'approved' and v_today between r.from_date and r.to_date) as on_leave,
        (extract(dow from v_today)::smallint = any (e.weekly_offs)) or exists (select 1 from holidays h where h.org_id = p_org and h.date = v_today) as day_off
      from emp e left join attendance a on a.employee_id = e.id and a.date = v_today
    )
    select jsonb_build_object(
      'headcount', (select count(*) from emp),
      'present', (select count(*) from today where status in ('present', 'half_day')),
      'late', (select count(*) from today where late_minutes > 0),
      'on_leave', (select count(*) from today where status = 'on_leave' or (status is null and on_leave)),
      'not_in', (select count(*) from today where status is null and not on_leave and not day_off),
      'pending_leaves', (select count(*) from leave_requests where org_id = p_org and status = 'pending'),
      'not_in_list', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'name', e.full_name, 'phone', e.phone) order by e.full_name), '[]'::jsonb)
                      from today t join emp e on e.id = t.id where t.status is null and not t.on_leave and not t.day_off),
      'departments', (select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(d.name, '—'), 'value', n) order by n desc), '[]'::jsonb)
                      from (select department_id, count(*) n from emp group by department_id) g left join departments d on d.id = g.department_id)
    ) into v_team;
  end if;
  return jsonb_build_object(
    'today', v_today,
    'team', v_team,
    'me', case when v_me is null then null else jsonb_build_object(
      'employee_id', v_me,
      'attendance', (select to_jsonb(a) from attendance a where a.employee_id = v_me and a.date = v_today),
      'open', (select to_jsonb(a) from attendance a where a.employee_id = v_me and a.check_in is not null and a.check_out is null and a.date >= v_today - 1 order by date desc limit 1)
    ) end,
    'holidays', (select coalesce(jsonb_agg(jsonb_build_object('date', date, 'name', name) order by date), '[]'::jsonb)
                 from (select * from holidays where org_id = p_org and date >= v_today order by date limit 4) h)
  );
end $$;

-- ---------------------------------------------------------------------
-- Default data for every workspace
-- ---------------------------------------------------------------------
create or replace function public.hr_setup_org(p_org uuid) returns void
language sql security definer set search_path = public as $$
  insert into shifts (org_id, name, start_time, end_time, grace_minutes, is_default)
  select p_org, 'General', '09:30', '18:30', 10, true where not exists (select 1 from shifts where org_id = p_org);
  insert into leave_types (org_id, name, code, annual_quota, is_paid) values
    (p_org, 'Casual leave', 'CL', 12, true), (p_org, 'Sick leave', 'SL', 12, true), (p_org, 'Loss of pay', 'LOP', 0, false)
  on conflict do nothing;
$$;
create or replace function public.hr_on_org_created() returns trigger
language plpgsql security definer set search_path = public as $$
begin perform public.hr_setup_org(new.id); return new; end $$;
create trigger organizations_hr_setup after insert on public.organizations for each row execute function public.hr_on_org_created();
select public.hr_setup_org(id) from public.organizations;

-- ---------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------
insert into public.role_permissions (org_id, role, permission)
select null, r::public.org_role, p from (values
  ('admin', 'hr.employees.manage'),
  ('admin', 'hr.attendance.manage'), ('manager', 'hr.attendance.manage'),
  ('admin', 'hr.leave.approve'),     ('manager', 'hr.leave.approve')
) v(r, p) on conflict do nothing;

-- ---------------------------------------------------------------------
-- RLS — employees see only themselves; managers see the team; only admins edit records.
-- ---------------------------------------------------------------------
alter table public.departments    enable row level security;
alter table public.shifts         enable row level security;
alter table public.employees      enable row level security;
alter table public.holidays       enable row level security;
alter table public.leave_types    enable row level security;
alter table public.attendance     enable row level security;
alter table public.leave_requests enable row level security;

create policy departments_read  on public.departments for select to authenticated using (public.hr_can_read(org_id));
create policy departments_write on public.departments for all to authenticated
  using (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'))
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'));
create policy shifts_read  on public.shifts for select to authenticated using (public.hr_can_read(org_id));
create policy shifts_write on public.shifts for all to authenticated
  using (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'))
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'));
create policy holidays_read  on public.holidays for select to authenticated using (public.hr_can_read(org_id));
create policy holidays_write on public.holidays for all to authenticated
  using (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'))
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'));
create policy leave_types_read  on public.leave_types for select to authenticated using (public.hr_can_read(org_id));
create policy leave_types_write on public.leave_types for all to authenticated
  using (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'))
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'));

create policy employees_read on public.employees for select to authenticated using (
  public.hr_can_read(org_id) and (user_id = auth.uid() or public.has_permission(org_id, 'hr.employees.manage')
    or public.has_permission(org_id, 'hr.attendance.manage') or public.has_permission(org_id, 'hr.leave.approve')));
create policy employees_insert on public.employees for insert to authenticated
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage') and created_by = auth.uid());
create policy employees_update on public.employees for update to authenticated
  using (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'))
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'));

create policy attendance_read on public.attendance for select to authenticated using (
  public.hr_can_read(org_id) and (public.has_permission(org_id, 'hr.attendance.manage') or public.hr_is_mine(employee_id)));

create policy leave_requests_read on public.leave_requests for select to authenticated using (
  public.hr_can_read(org_id) and (public.has_permission(org_id, 'hr.leave.approve') or public.hr_is_mine(employee_id)));
-- Apply for yourself; approvers may also record leave for anyone in the workspace.
create policy leave_requests_insert on public.leave_requests for insert to authenticated with check (
  public.hr_can_write(org_id) and status = 'pending' and created_by = auth.uid() and decided_by is null
  and (public.hr_is_mine(employee_id) or public.has_permission(org_id, 'hr.leave.approve')));

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke all on public.departments, public.shifts, public.employees, public.holidays, public.leave_types,
              public.attendance, public.leave_requests from anon, authenticated;
grant select on public.departments, public.shifts, public.employees, public.holidays, public.leave_types,
                public.attendance, public.leave_requests to authenticated;
grant insert, update, delete on public.departments, public.holidays to authenticated;
grant insert (org_id, name, start_time, end_time, grace_minutes) on public.shifts to authenticated;
grant update (name, start_time, end_time, grace_minutes) on public.shifts to authenticated;
grant delete on public.shifts to authenticated;
grant insert (org_id, name, code, annual_quota, is_paid) on public.leave_types to authenticated;
grant update (name, annual_quota, is_paid, is_active) on public.leave_types to authenticated;
grant insert (org_id, user_id, employee_code, full_name, email, phone, department_id, designation, shift_id, manager_id, employment_type,
              date_of_joining, date_of_birth, weekly_offs, address, emergency_contact, notes, created_by) on public.employees to authenticated;
grant update (user_id, employee_code, full_name, email, phone, department_id, designation, shift_id, manager_id, employment_type,
              date_of_joining, date_of_birth, weekly_offs, address, emergency_contact, notes, is_active, exit_date) on public.employees to authenticated;
grant insert (org_id, employee_id, leave_type_id, from_date, to_date, half_day, reason, created_by) on public.leave_requests to authenticated;
grant all on public.departments, public.shifts, public.employees, public.holidays, public.leave_types,
             public.attendance, public.leave_requests to service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.invitation_preview(text) to anon;
grant execute on function
  public.hr_can_read(uuid), public.hr_can_write(uuid), public.hr_my_employee(uuid), public.hr_is_mine(uuid), public.hr_today(uuid),
  public.hr_working_days(uuid, date, date),
  public.hr_check_in(uuid, jsonb), public.hr_check_out(uuid), public.hr_set_attendance(uuid, date, text, timestamptz, timestamptz, text),
  public.hr_decide_leave(uuid, text, text), public.hr_cancel_leave(uuid), public.hr_leave_balances(uuid, int),
  public.hr_month(uuid, date), public.hr_overview(uuid)
  to authenticated;
revoke execute on function public.hr_setup_org(uuid) from authenticated;
grant execute on all functions in schema public to service_role;

-- HR is live, and part of the bundle plans (pricing is finalised with subscriptions).
update public.plans set modules = array(select distinct unnest(modules || array['hr'])) where code in ('growth', 'business');
update public.modules set status = 'live' where key = 'hr';
