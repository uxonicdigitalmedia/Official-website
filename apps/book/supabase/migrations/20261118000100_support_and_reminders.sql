-- =====================================================================
-- Phase 7: support conversations, subscription reminder emails, scheduler.
--
--  * Support: a ticket is a conversation. Customers write from Help; UXONIC
--    answers from the website admin (Admin → UXONIC Books → Support). New
--    customer messages are emailed to info@uxonicdigital.com (support-notify);
--    UXONIC replies are emailed to the customer and shown in the app.
--  * Subscription reminders: trial ending / ended, renewal due / overdue —
--    each sent once per date, to the workspace admins (subscription-reminders).
--  * schedule_jobs(): sets up Supabase Cron to call the Edge Functions.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Support conversations
-- ---------------------------------------------------------------------
alter table public.support_tickets
  add column last_message_at timestamptz not null default now(),
  add column last_from text not null default 'customer' check (last_from in ('customer', 'uxonic'));

create table public.support_messages (
  id          uuid primary key default gen_random_uuid(),
  ticket_id   uuid not null references public.support_tickets (id) on delete cascade,
  author_kind text not null check (author_kind in ('customer', 'uxonic')),
  author_id   uuid references auth.users (id) on delete set null,
  body        text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at  timestamptz not null default now()
);
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);
create index support_tickets_inbox_idx on public.support_tickets (status, last_message_at desc);

-- Same visibility as the ticket: its author, or an admin of that workspace.
create or replace function public.support_can_see(p_ticket uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from support_tickets t
    where t.id = p_ticket and public.is_org_member(t.org_id)
      and (t.created_by = auth.uid() or public.org_role(t.org_id) = 'admin')
  );
$$;

alter table public.support_messages enable row level security;
create policy support_messages_read on public.support_messages for select to authenticated
  using (public.support_can_see(ticket_id));
grant select on public.support_messages to authenticated;
grant all on public.support_messages to service_role;

-- A customer adds to their conversation (also reopens it).
create or replace function public.support_reply(p_ticket uuid, p_body text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.support_can_see(p_ticket) then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 5000 then
    raise exception using message = 'invalid_input', errcode = '22023';
  end if;
  insert into support_messages (ticket_id, author_kind, author_id, body)
  values (p_ticket, 'customer', auth.uid(), btrim(p_body)) returning id into v_id;
  update support_tickets set status = 'open', last_message_at = now(), last_from = 'customer' where id = p_ticket;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- Owner's panel: support inbox (website server key, see platform_guard)
-- ---------------------------------------------------------------------
create or replace function public.platform_tickets(
  p_status text default null, p_search text default null, p_limit int default 25, p_offset int default 0
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb; q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.platform_guard();
  with base as (
    select t.id, t.subject, t.status, t.created_at, t.last_message_at, t.last_from,
           o.id as org_id, o.name as org_name, pr.email as creator_email, pr.full_name as creator_name,
           (select count(*) from support_messages m where m.ticket_id = t.id) + 1 as messages
    from support_tickets t
    join organizations o on o.id = t.org_id
    left join profiles pr on pr.id = t.created_by
  ), f as (
    select * from base
    where (p_status is null or p_status = '' or status::text = p_status)
      and (q is null or subject ilike '%' || q || '%' or org_name ilike '%' || q || '%' or coalesce(creator_email::text, '') ilike '%' || q || '%')
  )
  select jsonb_build_object(
    'total', (select count(*) from f),
    'counts', (select jsonb_build_object(
                 'open', count(*) filter (where status = 'open'),
                 'pending', count(*) filter (where status = 'pending'),
                 'closed', count(*) filter (where status = 'closed')) from base),
    'rows', coalesce((select jsonb_agg(to_jsonb(r) order by r.last_message_at desc) from (
               select * from f order by (status = 'open') desc, last_message_at desc
               limit least(greatest(coalesce(p_limit, 25), 1), 200) offset greatest(coalesce(p_offset, 0), 0)) r), '[]'::jsonb)
  ) into v;
  return v;
end $$;

create or replace function public.platform_ticket(p_ticket uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  perform public.platform_guard();
  select jsonb_build_object(
    'ticket', jsonb_build_object('id', t.id, 'subject', t.subject, 'body', t.body, 'status', t.status, 'created_at', t.created_at),
    'org', jsonb_build_object('id', o.id, 'name', o.name, 'slug', o.slug, 'phone', o.phone, 'plan_name', p.name,
                              'state', public.platform_state(o, s)),
    'creator', (select jsonb_build_object('email', email, 'name', full_name, 'phone', phone) from profiles where id = t.created_by),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'author_kind', m.author_kind, 'body', m.body, 'created_at', m.created_at,
                            'author_name', case when m.author_kind = 'uxonic' then 'UXONIC Support' else pr.full_name end) order by m.created_at)
                          from support_messages m left join profiles pr on pr.id = m.author_id where m.ticket_id = t.id), '[]'::jsonb)
  ) into v
  from support_tickets t
  join organizations o on o.id = t.org_id
  join subscriptions s on s.org_id = o.id
  join plans p on p.code = s.plan_code
  where t.id = p_ticket;
  return v;
