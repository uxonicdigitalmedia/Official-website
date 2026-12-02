import { useQuery } from '@tanstack/react-query';
import { supabase } from './supabase';
import { unwrap } from './errors';

/** Product features a business type switches on (see migration 20261124000100_business_types.sql). */
export const FEATURE_KEYS = ['instant_bill', 'variants', 'auto_barcode', 'labels', 'mrp', 'batch_expiry', 'loose_weight', 'serial_numbers', 'unit_conversion', 'track_stock'] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type Features = Partial<Record<FeatureKey, boolean>>;

export type BusinessType = { code: string; name: string; description: string | null; icon: string; features: Features; sort_order: number; is_active: boolean };
export type OrgBusiness = { business_type: string | null; business_type_name: string | null; features: Features; customised: boolean };

export function useBusinessTypes() {
  return useQuery({
    queryKey: ['business-types'],
    staleTime: 30 * 60_000,
    queryFn: async () => unwrap(await supabase.from('business_types').select('*').eq('is_active', true).order('sort_order').order('name')) as unknown as BusinessType[],
  });
}

export const businessKey = (orgId: string) => ['org-business', orgId] as const;

export function useOrgBusiness(orgId: string) {
  return useQuery({
    queryKey: businessKey(orgId),
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await supabase.rpc('org_business', { p_org: orgId })) as OrgBusiness | null,
  });
}

/** True when the workspace has this product feature switched on. */
export function useFeature(orgId: string, key: FeatureKey): boolean {
  const q = useOrgBusiness(orgId);
  return q.data?.features?.[key] === true;
}
