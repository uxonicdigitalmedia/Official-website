-- =====================================================================
-- The owner's panel lives in the UXONIC website admin (one OTP login).
-- The website's server calls the platform_* functions with a private
-- server key in the "x-platform-key" header. Only the key's SHA-256 is
-- stored here; the key itself is in the website's server environment
-- (BOOKS_PLATFORM_KEY) and never reaches a browser.
--
-- Rotate: generate a new key, put it in the website env, and run
--   update public.platform_settings set value = to_jsonb('<sha256 hex of new key>'::text)
--   where key = 'platform_key_sha256';
-- =====================================================================

insert into public.platform_settings (key, value)
values ('platform_key_sha256', to_jsonb('fd97f64c9cd3b0792786c893dd1c4df2d2466870b23a4ba9671da02d624c4814'::text))
on conflict (key) do update set value = excluded.value, updated_at = now();

create or replace function public.platform_guard() returns void
language plpgsql stable security definer set search_path = public as $$
declare
  v_key  text := nullif(current_setting('request.headers', true), '')::json ->> 'x-platform-key';
  v_hash text := (select value #>> '{}' from platform_settings where key = 'platform_key_sha256');
begin
  if public.is_platform_admin() then return; end if;
  if v_key is not null and length(v_key) >= 32 and v_hash is not null
     and encode(extensions.digest(v_key, 'sha256'), 'hex') = v_hash then
    return;
  end if;
  raise exception using message = 'forbidden', errcode = '42501';
end $$;

-- The website server calls with the publishable key (role anon) + the server key header.
grant execute on function
  public.platform_overview(),
  public.platform_orgs(text, text, text, int, int), public.platform_org(uuid),
  public.platform_update_subscription(uuid, text, text, text, timestamptz, timestamptz),
  public.platform_record_payment(uuid, int, text, text, text, text, text, timestamptz, boolean),
  public.platform_set_payment_status(uuid, text), public.platform_set_org_status(uuid, text),
  public.platform_payments(text, int, int), public.platform_plans(),
  public.platform_save_plan(text, jsonb), public.platform_save_settings(int, text)
  to anon;
revoke execute on function public.platform_guard() from public, anon, authenticated;

-- One way in: the website admin. No Google account is a Books owner by itself any more.
drop trigger if exists platform_owner_signup on auth.users;
drop function if exists public.platform_owner_signup();
delete from public.platform_settings where key = 'owner_emails';
delete from public.platform_admins;
drop function if exists public.platform_whoami();
