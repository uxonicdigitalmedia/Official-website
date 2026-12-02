-- =====================================================================
-- Block / delete customers (owner's panel) and "Delete my account" (app).
--
-- • blocked  — a new workspace status. Nobody in that workspace can open it
--              (not even read). The app shows "blocked, contact UXONIC".
--              Suspended (read-only) stays as it was.
-- • platform_delete_org()  — deletes a workspace and all its data; can also
--              delete the logins of people who have no other workspace.
-- • delete_my_account()    — a person deletes themselves. Workspaces where
--              they are the only member go with them; a workspace that has
--              other members but no other admin must get a new admin first.
-- =====================================================================

alter type public.org_status add value if not exists 'blocked';

-- (status::text comparisons: the new enum value can't be used as a literal in this transaction)

-- Membership no longer counts while a workspace is blocked → every RLS policy and permission check follows.
create or replace function public.org_role(p_org uuid) returns public.org_role
language sql stable security definer set search_path = public as $$
  select m.role from memberships m join organizations o on o.id = m.org_id
  where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'active' and o.status::text <> 'blocked';
$$;

create or replace function public.is_org_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join organizations o on o.id = m.org_id
    where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'active' and o.status::text <> 'blocked'
  );
$$;

-- For the app: is this workspace one of mine, and blocked? (it is hidden otherwise)
create or replace function public.workspace_blocked(p_slug text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from organizations o join memberships m on m.org_id = o.id
    where o.slug = p_slug and m.user_id = auth.uid() and m.status = 'active' and o.status::text = 'blocked'
  );
$$;

create or replace function public.platform_state(o public.organizations, s public.subscriptions) returns text
language sql stable set search_path = public as $$
  select case
    when o.status::text = 'blocked' then 'blocked'
    when o.status::text = 'suspended' then 'suspended'
    when s.status = 'trialing' then case when s.trial_ends_at > now() then 'trial' else 'trial_ended' end
    when s.status in ('active', 'past_due') and s.rzp_subscription_id is null
         and s.current_period_end is not null and s.current_period_end <= now() then 'lapsed'
    when s.status = 'active' and s.current_period_end is null then 'complimentary'
    else s.status::text
  end;
$$;

create or replace function public.platform_set_org_status(p_org uuid, p_status text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.platform_guard();
  if p_status not in ('active', 'suspended', 'blocked') then raise exception using message = 'invalid_input', errcode = '22023'; end if;
  update organizations set status = p_status::public.org_status where id = p_org;
  if not found then raise exception using message = 'invalid_input', errcode = '22023', hint = 'org'; end if;
end $$;

-- Deletes a workspace with everything in it (contacts, invoices, stock, staff, payments …).
create or replace function public.delete_org_data(p_org uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  delete from organizations where id = p_org;
  delete from audit_logs where org_id = p_org; -- the history goes too
end $$;

-- Before someone leaves a workspace for good, whatever they own there (leads, contacts, deals,
-- tasks …: every (org_id, <person>) reference to memberships) moves to another admin.
create or replace function public.hand_over_member(p_org uuid, p_from uuid, p_to uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare c record;
begin
  for c in
    select con.conrelid::regclass as tbl, a2.attname as col
    from pg_constraint con
    join pg_attribute a1 on a1.attrelid = con.conrelid and a1.attnum = con.conkey[1]
    join pg_attribute a2 on a2.attrelid = con.conrelid and a2.attnum = con.conkey[2]
    join pg_attribute r1 on r1.attrelid = con.confrelid and r1.attnum = con.confkey[1]
    where con.contype = 'f' and con.confrelid = 'public.memberships'::regclass
      and cardinality(con.conkey) = 2 and a1.attname = 'org_id' and r1.attname = 'org_id'
  loop
    execute format('update %s set %I = $1 where org_id = $2 and %I = $3', c.tbl, c.col, c.col) using p_to, p_org, p_from;
  end loop;
end $$;

-- Owner's panel. p_confirm must be the workspace name (typed by the owner).
create or replace function public.platform_delete_org(p_org uuid, p_confirm text, p_delete_logins boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_name text; v_users uuid[]; v_logins int := 0;
begin
  perform public.platform_guard();
  select name into v_name from organizations where id = p_org;
  if v_name is null then raise exception using message = 'invalid_input', errcode = '22023', hint = 'org'; end if;
  if btrim(coalesce(p_confirm, '')) <> btrim(v_name) then raise exception using message = 'invalid_input', errcode = '22023', hint = 'confirm'; end if;

  -- People whose only workspace this is
  select coalesce(array_agg(m.user_id), '{}') into v_users from memberships m
  where m.org_id = p_org and not exists (select 1 from memberships x where x.user_id = m.user_id and x.org_id <> p_org);

  perform public.delete_org_data(p_org);
  if p_delete_logins and cardinality(v_users) > 0 then
    delete from auth.users where id = any(v_users)
      and not exists (select 1 from memberships x where x.user_id = auth.users.id);
    get diagnostics v_logins = row_count;
  end if;
  return jsonb_build_object('deleted', v_name, 'logins_deleted', v_logins);
end $$;

-- ---------------------------------------------------------------------
-- Delete my account (Settings → Security)
-- ---------------------------------------------------------------------
-- What will happen to each of my workspaces:
--   delete  — I'm the only member: the workspace and its data are deleted
--   leave   — others stay and another admin remains: I just leave
--   blocked — others stay but I'm the only admin: make someone else admin first
create or replace function public.my_account_deletion_preview() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('org_id', o.id, 'name', o.name, 'slug', o.slug, 'action',
    case
      when not exists (select 1 from memberships x where x.org_id = o.id and x.user_id <> auth.uid() and x.status = 'active') then 'delete'
      when m.role = 'admin' and not exists (select 1 from memberships x where x.org_id = o.id and x.user_id <> auth.uid() and x.status = 'active' and x.role = 'admin') then 'blocked'
      else 'leave'
    end) order by o.name), '[]'::jsonb)
  from memberships m join organizations o on o.id = m.org_id
  where m.user_id = auth.uid();
$$;

create or replace function public.delete_my_account(p_confirm text) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_plan jsonb; r jsonb; v_deleted text[] := '{}';
begin
  if v_uid is null then raise exception using message = 'not_authenticated', errcode = '42501'; end if;
  if upper(btrim(coalesce(p_confirm, ''))) <> 'DELETE' then raise exception using message = 'invalid_input', errcode = '22023', hint = 'confirm'; end if;
  v_plan := public.my_account_deletion_preview();
  if exists (select 1 from jsonb_array_elements(v_plan) e where e ->> 'action' = 'blocked') then
    raise exception using message = 'transfer_admin_first', errcode = 'P0001',
      hint = (select string_agg(e ->> 'name', ', ') from jsonb_array_elements(v_plan) e where e ->> 'action' = 'blocked');
  end if;
  -- From here on this is a system clean-up, not an edit by the user: the per-user guards
  -- (CRM pipelines, "only the owner may change" checks …) must not stop it.
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for r in select * from jsonb_array_elements(v_plan) loop
    if r ->> 'action' = 'delete' then
      perform public.delete_org_data((r ->> 'org_id')::uuid);
      v_deleted := v_deleted || (r ->> 'name');
    else
      perform public.hand_over_member((r ->> 'org_id')::uuid, v_uid,
        (select user_id from memberships where org_id = (r ->> 'org_id')::uuid and user_id <> v_uid
           and status = 'active' and role = 'admin' order by created_at limit 1));
    end if;
  end loop;
  delete from auth.users where id = v_uid; -- profile, memberships, notifications … go with it
  return jsonb_build_object('deleted_workspaces', to_jsonb(v_deleted));
end $$;

-- Deleting a person sets created_by to NULL on what they created; the CRM and billing guards must allow that.
create or replace function public.crm_guard_update() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  col text := coalesce(tg_argv[0], 'owner_id');
  old_owner uuid := (to_jsonb(old) ->> col)::uuid;
  new_owner uuid := (to_jsonb(new) ->> col)::uuid;
begin
  -- A deleted account: ON DELETE SET NULL clears created_by (that person no longer exists). Allow it.
  if (to_jsonb(old) ->> 'created_by') is not null and (to_jsonb(new) ->> 'created_by') is null
     and not exists (select 1 from auth.users where id = (to_jsonb(old) ->> 'created_by')::uuid) then
    return new;
  end if;
  if new.org_id <> old.org_id then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if (to_jsonb(new) ->> 'created_by') is distinct from (to_jsonb(old) ->> 'created_by') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  if auth.uid() is not null and new_owner is distinct from old_owner
     and not public.has_permission(new.org_id, 'crm.assign') then
    raise exception using message = 'cannot_reassign', errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.billing_lock_document() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  allowed text[] := array['status', 'amount_paid', 'balance', 'sent_at', 'last_reminded_at', 'voided_at', 'void_reason',
                          'decided_at', 'converted_invoice_id', 'updated_at', 'share_token'];
  totals  text[] := array['subtotal', 'discount_total', 'taxable_total', 'cgst', 'sgst', 'igst', 'round_off', 'total'];
  diff jsonb;
  k text;
begin
  -- A deleted account: ON DELETE SET NULL clears created_by (that person no longer exists). Allow it.
  if (to_jsonb(old) ->> 'created_by') is not null and (to_jsonb(new) ->> 'created_by') is null
     and not exists (select 1 from auth.users where id = (to_jsonb(old) ->> 'created_by')::uuid) then
    return new;
  end if;
  if new.org_id <> old.org_id or (to_jsonb(new) ->> 'created_by') is distinct from (to_jsonb(old) ->> 'created_by') then
    raise exception using message = 'forbidden', errcode = '42501';
  end if;
  -- Totals are written only by billing_recalc.
  if current_setting('app.billing_recalc', true) is distinct from 'on' then
    foreach k in array totals loop
      if (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        raise exception using message = 'forbidden', errcode = '42501', hint = 'totals are calculated';
      end if;
    end loop;
  end if;
  if old.status::text <> 'draft' then
    for k in select key from jsonb_each(to_jsonb(new)) loop
      if not (k = any (allowed) or k = any (totals)) and (to_jsonb(new) -> k) is distinct from (to_jsonb(old) -> k) then
        raise exception using message = 'document_locked', errcode = 'P0001', hint = k;
      end if;
    end loop;
  end if;
  if auth.uid() is not null and new.owner_id is distinct from old.owner_id and not public.has_permission(new.org_id, 'billing.documents.manage') then
    raise exception using message = 'cannot_reassign', errcode = '42501';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Grants (only the new / changed functions)
-- ---------------------------------------------------------------------
revoke execute on function public.delete_org_data(uuid), public.hand_over_member(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_org_data(uuid), public.hand_over_member(uuid, uuid, uuid) to service_role;
revoke execute on function public.workspace_blocked(text), public.my_account_deletion_preview(), public.delete_my_account(text) from public, anon;
grant execute on function public.workspace_blocked(text), public.my_account_deletion_preview(), public.delete_my_account(text) to authenticated;
revoke execute on function public.platform_delete_org(uuid, text, boolean) from public;
grant execute on function public.platform_delete_org(uuid, text, boolean) to anon, authenticated; -- platform_guard() checks the server key
