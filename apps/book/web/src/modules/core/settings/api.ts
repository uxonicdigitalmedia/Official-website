import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase, ORG_ASSETS_BUCKET } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { useAuth } from '@/lib/auth';
import { orgQueryKey } from '@/lib/org';
import type { Database } from '@/lib/database.types';

type OrgUpdate = Database['public']['Tables']['organizations']['Update'];
type SettingsUpdate = Database['public']['Tables']['org_settings']['Update'];

export function useMyProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['profile', user?.id],
    enabled: !!user,
    queryFn: async () => unwrap(await supabase.from('profiles').select('*').eq('id', user!.id).single()),
  });
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async (v: { full_name: string; phone: string | null }) =>
      unwrap(await supabase.from('profiles').update(v).eq('id', user!.id).select().single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['profile'] }),
  });
}

export function useUpdateOrg(orgId: string, slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: OrgUpdate) => {
      const rows = unwrap(await supabase.from('organizations').update(v).eq('id', orgId).select());
      if (!rows || rows.length === 0) throw Object.assign(new Error('forbidden'), { code: '42501' }); // RLS filtered the update
      return rows[0]!;
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: orgQueryKey(slug) });
      void qc.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });
}

export function useOrgSettings(orgId: string) {
  return useQuery({
    queryKey: ['org-settings', orgId],
    queryFn: async () => unwrap(await supabase.from('org_settings').select('*').eq('org_id', orgId).single()),
  });
}

export function useUpdateOrgSettings(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: SettingsUpdate) => {
      const rows = unwrap(await supabase.from('org_settings').update(v).eq('org_id', orgId).select());
      if (!rows || rows.length === 0) throw Object.assign(new Error('forbidden'), { code: '42501' });
      return rows[0]!;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['org-settings', orgId] }),
  });
}

/** Private bucket → short-lived signed URL for display. */
export function useSignedAssetUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: ['asset-url', path],
    enabled: !!path,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from(ORG_ASSETS_BUCKET).createSignedUrl(path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });
}

export const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

export function useUploadLogo(orgId: string, slug: string, currentPath: string | null) {
  const update = useUpdateOrg(orgId, slug);
  return useMutation({
    mutationFn: async (file: File) => {
      if (!(LOGO_TYPES as readonly string[]).includes(file.type)) throw Object.assign(new Error('logo_type'), { code: 'logo_type' });
      if (file.size > LOGO_MAX_BYTES) throw Object.assign(new Error('logo_size'), { code: 'logo_size' });
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `${orgId}/logo-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from(ORG_ASSETS_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      await update.mutateAsync({ logo_path: path });
      if (currentPath) await supabase.storage.from(ORG_ASSETS_BUCKET).remove([currentPath]); // best effort
      return path;
    },
  });
}

export function usePlans() {
  return useQuery({
    queryKey: ['plans'],
    staleTime: 10 * 60_000,
    queryFn: async () => unwrap(await supabase.from('plans').select('*').eq('is_active', true).order('sort_order')),
  });
}

export function useSubscriptionPayments(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['subscription-payments', orgId],
    enabled,
    queryFn: async () =>
      unwrap(await supabase.from('subscription_payments').select('*').eq('org_id', orgId).order('created_at', { ascending: false }).limit(50)),
  });
}
