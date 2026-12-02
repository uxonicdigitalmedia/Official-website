-- =====================================================================
-- UXONIC HR: check-in only at the office (geofencing).
--
-- An admin adds one or more office locations (map point + radius) and picks a mode:
--   off   – location is only recorded (as before)
--   warn  – check-in works anywhere, but outside ones are marked for the manager
--   block – check-in is refused away from every office (and without location)
-- The phone's GPS accuracy (up to 100 m) is allowed as slack.
-- =====================================================================

create table public.hr_locations (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references public.organizations (id) on delete cascade,
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  lat        double precision not null check (lat between -90 and 90),
  lng        double precision not null check (lng between -180 and 180),
  radius_m   int not null default 150 check (radius_m between 25 and 5000),
  created_at timestamptz not null default now()
);
create index hr_locations_org_idx on public.hr_locations (org_id);

create table public.hr_policies (
  org_id     uuid primary key references public.organizations (id) on delete cascade,
  geofence   text not null default 'off' check (geofence in ('off', 'warn', 'block')),
  updated_at timestamptz not null default now()
);
create trigger hr_policies_updated before update on public.hr_policies for each row execute function public.set_updated_at();

alter table public.attendance
  add column check_in_distance_m int,                       -- to the nearest office, when offices are set
  add column check_in_outside boolean not null default false;

alter table public.hr_locations enable row level security;
alter table public.hr_policies  enable row level security;
create policy hr_locations_read  on public.hr_locations for select to authenticated using (public.hr_can_read(org_id));
create policy hr_locations_write on public.hr_locations for all to authenticated
  using (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'))
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'));
create policy hr_policies_read  on public.hr_policies for select to authenticated using (public.hr_can_read(org_id));
create policy hr_policies_write on public.hr_policies for all to authenticated
  using (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'))
  with check (public.hr_can_write(org_id) and public.has_permission(org_id, 'hr.employees.manage'));
grant select, insert, update, delete on public.hr_locations, public.hr_policies to authenticated;
grant all on public.hr_locations, public.hr_policies to service_role;

-- Great-circle distance in metres.
create or replace function public.geo_distance_m(lat1 double precision, lng1 double precision, lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

create or replace function public.hr_check_in(p_org uuid, p_location jsonb default null) returns public.attendance
language plpgsql volatile security definer set search_path = public as $$
declare
  v_emp uuid; v_today date; a attendance%rowtype;
  v_mode text := coalesce((select geofence from hr_policies where org_id = p_org), 'off');
  v_lat double precision; v_lng double precision; v_acc double precision;
  v_dist double precision; v_beyond double precision; v_outside boolean := false;
begin
  if not public.hr_can_write(p_org) then raise exception using message = 'forbidden', errcode = '42501'; end if;
  v_emp := public.hr_my_employee(p_org);
  if v_emp is null then raise exception using message = 'not_an_employee', errcode = 'P0001'; end if;
  if p_location is not null and (jsonb_typeof(p_location) <> 'object' or pg_column_size(p_location) > 512) then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  begin
    v_lat := (p_location ->> 'lat')::double precision;
    v_lng := (p_location ->> 'lng')::double precision;
    v_acc := least(greatest(coalesce((p_location ->> 'accuracy')::double precision, 0), 0), 100);
  exception when others then v_lat := null; v_lng := null;
  end;

  if exists (select 1 from hr_locations where org_id = p_org) then
    if v_lat is null or v_lng is null or v_lat not between -90 and 90 or v_lng not between -180 and 180 then
      if v_mode = 'block' then raise exception using message = 'location_required', errcode = 'P0001'; end if;
      v_outside := v_mode = 'warn';
    else
      select min(public.geo_distance_m(v_lat, v_lng, l.lat, l.lng)),
             min(public.geo_distance_m(v_lat, v_lng, l.lat, l.lng) - l.radius_m)
        into v_dist, v_beyond
      from hr_locations l where l.org_id = p_org;
      v_outside := v_mode <> 'off' and v_beyond > v_acc;
      if v_outside and v_mode = 'block' then
        raise exception using message = 'outside_office', errcode = 'P0001', hint = round(v_dist)::text;
      end if;
    end if;
  end if;

  v_today := public.hr_today(p_org);
  select * into a from attendance where employee_id = v_emp and date = v_today for update;
  if found and a.check_in is not null then raise exception using message = 'already_checked_in', errcode = 'P0001'; end if;
  if found then
    update attendance set check_in = now(), status = 'present', source = 'self', check_in_location = p_location,
      check_in_distance_m = round(v_dist), check_in_outside = v_outside, updated_by = auth.uid()
    where id = a.id returning * into a;
  else
    insert into attendance (org_id, employee_id, date, check_in, status, source, check_in_location, check_in_distance_m, check_in_outside, updated_by)
    values (p_org, v_emp, v_today, now(), 'present', 'self', p_location, round(v_dist), v_outside, auth.uid()) returning * into a;
  end if;
  return a;
end $$;

revoke execute on function public.geo_distance_m(double precision, double precision, double precision, double precision) from public, anon;
grant execute on function public.geo_distance_m(double precision, double precision, double precision, double precision) to authenticated, service_role;
