import { useParams } from 'react-router';
import { useOrgQuery } from '@/lib/org';

export function useOnboardingOrg() {
  const { orgSlug } = useParams();
  return { slug: orgSlug ?? '', q: useOrgQuery(orgSlug) };
}
