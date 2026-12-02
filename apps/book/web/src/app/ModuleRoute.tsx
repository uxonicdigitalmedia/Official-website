import { Outlet, useLocation } from 'react-router';
import type { ModuleDefinition } from './moduleRegistry';
import { useOrg } from '@/lib/org';
import { useModuleStatuses } from '@/lib/modules';
import { ComingSoonPage } from '@/modules/core/ComingSoonPage';

/**
 * Mounts a module's routes only when it is on the workspace's plan. Otherwise:
 * "not on your plan" (module is live) or "coming soon" (not released yet).
 * Customers (contacts, companies) are shared: Billing on its own reaches them too.
 */
export function ModuleGate({ module: m }: { module: ModuleDefinition }) {
  const { hasModule } = useOrg();
  const loc = useLocation();
  const statuses = useModuleStatuses();
  const section = loc.pathname.split('/')[3];
  const shared = m.key === 'crm' && hasModule('billing') && (section === 'contacts' || section === 'companies');
  if ((hasModule(m.key) || shared) && m.routes.length > 0) return <Outlet />;
  const live = statuses.data?.find((s) => s.key === m.key)?.status === 'live';
  return <ComingSoonPage module={m} notInPlan={live} />;
}
