import { AlertTriangle, Lock, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from './Button';
import { errorMessage } from '@/lib/errors';

export function EmptyState({ icon: Icon, title, description, action }: { icon: LucideIcon; title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-brand-soft text-brand"><Icon className="size-5" aria-hidden /></span>
      <h3 className="mt-4 text-base">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-danger-soft text-danger"><AlertTriangle className="size-5" aria-hidden /></span>
      <h3 className="mt-4 text-base">{t('common.error_title')}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{errorMessage(error, t)}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>{t('common.retry')}</Button>}
    </div>
  );
}

export function PermissionDenied() {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-muted"><Lock className="size-5" aria-hidden /></span>
      <h3 className="mt-4 text-base">{t('common.no_permission_title')}</h3>
      <p className="mt-1 max-w-sm text-sm text-muted">{t('common.no_permission_body')}</p>
    </div>
  );
}
