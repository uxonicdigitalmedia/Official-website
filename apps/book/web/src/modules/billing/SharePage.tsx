import { useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { env } from '@/lib/env';
import { Logo } from '@/app/layouts/Logo';

/** Public page a customer opens from an emailed / WhatsApp link — no account needed. */
export function SharePage() {
  const { token = '' } = useParams();
  const { t } = useTranslation();
  const valid = /^[0-9a-f]{36}$/.test(token);
  const src = `${env.supabaseUrl}/functions/v1/billing-share?t=${token}`;
  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-8">
        <Logo showSuite={false} />
        {valid && <a href={src} download className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-on-primary"><Download className="size-4" aria-hidden />{t('billing.download_pdf')}</a>}
      </header>
      {valid
        ? <iframe title={t('billing.document')} src={src} className="w-full flex-1 border-0" />
        : <p className="p-8 text-center text-sm text-muted">{t('billing.share_invalid')}</p>}
      <p className="px-4 py-2 text-center text-xs text-muted">{t('billing.share_footer')}</p>
    </div>
  );
}
