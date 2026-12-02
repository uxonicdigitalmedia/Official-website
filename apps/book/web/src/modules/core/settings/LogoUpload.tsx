import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageUp } from 'lucide-react';
import { errorMessage } from '@/lib/errors';
import type { OrganizationRow } from '@/lib/database.types';
import { Button, Spinner, useToast } from '@/components/ui';
import { LOGO_TYPES, useSignedAssetUrl, useUploadLogo } from './api';

export function LogoUpload({ org, disabled = false }: { org: OrganizationRow; disabled?: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const url = useSignedAssetUrl(org.logo_path);
  const upload = useUploadLogo(org.id, org.slug, org.logo_path);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      await upload.mutateAsync(file);
      toast.success(t('settings.logo_saved'));
    } catch (e) {
      toast.error(errorMessage(e, t));
    } finally {
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-surface-2">
        {url.data ? <img src={url.data} alt={t('settings.logo_alt', { name: org.name })} className="size-full object-contain" />
          : url.isFetching ? <Spinner className="text-muted" /> : <ImageUp className="size-6 text-muted" aria-hidden />}
      </div>
      <div>
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()} loading={upload.isPending} disabled={disabled}>
          {org.logo_path ? t('settings.logo_change') : t('settings.logo_upload')}
        </Button>
        <p className="mt-1.5 text-xs text-muted">{t('settings.logo_hint')}</p>
        <input ref={input} type="file" accept={LOGO_TYPES.join(',')} className="sr-only" tabIndex={-1} aria-label={t('settings.logo_upload')}
          onChange={(e) => onFile(e.target.files?.[0])} />
      </div>
    </div>
  );
}
