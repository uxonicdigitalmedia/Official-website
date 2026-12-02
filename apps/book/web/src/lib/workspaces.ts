import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { unwrap } from './errors';
import { useAuth } from './auth';
import { safeStorage } from './safeStorage';
import type { OrganizationRow } from './database.types';

export type Workspace = Pick<OrganizationRow, 'id' | 'name' | 'slug' | 'logo_path'> & { role: 'admin' | 'manager' | 'employee' };

export const LAST_ORG_KEY = 'uxs.lastOrg';

export function useWorkspaces() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['workspaces', user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Workspace[]> => {
      const rows = unwrap(
        await supabase
          .from('memberships')
          .select('role, organizations!inner(id, name, slug, logo_path)')
          .eq('user_id', user!.id)
          .eq('status', 'active')
          .order('created_at'),
      ) as unknown as { role: Workspace['role']; organizations: Omit<Workspace, 'role'> }[];
      return rows.map((r) => ({ ...r.organizations, role: r.role }));
    },
  });
}

export function rememberWorkspace(slug: string) {
  safeStorage.set(LAST_ORG_KEY, slug);
}

export function preferredWorkspace(list: Workspace[]): Workspace | undefined {
  const last = safeStorage.get(LAST_ORG_KEY);
  return list.find((w) => w.slug === last) ?? list[0];
}
