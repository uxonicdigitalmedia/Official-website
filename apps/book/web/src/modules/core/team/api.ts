import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import type { Role } from '@uxonic/shared';
import { supabase } from '@/lib/supabase';
import { unwrap } from '@/lib/errors';
import { orgQueryKey } from '@/lib/org';

export type Member = {
  user_id: string;
  role: Role;
  status: 'active' | 'deactivated';
  created_at: string;
  profile: { full_name: string | null; email: string | null; phone: string | null } | null;
};

export function useMembers(orgId: string) {
  return useQuery({
    queryKey: ['members', orgId],
    queryFn: async () =>
      unwrap(
        await supabase
          .from('memberships')
          .select('user_id, role, status, created_at, profile:profiles!memberships_profile_fk(full_name, email, phone)')
          .eq('org_id', orgId)
          .order('created_at'),
      ) as unknown as Member[],
  });
}

export function usePendingInvitations(orgId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['invitations', orgId],
    enabled,
    queryFn: async () =>
      unwrap(
        await supabase
          .from('invitations')
          .select('id, email, role, expires_at, created_at')
          .eq('org_id', orgId)
          .is('accepted_at', null)
          .is('revoked_at', null)
          .order('created_at', { ascending: false }),
      ),
  });
}

function useInvalidateTeam(orgId: string, slug: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ['members', orgId] });
    void qc.invalidateQueries({ queryKey: ['invitations', orgId] });
    void qc.invalidateQueries({ queryKey: orgQueryKey(slug) }); // seat usage
  };
}

export type InviteResult = { invitation_id: string; emailed: boolean; link: string };

/** Goes through the invite-member Edge Function: it creates the invitation (as this user) and emails it. */
export function useInvite(orgId: string, slug: string) {
  const invalidate = useInvalidateTeam(orgId, slug);
  return useMutation({
    mutationFn: async (v: { email: string; role: Role }): Promise<InviteResult> => {
      const { data, error } = await supabase.functions.invoke<InviteResult>('invite-member', {
        body: { org_id: orgId, email: v.email, role: v.role },
      });
      if (error) {
        if (error instanceof FunctionsHttpError) {
          const body = (await error.context.json().catch(() => null)) as { error?: string } | null;
          throw Object.assign(new Error(body?.error ?? 'generic'), { code: body?.error });
        }
        throw error;
      }
      return data!;
    },
    onSuccess: invalidate,
  });
}

export function useRevokeInvitation(orgId: string, slug: string) {
  const invalidate = useInvalidateTeam(orgId, slug);
  return useMutation({
    mutationFn: async (id: string) => unwrap(await supabase.rpc('revoke_invitation', { p_invitation: id })),
    onSuccess: invalidate,
  });
}

export function useUpdateMember(orgId: string, slug: string) {
  const invalidate = useInvalidateTeam(orgId, slug);
  return useMutation({
    mutationFn: async (v: { userId: string; role?: Role; status?: 'active' | 'deactivated' }) => {
      const patch: { role?: Role; status?: 'active' | 'deactivated' } = {};
      if (v.role) patch.role = v.role;
      if (v.status) patch.status = v.status;
      const rows = unwrap(await supabase.from('memberships').update(patch).eq('org_id', orgId).eq('user_id', v.userId).select('user_id'));
      if (!rows || rows.length === 0) throw Object.assign(new Error('forbidden'), { code: '42501' });
    },
    onSuccess: invalidate,
  });
}

export function useLeaveWorkspace(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('leave_organization', { p_org: orgId })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['workspaces'] }),
  });
}