end $$;

-- Reply as UXONIC. Waits for the customer (pending) or closes. Returns who to email.
create or replace function public.platform_reply_ticket(p_ticket uuid, p_body text, p_close boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare t public.support_tickets; o public.organizations; v jsonb;
begin
  perform public.platform_guard();
  select * into t from support_tickets where id = p_ticket for update;
  if not found then raise exception using message = 'invalid_input', errcode = '22023', hint = 'ticket'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 5000 then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'message';
  end if;
  select * into o from organizations where id = t.org_id;
  insert into support_messages (ticket_id, author_kind, body) values (t.id, 'uxonic', btrim(p_body));
  update support_tickets set status = case when p_close then 'closed' else 'pending' end::public.ticket_status,
    last_message_at = now(), last_from = 'uxonic' where id = t.id;
  if t.created_by is not null and exists (select 1 from memberships where org_id = t.org_id and user_id = t.created_by and status = 'active') then
    insert into notifications (org_id, user_id, kind, title, link, data)
    values (t.org_id, t.created_by, 'support.reply', left('UXONIC replied: ' || t.subject, 200),
            '/' || o.slug || '/help?ticket=' || t.id, jsonb_build_object('subject', left(t.subject, 120)));
  end if;
  select jsonb_build_object('email', pr.email, 'name', pr.full_name, 'subject', t.subject, 'org_name', o.name,
                            'link', '/' || o.slug || '/help?ticket=' || t.id)
  into v from profiles pr where pr.id = t.created_by;
  return coalesce(v, jsonb_build_object('email', null));
end $$;

create or replace function public.platform_set_ticket_status(p_ticket uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if p_status not in ('open', 'pending', 'closed') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  update support_tickets set status = p_status::public.ticket_status where id = p_ticket;
end $$;

-- ---------------------------------------------------------------------
-- Subscription reminders: each (workspace, kind, date) is emailed once.
-- ---------------------------------------------------------------------
create table public.subscription_reminders (
  org_id  uuid not null references public.organizations (id) on delete cascade,
  kind    text not null check (kind in ('trial_ending', 'trial_ended', 'renewal_due', 'lapsed')),
  due_at  timestamptz not null,
  sent_at timestamptz not null default now(),
  primary key (org_id, kind, due_at)
);
alter table public.subscription_reminders enable row level security; -- server only
grant all on public.subscription_reminders to service_role;

create or replace function public.subscription_reminders_due()
returns table (org_id uuid, kind text, due_at timestamptz, email text, name text, org_name text, slug text, plan_name text)
language plpgsql volatile security definer set search_path = public as $$
begin
  return query
  with c as (
    select o.id, s.trial_ends_at as due, case when s.trial_ends_at > now() then 'trial_ending' else 'trial_ended' end as k
    from organizations o join subscriptions s on s.org_id = o.id
    where o.status = 'active' and s.status = 'trialing'
      and s.trial_ends_at between now() - interval '2 days' and now() + interval '3 days'
    union all
    select o.id, s.current_period_end, case when s.current_period_end > now() then 'renewal_due' else 'lapsed' end
    from organizations o join subscriptions s on s.org_id = o.id
    where o.status = 'active' and s.status = 'active' and s.rzp_subscription_id is null
      and s.current_period_end between now() - interval '3 days' and now() + interval '5 days'
  ), ins as (
    insert into subscription_reminders (org_id, kind, due_at)
    select c.id, c.k, c.due from c
    on conflict do nothing
    returning subscription_reminders.org_id, subscription_reminders.kind, subscription_reminders.due_at
  )
  select ins.org_id, ins.kind, ins.due_at, pr.email::text, pr.full_name, o.name, o.slug, p.name
  from ins
  join organizations o on o.id = ins.org_id
  join subscriptions s on s.org_id = o.id
  join plans p on p.code = s.plan_code
  join memberships m on m.org_id = o.id and m.role = 'admin' and m.status = 'active'
  join profiles pr on pr.id = m.user_id
  where pr.email is not null;
end $$;

-- ---------------------------------------------------------------------
-- Scheduler (Supabase Cron + pg_net). Run once per project:
--   select public.schedule_jobs('https://<ref>.supabase.co/functions/v1');
-- The functions check x-cron-secret against the vault secret "cron_secret",
-- which must equal the Edge Function secret CRON_SECRET.
-- ---------------------------------------------------------------------
create or replace function public.schedule_jobs(p_functions_url text) returns jsonb
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_call text := $q$select net.http_post(url := %L, body := '{}'::jsonb, timeout_milliseconds := 60000,
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1)))$q$;
  v_url text := rtrim(p_functions_url, '/');
