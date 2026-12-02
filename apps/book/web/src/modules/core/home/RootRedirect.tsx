import { Navigate } from 'react-router';
import { useWorkspaces, preferredWorkspace } from '@/lib/workspaces';
import { FullPageSpinner } from '@/app/guards';
import { readPlanIntent } from '@/lib/planIntent';
import { ErrorState } from '@/components/ui';

/**
 * "/" → last-used workspace, or onboarding when the user has none yet — or when they just
 * picked a plan on the website (e.g. "Start UXONIC CRM"), so that plan gets its own workspace.
 */
export function RootRedirect() {
  const ws = useWorkspaces();
  if (ws.isPending) return <FullPageSpinner />;
  if (ws.isError) return <div className="p-8"><ErrorState error={ws.error} onRetry={() => ws.refetch()} /></div>;
  if (readPlanIntent()) return <Navigate to="/onboarding" replace />;
  const target = preferredWorkspace(ws.data);
  return <Navigate to={target ? `/${target.slug}` : '/onboarding'} replace />;
}
