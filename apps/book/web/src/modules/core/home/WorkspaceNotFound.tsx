import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Ban, SearchX } from 'lucide-react';
import { EmptyState } from '@/components/ui';
import { Logo } from '@/app/layouts/Logo';

export function WorkspaceNotFound() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 py-8">
      <Link to="/"><Logo /></Link>
      <div className="flex flex-1 items-center">
        <EmptyState
          icon={SearchX}
          title={t('home.workspace_not_found_title')}
          description={t('home.workspace_not_found_body')}
          action={<Link to="/" className="font-semibold text-brand hover:underline">{t('home.go_to_my_workspaces')}</Link>}
        />
      </div>
    </div>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 py-8">
      <Link to="/"><Logo /></Link>
      <div className="flex flex-1 items-center justify-center">
        <EmptyState icon={SearchX} title={t('home.not_found_title')} description={t('home.not_found_body')}
          action={<Link to="/" className="font-semibold text-brand hover:underline">{t('home.go_home')}</Link>} />
      </div>
    </div>
  );
}

/** A workspace UXONIC has blocked: its members can't open it until it is unblocked. */
export function WorkspaceBlocked() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col px-4 py-8">
      <Link to="/"><Logo /></Link>
      <div className="flex flex-1 items-center">
        <EmptyState
          icon={Ban}
          title={t('home.workspace_blocked_title')}
          description={t('home.workspace_blocked_body')}
          action={<a href="https://wa.me/919843021717" target="_blank" rel="noopener noreferrer" className="font-semibold text-brand hover:underline">WhatsApp +91 98430 21717</a>}
        />
      </div>
    </div>
  );
}
