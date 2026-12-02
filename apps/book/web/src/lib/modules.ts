import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { unwrap } from './errors';
import type { OrgAccess } from './database.types';

/** Live / coming-soon status of every module (platform-wide, rarely changes). */
export function useModuleStatuses() {
  return useQuery({
    queryKey: ['modules'],
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.from('modules').select('key, status').order('sort_order')),
  });
}

/** A single-app plan (UXONIC CRM, Billing, ERP or HR on its own) rather than UXONIC Books. */
export function singleApp(access: OrgAccess): string | null {
  return access.subscription.plan_kind === 'app' && access.modules.length === 1 ? access.modules[0]! : null;
}
