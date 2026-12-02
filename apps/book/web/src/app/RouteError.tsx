import { isRouteErrorResponse, useRouteError } from 'react-router';
import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui';

export function RouteError() {
  const err = useRouteError();
  const { t } = useTranslation();
  if (import.meta.env.DEV) console.error(err);
  const isChunk = err instanceof Error && /dynamically imported module|Loading chunk/i.test(err.message);
  return (
    <div role="alert" className="grid min-h-dvh place-items-center px-4 text-center">
      <div>
        <span className="mx-auto grid size-12 place-items-center rounded-full bg-danger-soft text-danger"><AlertTriangle className="size-5" aria-hidden /></span>
        <h1 className="mt-4 text-2xl">{isRouteErrorResponse(err) && err.status === 404 ? t('home.not_found_title') : t('common.error_title')}</h1>
        <p className="mt-2 text-sm text-muted">{isChunk ? t('errors.new_version') : t('errors.generic')}</p>
        <Button className="mt-6" onClick={() => window.location.reload()}>{t('common.reload')}</Button>
      </div>
    </div>
  );
}
