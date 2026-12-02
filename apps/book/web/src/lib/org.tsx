import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { Permission, ModuleKey, FeatureKey } from '@uxonic/shared';
import { supabase } from './supabase';
import { unwrap, unwrapMaybe } from './errors';
import type { OrgAccess, OrganizationRow } from './database.types';

export type OrgContextValue = {
  org: OrganizationRow;
  access: OrgAccess;
  /** UI convenience only — the database enforces the same rules. */
  can: (perm: Permission) => boolean;
  hasModule: (key: ModuleKey) => boolean;
  hasFeature: (key: FeatureKey) => boolean;
  writable: boolean;
  refresh: () => Promise<unknown>;
};

const Ctx = createContext<OrgContextValue | null>(null);

export function orgQueryKey(slug: string) {
  return ['org', slug] as const;
}

export function useOrgQuery(slug: string | undefined) {
  return useQuery({
    queryKey: orgQueryKey(slug ?? ''),
    enabled: !!slug,
    queryFn: async () => {
      const org = unwrapMaybe(await supabase.from('organizations').select('*').eq('slug', slug!).maybeSingle());
      if (!org) return null; // not a member (RLS hides it) or it does not exist
      const access = unwrap(await supabase.rpc('org_access', { p_org: org.id }));
      return { org, access };
    },
  });
}

export function OrgProvider({ org, access, refresh, children }: { org: OrganizationRow; access: OrgAccess; refresh: () => Promise<unknown>; children: ReactNode }) {
  const value = useMemo<OrgContextValue>(() => {
    const perms = new Set(access.permissions);
    return {
      org,
      access,
      can: (p) => perms.has(p),
      hasModule: (k) => access.modules.includes(k),
      hasFeature: (k) => access.features[k] === true,
      writable: access.writable,
      refresh,
    };
  }, [org, access, refresh]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useOrg(): OrgContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useOrg must be used inside a workspace route');
  return v;
}