begin
  if v_url !~ '^https://[a-z0-9-]+\.supabase\.co/functions/v1$' and v_url !~ '^http://(127\.0\.0\.1|localhost|kong)(:[0-9]+)?/functions/v1$' then
    raise exception using message = 'invalid_input', errcode = '22023', hint = 'functions url';
  end if;
  perform cron.unschedule(jobname) from cron.job where jobname like 'uxonic-%';
  perform cron.schedule('uxonic-task-reminders', '*/5 * * * *', format(v_call, v_url || '/task-reminders'));
  perform cron.schedule('uxonic-billing-daily', '30 3 * * *', format(v_call, v_url || '/billing-daily'));              -- 09:00 IST
  perform cron.schedule('uxonic-subscription-reminders', '0 4 * * *', format(v_call, v_url || '/subscription-reminders')); -- 09:30 IST
  return (select jsonb_agg(jsonb_build_object('job', jobname, 'schedule', schedule)) from cron.job where jobname like 'uxonic-%');
end $$;

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
grant execute on function public.invitation_preview(text) to anon;
grant execute on function public.support_can_see(uuid), public.support_reply(uuid, text) to authenticated;
grant execute on function
  public.platform_tickets(text, text, int, int), public.platform_ticket(uuid),
  public.platform_reply_ticket(uuid, text, boolean), public.platform_set_ticket_status(uuid, text)
  to anon, authenticated;
-- Re-grant the owner's panel to anon (the revoke above is blanket); platform_guard() still checks the key.
grant execute on function
  public.platform_overview(),
  public.platform_orgs(text, text, text, int, int), public.platform_org(uuid),
  public.platform_update_subscription(uuid, text, text, text, timestamptz, timestamptz),
  public.platform_record_payment(uuid, int, text, text, text, text, text, timestamptz, boolean),
  public.platform_set_payment_status(uuid, text), public.platform_set_org_status(uuid, text),
  public.platform_payments(text, int, int), public.platform_plans(),
  public.platform_save_plan(text, jsonb), public.platform_save_settings(int, text)
  to anon;
revoke execute on function public.subscription_reminders_due(), public.schedule_jobs(text) from authenticated;
grant execute on all functions in schema public to service_role;
