-- =====================================================================
-- Storage: private bucket for workspace assets (logo now; attachments later).
-- Object paths always start with "<org_id>/".
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-assets', 'org-assets', false, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create or replace function public.storage_object_org(p_name text) returns uuid
language sql immutable set search_path = public as $$
  select public.try_uuid((storage.foldername(p_name))[1]);
$$;
grant execute on function public.try_uuid(text), public.storage_object_org(text) to authenticated, service_role;

create policy org_assets_read on storage.objects for select to authenticated
  using (bucket_id = 'org-assets' and public.is_org_member(public.storage_object_org(name)));

create policy org_assets_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'org-assets'
              and public.has_permission(public.storage_object_org(name), 'org.settings.manage')
              and public.org_is_writable(public.storage_object_org(name)));

create policy org_assets_update on storage.objects for update to authenticated
  using (bucket_id = 'org-assets'
         and public.has_permission(public.storage_object_org(name), 'org.settings.manage')
         and public.org_is_writable(public.storage_object_org(name)));

create policy org_assets_delete on storage.objects for delete to authenticated
  using (bucket_id = 'org-assets'
         and public.has_permission(public.storage_object_org(name), 'org.settings.manage'));
